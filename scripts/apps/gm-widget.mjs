/**
 * Виджет-панель GM: компактная плавающая панель поверх сцены. Показывает состояние Магического Фона (значение, кап,
 * отметки уведомлений), Нестабильность и Ресурс Элементов на сцене, а кнопка «Совершить бросок таблицы Аномалий»
 * бросает таблицу по текущему уровню Нестабильности (в том числе уровня 0).
 *
 * По умолчанию в списке только Элементы игроков и противников, чьи токены стоят на сцене; глаз в заголовке показывает
 * все Элементы. Элемент с Ресурсом 0 подсвечен: владельцы этого Элемента бросают заклинания с помехой.
 * Панель перетаскивается за заголовок, сворачивается; положение и «свёрнуто» запоминаются на этом устройстве
 * (клиентская настройка). Показывается только GM; отключается настройкой модуля «Виджет-панель GM».
 * Клики обрабатываются делегированием на корневом элементе, поэтому не зависят от перерисовок.
 * Данные и расчёты: logic/gm-widget.mjs, разметка: templates/gm-widget.hbs, вид: styles/panel.css.
 */
import { MODULE_ID, SETTINGS } from '../constants.mjs';
import { elementsCollection, noticesCollection, anomalyTables } from '../data/collections.mjs';
import { getSceneState } from '../data/scene-state.mjs';
import { sceneParticipants } from '../data/scene-setup.mjs';
import { personalCasters } from '../data/personal.mjs';
import { rollCurrentAnomaly } from '../data/actions.mjs';
import { buildGmWidgetView } from '../logic/gm-widget.mjs';
import { thresholdNotices } from '../logic/notices.mjs';
import { openPanel } from './panel.mjs';
import { stepBackground, stepResource, pickResourcePreset } from '../data/gm-controls.mjs';

export const GM_WIDGET_ID = 'dhres-gm-widget';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** Сколько px панели можно «выдвинуть» за край экрана. */
const EDGE = 8;

