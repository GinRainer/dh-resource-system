/**
 * Виджет Ресурса игрока: круглая кнопка в виде магического круга с Ресурсом Элемента персонажа на сцене.
 *   ЛКМ — потратить Ресурс, ПКМ — вернуть на сцену, Shift+ПКМ — вернуть на сцену и в Фокус,
 *   Ctrl+ЛКМ — показать или скрыть кольца Фокуса и Сосуда, средняя кнопка — подсказка с описанием Элемента.
 * По умолчанию показывает только Ресурс своего Элемента. С флагом «видит весь Фон» (ручным или от эффекта)
 * дополнительно показывает тонкое кольцо Магического Фона вплотную к кругу, а под кругом Нестабильность и Ресурс
 * тех Элементов, у которых на сцене Ресурс больше 0.
 * Если показывать нечего (нет персонажа или Элемента), виджет скрыт.
 *
 * Виджет стоит по центру экрана и перетаскивается за внешнее кольцо с рунами; положение запоминается на этом
 * устройстве (клиентская настройка), двойной клик по кольцу возвращает его в центр.
 * Клики обрабатываются делегированием на корневом элементе, поэтому не зависят от перерисовок.
 * Рисунок круга и геометрия колец: logic/orb.mjs, вид: styles/panel.css, разметка: templates/widget.hbs.
 */
import { MODULE_ID, SETTINGS } from '../constants.mjs';
import { elementsCollection, noticesCollection } from '../data/collections.mjs';
import { getActorSceneState } from '../data/personal.mjs';
import { getActorState, getMagic } from '../data/actor-state.mjs';
import { spendResource, returnResource } from '../data/actions.mjs';
import { boostFor, useBoost, writeBase } from '../data/element-base.mjs';
import { requestGM, SOCKET_ACTIONS } from '../socket.mjs';
import { visibleResourceLines } from '../logic/widget.mjs';
import { textParagraphs } from '../logic/mechanics.mjs';
import { thresholdNotices } from '../logic/notices.mjs';
import {
    ORB,
    ORB_PAD,
    SPIN_PERIODS,
    buildOrbArt,
    buildOrbRings,
    buildBackgroundRing,
    runeColor,
    spinPhase
} from '../logic/orb.mjs';

export const WIDGET_ID = 'dhres-widget';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** Декор круга не меняется, поэтому считается один раз. */
const ORB_ART = buildOrbArt();

/** Если Ctrl+клик пришёл дважды (click и contextmenu на macOS), второй раз игнорируется. */
const TOGGLE_DEBOUNCE_MS = 250;

/** Персонаж, чей Ресурс показывает виджет: выбранный токен, иначе назначенный пользователю персонаж. */
export function widgetActor() {
    const controlled = canvas.tokens?.controlled ?? [];
    const fromToken = controlled.map(token => token.actor).find(actor => actor?.type === 'character' && actor.isOwner);
    return fromToken ?? game.user.character ?? null;
}

/** Подпись и подсказка кольца (тексты берутся из локализации, геометрия из logic/orb.mjs). */
function ringText(ring) {
    const i18n = game.i18n;
    if (ring.kind === 'power') {
        return {
            badge: `${i18n.localize('DHRES.Widget.powerShort')} ${ring.now}/${ring.max}`,
            tooltip: i18n.format('DHRES.Widget.powerRing', { free: ring.now, max: ring.max })
        };
    }
    const lines = [i18n.format('DHRES.Widget.vesselRing', { load: ring.now, max: ring.max })];
    if (ring.over > 0) lines.push(i18n.format('DHRES.Widget.vesselOverflow', { over: ring.over }));
    return {
        badge: `${i18n.localize('DHRES.Widget.vesselShort')} ${ring.now}/${ring.max}`,
        tooltip: lines.join(' ')
    };
}

