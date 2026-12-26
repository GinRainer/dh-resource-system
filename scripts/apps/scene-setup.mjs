/**
 * Окно «Ресурс сцены»: сколько Ресурса каждого Элемента будет на сцене.
 *
 * Открывается само, когда GM запускает сцену (кнопка «Новая Сцена» в панели или нативная «Активировать»
 * в Foundry), а ещё кнопкой «Настроить Ресурс сцены» в панели и макросом api.openSceneSetup().
 * По умолчанию в нём только Элементы игроков и противников, чьи токены стоят на сцене; «Показать все Элементы»
 * добавляет остальные. Для каждого Элемента выбирается основа (Нейтральная Сцена или пресет «Задать») и
 * включаются прибавки («Рядом водоём» и т.п.); итог можно поправить числом вручную. Пресеты Ресурса задаются
 * в окне «Данные элементов». «Применить» записывает Ресурс сцены, «Пропустить» ничего не меняет.
 */
import { MODULE_ID, SETTINGS } from '../constants.mjs';
import { elementsCollection } from '../data/collections.mjs';
import { getSceneState, setSceneResources } from '../data/scene-state.mjs';
import { sceneParticipants } from '../data/scene-setup.mjs';
import { buildSetupRows, selectBase, toggleMod, setManual } from '../logic/scene-setup.mjs';
import { NEUTRAL_PRESET_ID } from '../logic/resource-presets.mjs';
import { resetAutoApplied } from '../data/auto-resource.mjs';

export const SCENE_SETUP_ID = 'dhres-scene-setup';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const signed = n => (n > 0 ? `+${n}` : String(n));

