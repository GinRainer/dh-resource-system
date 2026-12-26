/**
 * Панель GM: Магический Фон, Ресурс элементов на сцене, персонажи (Элемент, Сосуд, Фокус, трата и возврат Ресурса)
 * и противники на сцене (им выбирается Элемент). Кнопка «Настроить Ресурс сцены» открывает окно «Ресурс сцены».
 * Настройка Элементов, Таблиц Аномалий и уведомлений вынесена в отдельные окна (elements-editor, tables-window,
 * notices-settings): в панели для них есть кнопки, а ещё у каждого окна своя кнопка в настройках модуля.
 * Открывается кнопкой в настройках модуля или макросом:
 *   game.modules.get('dh-resource-system').api.openPanel();
 */
import { MODULE_ID } from '../constants.mjs';
import { elementsCollection, presetsCollection } from '../data/collections.mjs';
import { openElementsEditor } from './elements-editor.mjs';
import { openTablesWindow } from './tables-window.mjs';
import { openNoticesSettings } from './notices-settings.mjs';
import { openSceneSetup } from './scene-setup.mjs';
import { sceneAdversaries } from '../data/scene-setup.mjs';
import { describeAutoSources } from '../data/auto-resource.mjs';
import {
    getSceneState,
    setScenePreset,
    setSceneCap,
    setSceneResource,
    setSceneInstability,
    setSceneBackground
} from '../data/scene-state.mjs';
import { personalCasters, setPersonalValue, getActorSceneState } from '../data/personal.mjs';
import { getActorState, getMagic, saveActorState } from '../data/actor-state.mjs';
import { spendResource, returnResource, rollAnomalyLevel, startNewScene } from '../data/actions.mjs';

export const PANEL_ID = 'dhres-panel';
const LEVELS = [0, 1, 2, 3];

const SECTIONS = { elements: openElementsEditor, tables: openTablesWindow, notices: openNoticesSettings };

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

const toInt = value => Math.trunc(Number(value) || 0);
const optionalInt = value => (value === '' || value === null || value === undefined ? null : toInt(value));
const signed = n => (n > 0 ? `+${n}` : n < 0 ? `${n}` : '');