/** Ключи локализации записаны целиком: их проверяет тест. */
const BOOST_TEXT = {
    ice: ['DHRES.Boost.ice.label', 'DHRES.Boost.ice.hint'],
    air: ['DHRES.Boost.air.label', 'DHRES.Boost.air.hint'],
    earth: ['DHRES.Boost.earth.label', 'DHRES.Boost.earth.hint'],
    blood: ['DHRES.Boost.blood.label', 'DHRES.Boost.blood.hint'],
    spirit: ['DHRES.Boost.spirit.label', 'DHRES.Boost.spirit.hint'],
    life: ['DHRES.Boost.life.label', 'DHRES.Boost.life.hint'],
    death: ['DHRES.Boost.death.label', 'DHRES.Boost.death.hint'],
    flesh: ['DHRES.Boost.flesh.label', 'DHRES.Boost.flesh.hint'],
    light: ['DHRES.Boost.light.label', 'DHRES.Boost.light.hint'],
    darkness: ['DHRES.Boost.darkness.label', 'DHRES.Boost.darkness.hint'],
    space: ['DHRES.Boost.space.label', 'DHRES.Boost.space.hint'],
    time: ['DHRES.Boost.time.label', 'DHRES.Boost.time.hint'],
};
const boostLabel = key => game.i18n.localize(BOOST_TEXT[key][0]);
const boostHint = key => game.i18n.localize(BOOST_TEXT[key][1]);