export class SceneSetup extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: SCENE_SETUP_ID,
        classes: ['dhres-panel'],
        tag: 'section',
        window: { title: 'DHRES.Windows.sceneSetup', icon: 'fa-solid fa-wand-magic-sparkles', resizable: true },
        position: { width: 580, height: 560 },
        actions: {
            apply: SceneSetup.onApply,
            skip: SceneSetup.onSkip
        }
    };

    static PARTS = {
        body: { template: `modules/${MODULE_ID}/templates/scene-setup.hbs`, scrollable: [''] },
        footer: { template: `modules/${MODULE_ID}/templates/scene-setup-footer.hbs` }
    };

    #sceneId = null;
    #showAll = false;

    /** Выбор по Элементам: { [id]: { baseId, modIds, manual } } (см. logic/scene-setup.mjs). */
    #selections = {};

    /** Настраивает Ресурс этой сцены; выбор и «Показать все» начинаются заново. */
    setScene(scene) {
        this.#sceneId = scene?.id ?? null;
        this.#showAll = false;
        this.#selections = {};
    }

    get #scene() {
        return this.#sceneId ? game.scenes.get(this.#sceneId) : null;
    }

    /** Строки окна: логика (logic/scene-setup.mjs) по Элементам, участникам и текущему состоянию сцены. */
    #buildRows(scene) {
        // Личный Ресурс задаётся каждому заклинателю в панели, а не общим числом.
        const elements = elementsCollection.list().filter(element => !element.personal);
        const rows = buildSetupRows({
            elements,
            participants: sceneParticipants(scene),
            showAll: this.#showAll,
            resources: getSceneState(scene).resources,
            selections: this.#selections
        });
        return { elements, rows };
    }

    async _prepareContext() {
        const scene = this.#scene;
        if (!scene) return { hasScene: false };

        const { elements, rows } = this.#buildRows(scene);
        const byId = new Map(elements.map(element => [element.id, element]));
        const neutral = game.i18n.localize('DHRES.SceneSetup.neutral');
        const unnamed = game.i18n.localize('DHRES.SceneSetup.unnamed');

        return {
            hasScene: true,
            sceneName: scene.name,
            showAll: this.#showAll,
            noElements: elements.length === 0,
            rows: rows.map(row => {
                const element = byId.get(row.id);
                const bases = row.bases.map(base => ({
                    id: base.id,
                    label: `${base.neutral ? neutral : base.name || unnamed} (${base.value})`,
                    selected: base.id === row.baseId
                }));
                return {
                    id: row.id,
                    name: element.name,
                    src: element.src,
                    color: element.color,
                    invertText: element.invertText,
                    users: row.users.join(', '),
                    hasUsers: row.users.length > 0,
                    current: row.current,
                    value: row.value,
                    hasBases: bases.length > 1,
                    bases,
                    baseLabel: bases.find(base => base.id === NEUTRAL_PRESET_ID)?.label ?? '',
                    hasMods: row.mods.length > 0,
                    mods: row.mods.map(mod => ({
                        elementId: row.id,
                        id: mod.id,
                        label: `${mod.name || unnamed} (${signed(mod.value)})`,
                        checked: row.modIds.includes(mod.id)
                    }))
                };
            })
        };
    }

    _onRender() {
        for (const field of this.element.querySelectorAll('[data-change]')) {
            field.addEventListener('change', () => this.#onChange(field));
        }
    }

    /**
     * Меняет выбор. Ручное значение не перерисовывает окно (иначе клик по «Применить» сразу после правки
     * мог бы потеряться), остальные поля перерисовывают только тело окна: кнопки внизу остаются на месте.
     */
    #onChange(field) {
        const { change, id, preset } = field.dataset;
        switch (change) {
            case 'showAll':
                this.#showAll = field.checked;
                break;
            case 'base':
                this.#selections[id] = selectBase(this.#selections[id], field.value);
                break;
            case 'mod':
                this.#selections[id] = toggleMod(this.#selections[id], preset, field.checked);
                break;
            case 'value':
                this.#selections[id] = setManual(this.#selections[id], field.value);
                return;
        }
        this.render({ parts: ['body'] });
    }

    /** Записывает Ресурс всех показанных Элементов одной записью и закрывает окно. */
    static async onApply() {
        const scene = this.#scene;
        if (scene) {
            const { rows } = this.#buildRows(scene);
            await setSceneResources(scene, Object.fromEntries(rows.map(row => [row.id, row.value])));
            // Ресурс заменён целиком: автоматика источников (Горение) добавляет свою долю заново поверх выбранного.
            await resetAutoApplied(scene, rows.map(row => row.id));
            ui.notifications.info(game.i18n.format('DHRES.SceneSetup.applied', { scene: scene.name }));
        }
        return this.close();
    }

    static onSkip() {
        return this.close();
    }
}

/** Открывает окно «Ресурс сцены» для сцены (по умолчанию текущей). Окно одно на клиент. Только для GM. */
export function openSceneSetup(scene = canvas.scene) {
    if (!game.user.isGM) {
        ui.notifications.warn(game.i18n.localize('DHRES.Notify.gmOnly'));
        return null;
    }
    if (!scene) {
        ui.notifications.warn(game.i18n.localize('DHRES.Fail.noScene'));
        return null;
    }
    const app = foundry.applications.instances.get(SCENE_SETUP_ID) ?? new SceneSetup();
    app.setScene(scene);
    return app.render({ force: true });
}

/**
 * Предлагает настроить Ресурс, когда GM активирует сцену (нативная «Активировать» в Foundry).
 * Окно открывается у того GM, который активировал сцену; отключается настройкой модуля.
 */
export function registerSceneActivationPrompt() {
    Hooks.on('updateScene', (scene, changed, options, userId) => {
        if (changed?.active !== true) return;
        if (userId !== game.user.id || !game.user.isGM) return;
        if (!game.settings.get(MODULE_ID, SETTINGS.PROMPT_ON_ACTIVATE)) return;
        if (!elementsCollection.list().some(element => !element.personal)) return;
        openSceneSetup(scene);
    });
}