export class GmWidget extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: GM_WIDGET_ID,
        tag: 'div',
        classes: ['dhres-panel', 'dhres-gmw-app'],
        window: { frame: false, positioned: false, resizable: false, minimizable: false }
    };

    static PARTS = {
        body: { root: true, template: `modules/${MODULE_ID}/templates/gm-widget.hbs` }
    };

    #busy = false;

    /** Показывать ли все Элементы (а не только Элементы игроков и противников на сцене). Не сохраняется. */
    #showAll = false;

    /** Свёрнута ли панель: хранится вместе с положением в клиентской настройке. */
    get #collapsed() {
        return Boolean(game.settings.get(MODULE_ID, SETTINGS.GM_WIDGET_POSITION)?.collapsed);
    }

    async _prepareContext() {
        const hidden = { visible: false };
        if (!game.user.isGM || !game.settings.get(MODULE_ID, SETTINGS.GM_WIDGET)) return hidden;
        const scene = canvas.scene;
        if (!scene) return hidden;

        const i18n = game.i18n;
        const elements = elementsCollection.list();
        const view = buildGmWidgetView({
            state: getSceneState(scene),
            elements: elements.filter(element => !element.personal),
            participants: sceneParticipants(scene),
            showAll: this.#showAll,
            marks: thresholdNotices(noticesCollection.get()).map(notice => notice.threshold),
            extraRollMode: game.settings.get(MODULE_ID, SETTINGS.EXTRA_ROLL_MODE),
            tableBound: level => Boolean(anomalyTables.get(level))
        });

        // Личный Ресурс: отдельная строка на каждого заклинателя, чей токен стоит на сцене.
        const onScene = new Set(Array.from(scene.tokens, token => token.actor?.id));
        for (const { key, actor, name, element, value } of personalCasters(scene)) {
            if (!this.#showAll && !onScene.has(actor.id)) continue;
            view.rows.push({
                id: element.id,
                key,
                name: `${element.name}: ${name}`,
                src: element.src,
                color: element.color,
                invertText: element.invertText,
                resource: value,
                empty: value === 0,
                used: true,
                usersText: name
            });
        }
        view.noElements = elements.length === 0;
        view.hasRows = view.rows.length > 0;

        const { anomaly } = view;
        const infoKey = !anomaly.hasTable
            ? 'DHRES.GmWidget.rollInfoNoTable'
            : anomaly.rolls > 1
              ? 'DHRES.GmWidget.rollInfoMany'
              : 'DHRES.GmWidget.rollInfo';
        const collapsed = this.#collapsed;

        return {
            visible: true,
            collapsed,
            showAll: this.#showAll,
            background: {
                ...view.background,
                tooltip: i18n.format('DHRES.GmWidget.backgroundHint', {
                    value: view.background.value,
                    cap: view.background.cap,
                    percent: view.background.percent
                })
            },
            instability: view.instability,
            rows: view.rows.map(row => ({
                ...row,
                // «Помеха» помечает только Элементы, у которых есть владельцы на сцене: у остальных помеха некому.
                disadvantage: row.empty && row.used,
                tooltip: [
                    row.usersText ? i18n.format('DHRES.GmWidget.usersHint', { users: row.usersText }) : '',
                    row.empty ? i18n.localize('DHRES.GmWidget.emptyHint') : ''
                ]
                    .filter(Boolean)
                    .join(' ')
            })),
            hasRows: view.hasRows,
            noElements: view.noElements,
            hiddenCount: view.hiddenCount,
            hiddenText: i18n.format('DHRES.GmWidget.hiddenMore', { count: view.hiddenCount }),
            toggleAllLabel: i18n.localize(this.#showAll ? 'DHRES.GmWidget.showUsed' : 'DHRES.GmWidget.showAll'),
            collapseLabel: i18n.localize(collapsed ? 'DHRES.GmWidget.expand' : 'DHRES.GmWidget.collapse'),
            anomaly,
            rollInfo: i18n.format(infoKey, { level: anomaly.level, table: anomaly.tableLevel, rolls: anomaly.rolls }),
            rollHint: i18n.localize('DHRES.GmWidget.rollHint')
        };
    }

    async _onFirstRender(context, options) {
        await super._onFirstRender(context, options);
        const root = this.element;
        root.addEventListener('click', event => this.#onClick(event));
        // На macOS Ctrl+клик приходит не как click, а как contextmenu.
        root.addEventListener('contextmenu', event => {
            if (event.ctrlKey && event.button !== 2 && event.target.closest?.('[data-gmw="resPlus"]')) this.#onClick(event);
        });
        root.addEventListener('pointerdown', event => this.#onGripDown(event));
        root.addEventListener('dblclick', event => this.#onGripReset(event));
        window.addEventListener('resize', () => this.#applyPosition());
    }

    async _onRender(context, options) {
        await super._onRender(context, options);
        this.element.hidden = !context.visible;
        this.#applyPosition();
    }

    /* ---------- кнопки ---------- */

    #onClick(event) {
        const button = event.target.closest?.('[data-gmw]');
        if (!button) return;
        event.preventDefault();
        switch (button.dataset.gmw) {
            case 'bgMinus':
                return void stepBackground(-1);
            case 'bgPlus':
                return void stepBackground(1);
            case 'resMinus':
                return void stepResource(button.dataset.id, button.dataset.key, -1);
            case 'resPlus':
                if (event.ctrlKey || event.metaKey) return void pickResourcePreset(button.dataset.id, button.dataset.key);
                return void stepResource(button.dataset.id, button.dataset.key, 1);
            case 'rollAnomaly':
                return this.#rollAnomaly();
            case 'toggleAll':
                this.#showAll = !this.#showAll;
                return this.render();
            case 'collapse':
                return this.#setCollapsed(!this.#collapsed);
            case 'openPanel':
                return void openPanel();
        }
    }

    /** Бросок таблицы Аномалий по текущему уровню Нестабильности. Вывод броска определяют настройки таблицы и чата. */
    async #rollAnomaly() {
        if (this.#busy) return;
        this.#busy = true;
        try {
            await rollCurrentAnomaly();
        } catch (error) {
            console.error(`${MODULE_ID} |`, error);
            ui.notifications.error(error.message);
        } finally {
            this.#busy = false;
        }
    }

    async #setCollapsed(collapsed) {
        const saved = game.settings.get(MODULE_ID, SETTINGS.GM_WIDGET_POSITION) ?? {};
        await game.settings.set(MODULE_ID, SETTINGS.GM_WIDGET_POSITION, { ...saved, collapsed });
        return this.render();
    }

    /* ---------- положение ---------- */

    /** Ставит панель в точку (left, top), не давая ей уйти за экран. */
    #place(left, top) {
        const { width, height } = this.element.getBoundingClientRect();
        const x = Math.round(Math.min(Math.max(-EDGE, left), Math.max(-EDGE, window.innerWidth - width + EDGE)));
        const y = Math.round(Math.min(Math.max(-EDGE, top), Math.max(-EDGE, window.innerHeight - height + EDGE)));
        Object.assign(this.element.style, { left: `${x}px`, top: `${y}px`, right: 'auto' });
        return { left: x, top: y };
    }

    /** Применяет сохранённое положение; без него панель стоит там, где её ставит CSS (слева от боковой панели). */
    #applyPosition() {
        if (this.element.hidden) return;
        const saved = game.settings.get(MODULE_ID, SETTINGS.GM_WIDGET_POSITION);
        if (Number.isFinite(saved?.left) && Number.isFinite(saved?.top)) this.#place(saved.left, saved.top);
        else Object.assign(this.element.style, { left: '', top: '', right: '' });
    }

    /** Перетаскивание за заголовок (кнопки в нём перетаскивание не начинают). */
    #onGripDown(event) {
        if (event.button !== 0 || !event.target.closest?.('.dhres-gmw-grip') || event.target.closest('button')) return;
        event.preventDefault();
        const rect = this.element.getBoundingClientRect();
        const dx = event.clientX - rect.left;
        const dy = event.clientY - rect.top;
        let position = null;

        const move = moveEvent => {
            position = this.#place(moveEvent.clientX - dx, moveEvent.clientY - dy);
        };
        const end = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', end);
            window.removeEventListener('pointercancel', end);
            if (!position) return;
            const saved = game.settings.get(MODULE_ID, SETTINGS.GM_WIDGET_POSITION) ?? {};
            game.settings.set(MODULE_ID, SETTINGS.GM_WIDGET_POSITION, { ...saved, ...position });
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', end);
        window.addEventListener('pointercancel', end);
    }

    /** Двойной клик по заголовку возвращает панель на место по умолчанию. */
    async #onGripReset(event) {
        if (!event.target.closest?.('.dhres-gmw-grip') || event.target.closest('button')) return;
        event.preventDefault();
        await game.settings.set(MODULE_ID, SETTINGS.GM_WIDGET_POSITION, { collapsed: this.#collapsed });
        this.#applyPosition();
    }

    /** Escape не закрывает панель: она часть интерфейса GM. */
    async close(options) {
        if (options?.closeKey) return this;
        return super.close(options);
    }
}

let instance = null;

/** Одна панель на клиент. */
export function ensureGmWidget() {
    instance ??= new GmWidget();
    return instance;
}

/** Перерисовывает панель, если она уже создана. */
export function refreshGmWidget() {
    if (instance?.rendered) instance.render();
}
