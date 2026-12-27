import { MODULE_ID, SETTINGS, EXTRA_ROLL_MODES } from './constants.mjs';
import { DEFAULT_PRESETS, DEFAULT_PRESET_ID, DEFAULT_ANOMALY_TABLES } from './defaults.mjs';
import { ResourcePanel, PANEL_ID } from './apps/panel.mjs';
import { ElementsPicker } from './apps/elements-picker.mjs';
import { ElementsEditor, ELEMENTS_EDITOR_ID } from './apps/elements-editor.mjs';
import { TablesWindow } from './apps/tables-window.mjs';
import { NoticesSettings } from './apps/notices-settings.mjs';
import { CircleWindow } from './apps/circle-window.mjs';
import { refreshWidget } from './apps/widget.mjs';
import { refreshGmWidget } from './apps/gm-widget.mjs';
import { refreshMechanicsTabs } from './apps/mechanics-tab.mjs';
import { refreshBackgroundBar } from './apps/background-bar.mjs';

/** Регистрирует настройки и кнопки окон GM в настройках модуля. */
export function registerSettings() {
    const register = (key, data) => game.settings.register(MODULE_ID, key, { scope: 'world', ...data });

    /** Данные модуля по доменам-элементам: { [id домена]: { startValue, mechanic } }. */
    register(SETTINGS.ELEMENTS, {
        config: false,
        type: Object,
        default: {},
        onChange: () => {
            refreshMechanicsTabs();
            refreshGmWidget();
        }
    });

    /** id доменов, которые работают как Элементы («Доступные элементы»). */
    register(SETTINGS.ENABLED_ELEMENTS, {
        config: false,
        type: Array,
        default: [],
        onChange: () => {
            for (const id of [PANEL_ID, ELEMENTS_EDITOR_ID]) foundry.applications.instances.get(id)?.render();
            refreshWidget();
            refreshGmWidget();
            refreshMechanicsTabs();
        }
    });

    register(SETTINGS.PRESETS, {
        config: false,
        type: Object,
        default: foundry.utils.deepClone(DEFAULT_PRESETS)
    });

    register(SETTINGS.DEFAULT_PRESET, {
        config: false,
        type: String,
        default: DEFAULT_PRESET_ID
    });

    register(SETTINGS.ANOMALY_TABLES, {
        config: false,
        type: Object,
        default: foundry.utils.deepClone(DEFAULT_ANOMALY_TABLES),
        onChange: () => refreshGmWidget()
    });

    register(SETTINGS.EXTRA_ROLL_MODE, {
        name: 'DHRES.Settings.extraRollMode.name',
        hint: 'DHRES.Settings.extraRollMode.hint',
        config: true,
        type: String,
        default: EXTRA_ROLL_MODES.PER_LEVEL,
        onChange: () => refreshGmWidget(),
        choices: {
            [EXTRA_ROLL_MODES.PER_LEVEL]: 'DHRES.Settings.extraRollMode.perLevel',
            [EXTRA_ROLL_MODES.SINGLE]: 'DHRES.Settings.extraRollMode.single'
        }
    });

    /** Уведомления о Магическом Фоне: только изменённые значения, остальное достраивается по умолчанию. */
    register(SETTINGS.NOTICES, {
        config: false,
        type: Object,
        default: {},
        onChange: () => {
            refreshGmWidget();
            refreshWidget();
        }
    });

    /** Бросок заклинания с помехой, когда на сцене закончился Ресурс Элемента персонажа (хук daggerheart.preUseAction). */
    register(SETTINGS.SPELL_DISADVANTAGE, {
        name: 'DHRES.Settings.spellDisadvantage.name',
        hint: 'DHRES.Settings.spellDisadvantage.hint',
        config: true,
        type: Boolean,
        default: true
    });

    /** За каждые 5 Ресурса Воды на сцене +1 Фокус персонажам, использующим Воду. */
    register(SETTINGS.WATER_FOCUS, {
        name: 'DHRES.Settings.waterFocus.name',
        hint: 'DHRES.Settings.waterFocus.hint',
        config: true,
        type: Boolean,
        default: true
    });

    /** За каждые 5 Ресурса Огня на сцене +1 к Броскам Урона персонажей, использующих Огонь (хук daggerheart.preDamageAction). */
    register(SETTINGS.FIRE_DAMAGE, {
        name: 'DHRES.Settings.fireDamage.name',
        hint: 'DHRES.Settings.fireDamage.hint',
        config: true,
        type: Boolean,
        default: true
    });

    register(SETTINGS.OVERLOAD_STRESS, {
        name: 'DHRES.Settings.overloadStress.name',
        hint: 'DHRES.Settings.overloadStress.hint',
        config: true,
        type: Boolean,
        default: true
    });

    register(SETTINGS.ICE_DIE, {
        name: 'DHRES.Settings.iceDie.name',
        hint: 'DHRES.Settings.iceDie.hint',
        config: true,
        type: String,
        default: '1d4, 1d6, 1d8, 1d12'
    });

    register(SETTINGS.FATE_DIE, {
        name: 'DHRES.Settings.fateDie.name',
        hint: 'DHRES.Settings.fateDie.hint',
        config: true,
        type: String,
        default: '1d6, 1d8, 1d10, 1d12'
    });

    register(SETTINGS.AIR_COUNTDOWN, {
        name: 'DHRES.Settings.airCountdown.name',
        hint: 'DHRES.Settings.airCountdown.hint',
        config: true,
        type: String,
        default: 'actionRoll',
        choices: {
            actionRoll: 'DAGGERHEART.CONFIG.CountdownProgressType.actionRoll',
            characterSpotlight: 'DAGGERHEART.CONFIG.CountdownProgressType.characterSpotlight',
            spotlight: 'DAGGERHEART.CONFIG.CountdownProgressType.spotlight',
            custom: 'DAGGERHEART.CONFIG.CountdownProgressType.custom'
        }
    });

    /** Предлагать настроить Ресурс сцены, когда GM активирует сцену (нативная «Активировать» в Foundry). */
    register(SETTINGS.PROMPT_ON_ACTIVATE, {
        name: 'DHRES.Settings.promptOnActivate.name',
        hint: 'DHRES.Settings.promptOnActivate.hint',
        config: true,
        type: Boolean,
        default: true
    });

    /** Полоса Магического Фона над трекером Страха. */
    register(SETTINGS.BACKGROUND_BAR, {
        name: 'DHRES.Settings.backgroundBar.name',
        hint: 'DHRES.Settings.backgroundBar.hint',
        scope: 'client',
        config: true,
        type: Boolean,
        default: true,
        onChange: () => refreshBackgroundBar()
    });

    register(SETTINGS.BACKGROUND_BAR_DETACHED, {
        name: 'DHRES.Settings.backgroundBarDetached.name',
        hint: 'DHRES.Settings.backgroundBarDetached.hint',
        scope: 'client',
        config: true,
        type: Boolean,
        default: false,
        onChange: () => refreshBackgroundBar()
    });

    register(SETTINGS.BACKGROUND_BAR_POSITION, { scope: 'client', config: false, type: Object, default: {} });

    register(SETTINGS.BACKGROUND_STATES, {
        name: 'DHRES.Settings.backgroundStates.name',
        hint: 'DHRES.Settings.backgroundStates.hint',
        config: true,
        type: String,
        default: '',
        onChange: () => refreshBackgroundBar()
    });

    /** Клиентская настройка: у каждого пользователя своя. */
    register(SETTINGS.WIDGET, {
        name: 'DHRES.Settings.widget.name',
        hint: 'DHRES.Settings.widget.hint',
        scope: 'client',
        config: true,
        type: Boolean,
        default: true,
        onChange: () => refreshWidget()
    });

    /** Клиентская настройка GM: виджет-панель (Фон, Ресурс Элементов, бросок таблицы Аномалий). */
    register(SETTINGS.GM_WIDGET, {
        name: 'DHRES.Settings.gmWidget.name',
        hint: 'DHRES.Settings.gmWidget.hint',
        scope: 'client',
        config: true,
        type: Boolean,
        default: true,
        onChange: () => refreshGmWidget()
    });

    /** Положение и свёрнутость виджета-панели GM на этом устройстве (не показывается в окне настроек). */
    register(SETTINGS.GM_WIDGET_POSITION, {
        scope: 'client',
        config: false,
        type: Object,
        default: {}
    });

    /** Положение виджета на этом устройстве. Меняется перетаскиванием, не показывается в окне настроек. */
    register(SETTINGS.WIDGET_POSITION, {
        scope: 'client',
        config: false,
        type: Object,
        default: {}
    });

    // Каждый раздел открывается своей кнопкой (все они доступны только GM). Ключи записаны целиком,
    // чтобы тест локализации видел каждый.
    const menu = (key, icon, type, labels) =>
        game.settings.registerMenu(MODULE_ID, key, { ...labels, icon, type, restricted: true });

    menu('panel', 'fa-solid fa-hat-wizard', ResourcePanel, {
        name: 'DHRES.Settings.panel.name',
        label: 'DHRES.Settings.panel.label',
        hint: 'DHRES.Settings.panel.hint'
    });
    // Окно Кругов нужно и игрокам, поэтому без restricted.
    game.settings.registerMenu(MODULE_ID, 'circles', {
        name: 'DHRES.Circles.title',
        label: 'DHRES.Circles.open',
        hint: 'DHRES.Circles.menuHint',
        icon: 'fa-solid fa-circle-nodes',
        type: CircleWindow,
        restricted: false
    });
    menu('elements', 'fa-solid fa-swatchbook', ElementsPicker, {
        name: 'DHRES.Settings.elements.name',
        label: 'DHRES.Settings.elements.label',
        hint: 'DHRES.Settings.elements.hint'
    });
    menu('elementsData', 'fa-solid fa-fire', ElementsEditor, {
        name: 'DHRES.Settings.elementsData.name',
        label: 'DHRES.Settings.elementsData.label',
        hint: 'DHRES.Settings.elementsData.hint'
    });
    menu('tables', 'fa-solid fa-dice', TablesWindow, {
        name: 'DHRES.Settings.tables.name',
        label: 'DHRES.Settings.tables.label',
        hint: 'DHRES.Settings.tables.hint'
    });
    menu('noticeSettings', 'fa-solid fa-bell', NoticesSettings, {
        name: 'DHRES.Settings.noticeSettings.name',
        label: 'DHRES.Settings.noticeSettings.label',
        hint: 'DHRES.Settings.noticeSettings.hint'
    });
}