export class ResourcePanel extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: PANEL_ID,
        classes: ['dhres-panel'],
        tag: 'section',
        window: { title: 'DHRES.Panel.title', icon: 'fa-solid fa-hat-wizard', resizable: true },
        position: { width: 720, height: 760 },
        actions: {
            adjustBackground: ResourcePanel.onAdjustBackground,
            adjustInstability: ResourcePanel.onAdjustInstability,
            adjustResource: ResourcePanel.onAdjustResource,
            rollAnomaly: ResourcePanel.onRollAnomaly,
            newScene: ResourcePanel.onNewScene,
            spend: ResourcePanel.onSpend,
            giveBack: ResourcePanel.onGiveBack,
            giveBackPower: ResourcePanel.onGiveBackPower,
            openSection: ResourcePanel.onOpenSection,
            setupResource: ResourcePanel.onSetupResource
        }
    };

    static PARTS = {
        body: { template: `modules/${MODULE_ID}/templates/panel.hbs`, scrollable: [''] }
    };

    /* ---------- данные для шаблона ---------- */

    async _prepareContext() {
        const scene = canvas.scene;
        const elements = elementsCollection.list();
        const context = {
            hasScene: Boolean(scene),
            sceneName: scene?.name ?? '',
            levels: LEVELS
        };

        if (scene) {
            const state = getSceneState(scene);
            const { background } = state;
            context.background = {
                ...background,
                percent: Math.min(100, Math.round((background.value / background.cap) * 100))
            };
            context.instability = state.instability;
            context.presets = [
                ...presetsCollection.list().map(preset => ({
                    id: preset.id,
                    label: `${preset.displayName} (${preset.cap})`,
                    selected: preset.id === background.preset
                })),
                {
                    id: 'custom',
                    label: game.i18n.localize('DHRES.Panel.customCap'),
                    selected: background.preset === 'custom'
                }
            ];
            context.personal = personalCasters(scene).map(({ key, name, element, value }) => ({
                key,
                name,
                elementName: element.name,
                value
            }));
            context.sceneElements = elements.filter(el => !el.personal).map(el => ({
                id: el.id,
                src: el.src,
                color: el.color,
                invertText: el.invertText,
                name: el.name,
                resource: state.resources[el.id] ?? 0
            }));
            context.autoSources = this.#prepareAutoSources(scene);
            context.actors = this.#prepareActors(elements, scene);
            context.adversaries = this.#prepareAdversaries(elements, scene, state);
        }
        return context;
    }

    /**
     * Строки «Автоматика Ресурса»: что видит автоматика Горения. Сообщает и о том, почему она ничего не делает
     * (нет Элемента, нет подходящих эффектов: тогда перечислены эффекты, которые есть на токенах сцены).
     */
    #prepareAutoSources(scene) {
        const i18n = game.i18n;
        return describeAutoSources(scene).map(row => {
            const source = i18n.localize(row.source.labelKey);
            if (!row.elementId) return { text: i18n.format('DHRES.Panel.autoNoElement', { source, id: row.source.element }) };
            if (!row.matched) {
                const seen =
                    row.seen.map(effect => (effect.ceId ? `«${effect.name}» (${effect.ceId})` : `«${effect.name}»`)).join(', ') ||
                    i18n.localize('DHRES.Panel.autoNoEffects');
                return { text: i18n.format('DHRES.Panel.autoNoMatch', { source, names: row.names.join(', '), seen }) };
            }
            return {
                text: i18n.format('DHRES.Panel.autoSource', {
                    source,
                    stacks: row.stacks,
                    per: row.source.per,
                    step: row.source.bonus,
                    total: row.target,
                    element: row.elementName
                })
            };
        });
    }

    #prepareActors(elements, scene) {
        return game.actors
            .filter(actor => actor.type === 'character')
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(actor => {
                const actorState = getActorState(actor);
                const magic = getMagic(actor);
                const modifier = magic.power.modifier;
                return {
                    id: actor.id,
                    name: actor.name,
                    img: actor.img,
                    elementOptions: elements.map(el => ({
                        id: el.id,
                        name: el.name,
                        selected: el.id === actorState.element
                    })),
                    hasElement: Boolean(actorState.element),
                    sceneResource: actorState.element ? (getActorSceneState(scene, actor).resources[actorState.element] ?? 0) : null,
                    vessel: magic.vessel,
                    power: magic.power,
                    vesselModifier: signed(magic.vessel.modifier),
                    powerModifier: signed(modifier),
                    used: actorState.used,
                    vesselOverride: actorState.vesselOverride ?? '',
                    powerOverride: actorState.powerOverride ?? '',
                    seesAll: actorState.seesAll,
                    seesAllByEffect: magic.seesAll && !actorState.seesAll
                };
            });
    }

    /** Противники, чьи токены стоят на сцене: им выбирается Элемент (он хранится у исходного актёра). */
    #prepareAdversaries(elements, scene, state) {
        return sceneAdversaries(scene).map(({ actor, tokens }) => {
            const actorState = getActorState(actor);
            return {
                id: actor.id,
                name: actor.name,
                img: actor.img,
                multiple: tokens > 1,
                tokens,
                elementOptions: elements.map(el => ({
                    id: el.id,
                    name: el.name,
                    selected: el.id === actorState.element
                })),
                hasElement: Boolean(actorState.element),
                sceneResource: actorState.element ? (getActorSceneState(scene, actor).resources[actorState.element] ?? 0) : null
            };
        });
    }

    /* ---------- поля ввода ---------- */

    _onRender() {
        for (const field of this.element.querySelectorAll('[data-change]')) {
            field.addEventListener('change', event => this.#onChange(event));
        }
    }

    async #onChange(event) {
        const field = event.currentTarget;
        const { change, id } = field.dataset;
        const { value } = field;
        const scene = canvas.scene;
        const actor = game.actors.get(id);

        switch (change) {
            case 'preset':
                if (value !== 'custom') await setScenePreset(scene, value);
                break;
            case 'cap':
                await setSceneCap(scene, Math.max(1, toInt(value)));
                break;
            case 'resource':
                await setSceneResource(scene, id, Math.max(0, toInt(value)));
                break;
            case 'personal': {
                const caster = personalCasters(scene).find(entry => entry.key === id);
                if (caster) await setPersonalValue(scene, caster.actor, value);
                break;
            }
            case 'element':
                await saveActorState(actor, { element: value || null });
                break;
            case 'used':
                await saveActorState(actor, { used: Math.max(0, toInt(value)) });
                break;
            case 'vesselOverride':
                await saveActorState(actor, { vesselOverride: optionalInt(value) });
                break;
            case 'powerOverride':
                await saveActorState(actor, { powerOverride: optionalInt(value) });
                break;
            case 'seesAll':
                await saveActorState(actor, { seesAll: field.checked });
                break;
        }
        this.render();
    }

    /* ---------- кнопки ---------- */

    static async onAdjustBackground(event, target) {
        const scene = canvas.scene;
        await setSceneBackground(scene, getSceneState(scene).background.value + Number(target.dataset.delta));
        this.render();
    }

    static async onAdjustInstability(event, target) {
        const scene = canvas.scene;
        await setSceneInstability(scene, getSceneState(scene).instability + Number(target.dataset.delta));
        this.render();
    }

    static async onAdjustResource(event, target) {
        const scene = canvas.scene;
        const { id, delta } = target.dataset;
        await setSceneResource(scene, id, Math.max(0, (getSceneState(scene).resources[id] ?? 0) + Number(delta)));
        this.render();
    }

    static async onRollAnomaly(event, target) {
        await rollAnomalyLevel(Number(target.dataset.level));
    }

    static async onNewScene() {
        const confirmed = await DialogV2.confirm({
            window: { title: game.i18n.localize('DHRES.Panel.newScene') },
            content: `<p>${game.i18n.localize('DHRES.Panel.newSceneConfirm')}</p>`
        });
        if (!confirmed) return;
        const options = {};
        for (const box of this.element.querySelectorAll('[data-reset]')) options[box.dataset.reset] = box.checked;
        await startNewScene(options);
        this.render();
        // После «Новой Сцены» предлагаем сразу настроить Ресурс (если его не оставили как есть).
        if (options.resources) openSceneSetup(canvas.scene);
    }

    /** Кнопка «Настроить Ресурс сцены»: окно, где выбираются пресеты Ресурса Элементов. */
    static onSetupResource() {
        openSceneSetup(canvas.scene);
    }

    static async onSpend(event, target) {
        await spendResource(game.actors.get(target.dataset.id));
        this.render();
    }

    static async onGiveBack(event, target) {
        await returnResource(game.actors.get(target.dataset.id), { restorePower: false });
        this.render();
    }

    static async onGiveBackPower(event, target) {
        await returnResource(game.actors.get(target.dataset.id), { restorePower: true });
        this.render();
    }

    /** Кнопки «Элементы», «Таблицы Аномалий», «Уведомления»: открывают окна настроек. */
    static onOpenSection(event, target) {
        SECTIONS[target.dataset.section]?.();
    }
}

/** Открывает панель GM (одну на клиент). */
export function openPanel() {
    if (!game.user.isGM) {
        ui.notifications.warn(game.i18n.localize('DHRES.Notify.gmOnly'));
        return null;
    }
    const existing = foundry.applications.instances.get(PANEL_ID);
    return existing ? existing.render({ force: true }) : new ResourcePanel().render({ force: true });
}