export class ResourceWidget extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: WIDGET_ID,
        tag: 'div',
        classes: ['dhres-panel', 'dhres-widget-app'],
        window: { frame: false, positioned: false, resizable: false, minimizable: false }
    };

    static PARTS = {
        body: { root: true, template: `modules/${MODULE_ID}/templates/widget.hbs` }
    };

    #busy = false;

    /** Положение, которое сейчас стоит у элемента (для сохранения после перетаскивания). */
    #position = null;

    /** Показаны ли кольца Фокуса и Сосуда (Ctrl+ЛКМ). Хранится в виджете, поэтому переживает перерисовки. */
    #expanded = false;
    #lastToggle = 0;

    /** Сколько Ресурса взять разом (панель под Ctrl+ЛКМ). */
    #amount = 2;

    async _prepareContext() {
        const hidden = { visible: false };
        if (!game.settings.get(MODULE_ID, SETTINGS.WIDGET)) return hidden;

        const actor = widgetActor();
        const scene = canvas.scene;
        if (!actor || !scene) return hidden;
        const element = elementsCollection.get(getActorState(actor).element);
        if (!element) return hidden;

        const state = getActorSceneState(scene, actor);
        const magic = getMagic(actor);
        const resource = state.resources[element.id] ?? 0;
        const context = {
            visible: true,
            actorName: actor.name,
            element: { name: element.name, src: element.src, color: element.color, invertText: element.invertText },
            // Руны и линии круга берут цвет Элемента (светлота зажата, чтобы читались); без Ресурса на сцене их красит CSS в серый.
            // Если цвет не разобрать, цвет рун не задаётся, и CSS берёт его из --dhres-color сам.
            runeColor: runeColor(element.color, { fallback: null }),
            resource,
            long: resource >= 100,
            power: magic.power,
            exhausted: magic.power.free <= 0,
            showAll: magic.seesAll,
            expanded: this.#expanded,
            tooltip: `${element.name}. ${game.i18n.localize('DHRES.Widget.hint')}`,
            art: ORB_ART,
            // Перерисовка не должна сбрасывать вращение рун: анимация продолжается с угла по часам.
            phase: { slow: spinPhase(SPIN_PERIODS.slow), reverse: spinPhase(SPIN_PERIODS.reverse) },
            // Когда внутри них стоит кольцо Фона, кольца Фокуса и Сосуда отодвигаются наружу.
            rings: buildOrbRings(
                { power: magic.power, vessel: magic.vessel },
                { shift: magic.seesAll ? ORB.BACKGROUND_SHIFT : 0 }
            ).map(ring => ({ ...ring, ...ringText(ring) }))
        };

        // «Взять несколько»: от 1 до всего Ресурса сцены; что не покрывает Фокус, идёт в Стресс.
        if (resource > 0) {
            const amount = Math.min(Math.max(1, this.#amount), resource);
            const stress = Math.max(0, amount - magic.power.free);
            context.take = {
                amount,
                label: game.i18n.format('DHRES.Widget.take', { amount }),
                stress: stress ? game.i18n.format('DHRES.Widget.takeStress', { stress }) : ''
            };
        }

        const boost = boostFor(actor);
        context.boost = boost && {
            label: boostLabel(boost.key),
            tooltip: boostHint(boost.key)
        };
        // GM может пересчитать базу вручную: например, Окружение выставили позже.
        context.canRebase = game.user.isGM && element.personal;

        if (magic.seesAll) {
            const { background } = state;
            const marks = thresholdNotices(noticesCollection.get()).map(notice => notice.threshold);
            context.backgroundRing = {
                ...buildBackgroundRing({ value: background.value, cap: background.cap, marks }),
                tooltip: game.i18n.format('DHRES.Widget.backgroundRing', {
                    value: background.value,
                    cap: background.cap,
                    level: state.instability
                })
            };
            context.instability = state.instability;
            context.elements = visibleResourceLines(
                // Чужой личный Ресурс в общем списке не показывается.
                elementsCollection.list().filter(entry => !entry.personal || entry.id === element.id),
                state.resources,
                element.id
            );
        }
        return context;
    }

    async _onFirstRender(context, options) {
        await super._onFirstRender(context, options);
        const root = this.element;
        root.addEventListener('click', event => this.#onClick(event, 'spend'));
        root.addEventListener('contextmenu', event => this.#onClick(event, 'return'));
        // Средняя кнопка: mousedown гасим, чтобы браузер не включал автопрокрутку, действие на auxclick.
        root.addEventListener('mousedown', event => {
            if (event.button === 1 && event.target.closest?.('.dhres-orb-core')) event.preventDefault();
        });
        root.addEventListener('auxclick', event => this.#onMiddleClick(event));
        root.addEventListener('pointerdown', event => this.#onGripDown(event));
        root.addEventListener('dblclick', event => this.#onGripReset(event));
        window.addEventListener('resize', () => this.#applyPosition());
    }

    async _onRender(context, options) {
        await super._onRender(context, options);
        this.element.hidden = !context.visible;
        this.#applyPosition();
    }

    /* ---------- клики ---------- */

    #onClick(event, kind) {
        const take = event.target.closest?.('[data-take]');
        if (take) {
            event.preventDefault();
            if (kind === 'spend') this.#take(take.dataset.take);
            return;
        }
        const extra = event.target.closest?.('[data-boost]');
        if (extra) {
            event.preventDefault();
            if (kind === 'spend') this.#boost(extra.dataset.boost);
            return;
        }
        if (!event.target.closest?.('.dhres-orb-core')) return;
        event.preventDefault();
        // Ctrl+ЛКМ показывает и скрывает кольца. На macOS браузер превращает Ctrl+клик в contextmenu
        // (с кнопкой 0), поэтому такое событие тоже считается Ctrl+ЛКМ; настоящая ПКМ (кнопка 2) возвращает Ресурс.
        if (event.ctrlKey && (kind === 'spend' || event.button !== 2)) {
            this.#toggleRings();
            return;
        }
        this.#act(kind, event.shiftKey);
    }

    /** Показывает или прячет кольца Фокуса и Сосуда. Перерисовка не нужна: кольца уже в разметке, их открывает CSS. */
    #toggleRings() {
        const now = performance.now();
        if (now - this.#lastToggle < TOGGLE_DEBOUNCE_MS) return;
        this.#lastToggle = now;
        this.#expanded = !this.#expanded;
        this.element.querySelector('.dhres-orb')?.classList.toggle('is-expanded', this.#expanded);
    }

    /** Средняя кнопка по кругу: подсказка с описанием Элемента (остаётся, пока не кликнуть в сторону). */
    #onMiddleClick(event) {
        if (event.button !== 1) return;
        const target = event.target.closest?.('.dhres-orb-core');
        if (!target) return;
        event.preventDefault();

        const actor = widgetActor();
        const element = actor ? elementsCollection.get(getActorState(actor).element) : null;
        if (!element) return;
        game.tooltip.activate(target, {
            html: elementTooltip(element),
            direction: 'UP',
            cssClass: 'dhres-element-tooltip',
            locked: true
        });
    }

    /** Кнопки «−», «+» и «Взять N». */
    async #take(action) {
        const shown = Number(this.element.querySelector('.dhres-orb-take-value')?.textContent) || 1;
        if (action !== 'go') {
            this.#amount = Math.max(1, shown + (action === 'plus' ? 1 : -1));
            this.render();
            return;
        }
        await this.#act('spend', false, shown);
    }

    async #act(kind, shiftKey, amount = 1) {
        if (this.#busy) return;
        const actor = widgetActor();
        if (!actor) return;

        this.#busy = true;
        try {
            if (kind === 'spend') await spendResource(actor, canvas.scene, amount);
            else await returnResource(actor, { restorePower: shiftKey });
        } catch (error) {
            console.error(`${MODULE_ID} |`, error);
            ui.notifications.error(error.message);
        } finally {
            this.#busy = false;
        }
    }

    async #boost(action) {
        if (this.#busy) return;
        const actor = widgetActor();
        if (!actor) return;
        this.#busy = true;
        try {
            if (action === 'rebase') await writeBase(canvas.scene, actor);
            else await useBoost(actor, payload => requestGM(SOCKET_ACTIONS.BOOST, payload));
            this.render();
        } catch (error) {
            console.error(`${MODULE_ID} |`, error);
            ui.notifications.error(error.message);
        } finally {
            this.#busy = false;
        }
    }

    /* ---------- положение ---------- */

    /**
     * Ставит виджет в точку (left, top), не давая кругу выйти за экран. Квадрат виджета больше самого круга
     * (по краям запас под кольца), поэтому ему разрешено выходить за экран на ширину этого запаса.
     */
    #place(left, top) {
        const { width, height } = this.element.getBoundingClientRect();
        const x = Math.round(Math.min(Math.max(-ORB_PAD, left), Math.max(-ORB_PAD, window.innerWidth - width + ORB_PAD)));
        const y = Math.round(Math.min(Math.max(-ORB_PAD, top), Math.max(-ORB_PAD, window.innerHeight - height + ORB_PAD)));
        Object.assign(this.element.style, { left: `${x}px`, top: `${y}px`, transform: 'none' });
        this.#position = { left: x, top: y };
    }

    /** Применяет сохранённое положение; без него виджет остаётся по центру (это задаёт CSS). */
    #applyPosition() {
        if (this.element.hidden) return;
        const saved = game.settings.get(MODULE_ID, SETTINGS.WIDGET_POSITION);
        if (Number.isFinite(saved?.left) && Number.isFinite(saved?.top)) {
            this.#place(saved.left, saved.top);
        } else {
            Object.assign(this.element.style, { left: '', top: '', transform: '' });
            this.#position = null;
        }
    }

    /** Перетаскивание: за внешнее кольцо с рунами и за кольца Фокуса и Сосуда. */
    #onGripDown(event) {
        if (event.button !== 0 || !event.target.closest?.('.dhres-orb-grip')) return;
        event.preventDefault();
        const rect = this.element.getBoundingClientRect();
        const dx = event.clientX - rect.left;
        const dy = event.clientY - rect.top;

        const move = moveEvent => this.#place(moveEvent.clientX - dx, moveEvent.clientY - dy);
        const end = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', end);
            window.removeEventListener('pointercancel', end);
            if (this.#position) game.settings.set(MODULE_ID, SETTINGS.WIDGET_POSITION, this.#position);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', end);
        window.addEventListener('pointercancel', end);
    }

    /** Двойной клик по кольцу возвращает виджет в центр экрана. */
    async #onGripReset(event) {
        if (!event.target.closest?.('.dhres-orb-grip')) return;
        event.preventDefault();
        await game.settings.set(MODULE_ID, SETTINGS.WIDGET_POSITION, {});
        this.#applyPosition();
    }

    /** Escape не закрывает виджет: он часть интерфейса, как трекер Страха. */
    async close(options) {
        if (options?.closeKey) return this;
        return super.close(options);
    }
}

/** Содержимое подсказки: название Элемента и его описание (текст GM показывается как текст, не как HTML). */
export function elementTooltip(element) {
    const box = document.createElement('div');
    box.className = 'dhres-tip';

    const title = document.createElement('div');
    title.className = 'dhres-tip-title';
    const chip = document.createElement('span');
    chip.className = `dhres-chip${element.invertText ? ' dhres-chip-invert' : ''}`;
    chip.style.setProperty('--dhres-color', element.color || '#555555');
    if (element.src) {
        const icon = document.createElement('img');
        icon.className = 'dhres-domain-icon';
        icon.src = element.src;
        icon.alt = '';
        chip.appendChild(icon);
    }
    const name = document.createElement('strong');
    name.textContent = element.name;
    title.append(chip, name);
    box.appendChild(title);

    const lines = textParagraphs(element.displayDescription);
    if (!lines.length) lines.push(game.i18n.localize('DHRES.Widget.noDescription'));
    for (const line of lines) {
        const paragraph = document.createElement('p');
        paragraph.textContent = line;
        box.appendChild(paragraph);
    }
    return box;
}

let instance = null;

/** Один виджет на клиент. */
export function ensureWidget() {
    instance ??= new ResourceWidget();
    return instance;
}

/** Перерисовывает виджет, если он уже создан. */
export function refreshWidget() {
    if (instance?.rendered) instance.render();
}
