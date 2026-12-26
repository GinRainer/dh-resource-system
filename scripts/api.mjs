/**
 * Публичный API модуля: game.modules.get('dh-resource-system').api
 */
import { MODULE_ID, EFFECT_KEYS, SETTINGS } from './constants.mjs';
import { addBackground, removeBackground, anomalyPlan } from './logic/background.mjs';
import { vesselMax, vesselState, powerMax, powerState } from './logic/vessel.mjs';
import { elementsCollection, presetsCollection, anomalyTables, noticesCollection } from './data/collections.mjs';
import {
    getSceneState,
    setScenePreset,
    setSceneCap,
    setSceneResource,
    setSceneResources,
    setSceneInstability,
    setSceneBackground
} from './data/scene-state.mjs';
import { getActorState, saveActorState, getVessel, getPower, getMagic } from './data/actor-state.mjs';
import { spendResource, returnResource, rollAnomaly, rollAnomalyLevel, rollCurrentAnomaly, startNewScene } from './data/actions.mjs';
import { openPanel } from './apps/panel.mjs';
import { openElementsEditor } from './apps/elements-editor.mjs';
import { openTablesWindow } from './apps/tables-window.mjs';
import { openNoticesSettings } from './apps/notices-settings.mjs';
import { openSceneSetup } from './apps/scene-setup.mjs';
import { resolveResource } from './logic/resource-presets.mjs';
import { planSpellDisadvantage } from './logic/disadvantage.mjs';
import { refreshGmWidget } from './apps/gm-widget.mjs';
import { showNotice, previewNotice } from './apps/notices.mjs';
import { syncAutoResources, describeAutoSources, resetAutoApplied, debugAutoSources } from './data/auto-resource.mjs';

export function buildApi() {
    return {
        MODULE_ID,

        /** Открыть панель GM (то же, что кнопка в настройках модуля). Подходит для макроса. */
        openPanel,

        /** Окна настроек: данные Элементов, таблицы Аномалий, уведомления (те же кнопки есть в настройках модуля). */
        openElementsEditor,
        openTablesWindow,
        openNoticesSettings,

        /** Окно «Ресурс сцены»: пресеты Ресурса для Элементов игроков и противников на сцене (по умолчанию текущая). */
        openSceneSetup,

        /**
         * Элементы: available, list, get, setEnabled,
         * upsert({ id, startValue, description, sources, mechanic, presets: [{ id, name, mode: 'set' | 'add', value }] }).
         */
        elements: elementsCollection,
        presets: presetsCollection,
        anomalyTables,

        /**
         * Уведомления о Магическом Фоне по центру экрана: настройки (get, patch, setDuration, reset),
         * показ у себя (show) и пробный показ по id: backgroundMid, backgroundHigh, instability (preview).
         */
        notices: {
            get: () => noticesCollection.get(),
            patch: (id, fields) => noticesCollection.patch(id, fields),
            setDuration: seconds => noticesCollection.setDuration(seconds),
            reset: () => noticesCollection.reset(),
            show: (text, options = {}) => showNotice({ text, ...options }),
            preview: id => previewNotice(id, getSceneState(canvas.scene))
        },

        /**
         * Автоматический Ресурс из состояний на сцене (Горение даёт Ресурс Огня): describe — сколько стаков и
         * сколько Ресурса положено, sync — пересчитать сейчас (только клиент активного GM), reset — забыть,
         * сколько уже добавлено (после замены Ресурса целиком), и пересчитать.
         */
        automation: {
            describe: (scene = canvas.scene) => describeAutoSources(scene),
            /** Печатает в консоль, что видит автоматика: Элемент, названия, подошедшие эффекты и все эффекты на токенах сцены. */
            debug: (scene = canvas.scene) => debugAutoSources(scene),
            sync: (scene = canvas.scene) => syncAutoResources(scene),
            reset: (scene = canvas.scene, elementIds = null) => resetAutoApplied(scene, elementIds)
        },

        /**
         * Виджет-панель GM (Фон, Нестабильность, Ресурс Элементов, бросок таблицы Аномалий по текущему уровню):
         * show и hide включают и выключают её у этого GM (клиентская настройка), refresh перерисовывает.
         */
        gmWidget: {
            show: () => game.settings.set(MODULE_ID, SETTINGS.GM_WIDGET, true),
            hide: () => game.settings.set(MODULE_ID, SETTINGS.GM_WIDGET, false),
            refresh: () => refreshGmWidget()
        },

        /** Ключи изменений эффектов, через которые карты влияют на Сосуд и Фокус. */
        effectKeys: EFFECT_KEYS,

        scene: {
            getState: scene => getSceneState(scene),
            setPreset: (presetId, scene = canvas.scene) => setScenePreset(scene, presetId),
            setCap: (cap, scene = canvas.scene) => setSceneCap(scene, cap),
            setResource: (elementId, value, scene = canvas.scene) => setSceneResource(scene, elementId, value),
            /** Ресурс нескольких элементов одной записью: { fire: 5, water: 2 }. */
            setResources: (values, scene = canvas.scene) => setSceneResources(scene, values),
            setInstability: (level, scene = canvas.scene) => setSceneInstability(scene, level),
            setBackground: (value, scene = canvas.scene) => setSceneBackground(scene, value),
            startNew: startNewScene
        },

        actor: {
            getState: actor => getActorState(actor),
            /** Сосуд: показатель, модификатор эффектов (modifier), нагрузка эффектами (load), свободное место, перегрузка. */
            getVessel: actor => getVessel(actor),
            /** Фокус: максимум, потрачено, осталось (free), модификатор от эффектов. */
            getPower: actor => getPower(actor),
            /** Сосуд, Фокус и видимость Фона одним объектом. */
            getMagic: actor => getMagic(actor),
            setElement: (actor, elementId) => saveActorState(actor, { element: elementId }),
            /** Показатель Сосуда вручную; null возвращает расчёт по Рангу плюс модификатор эффектов (vesselBonus). */
            setVessel: (actor, value) => saveActorState(actor, { vesselOverride: value }),
            /** Фокус вручную; null возвращает значение по умолчанию (Сосуд плюс модификаторы). */
            setPower: (actor, value) => saveActorState(actor, { powerOverride: value }),
            /** Сколько Фокуса потрачено за Сцену. */
            setUsed: (actor, value) => saveActorState(actor, { used: value }),
            /** Ручной флаг «видит весь Фон» (ещё его даёт эффект с ключом seesBackground). */
            setSeesAll: (actor, value) => saveActorState(actor, { seesAll: Boolean(value) })
        },

        /**
         * Действия: потратить и вернуть Ресурс, бросить таблицу Аномалий. Потратить и вернуть доступны и игрокам.
         * rollCurrentAnomaly бросает таблицу по текущему уровню Нестабильности сцены (в том числе уровня 0).
         */
        actions: { spend: spendResource, giveBack: returnResource, rollAnomaly, rollAnomalyLevel, rollCurrentAnomaly },

        /** Чистая логика без обращений к Foundry. */
        logic: {
            addBackground,
            removeBackground,
            anomalyPlan,
            vesselMax,
            vesselState,
            powerMax,
            powerState,
            resolveResource,
            planSpellDisadvantage
        }
    };
}
