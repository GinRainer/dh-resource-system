/** Идентификатор модуля. Должен совпадать с id в module.json. */
export const MODULE_ID = 'dh-resource-system';

/** Ключи настроек. Мировые настройки общие для всех, клиентские у каждого игрока свои. */
export const SETTINGS = Object.freeze({
    ELEMENTS: 'elements',
    ENABLED_ELEMENTS: 'enabledElements',
    PRESETS: 'backgroundPresets',
    DEFAULT_PRESET: 'defaultPreset',
    ANOMALY_TABLES: 'anomalyTables',
    EXTRA_ROLL_MODE: 'extraRollMode',
    /** Клиентская: показывать ли виджет Ресурса. */
    WIDGET: 'showWidget',
    /** Клиентская: положение виджета { left, top } в пикселях; пусто значит по центру экрана. */
    WIDGET_POSITION: 'widgetPosition',
    /** Уведомления по центру экрана: { duration, items: { [id]: { enabled, threshold, audience, text } } }. */
    NOTICES: 'notices',
    /** Мировая: предлагать настроить Ресурс сцены, когда GM активирует сцену в Foundry. */
    PROMPT_ON_ACTIVATE: 'promptOnSceneActivate',
    /** Мировая: как называется состояние Горения (названия или id статуса через запятую). */
    BURNING_NAMES: 'burningNames',
    /** Мировая: id домена-Элемента, который получает Ресурс от Горения (пусто: найти автоматически). */
    BURNING_ELEMENT: 'burningElement',
    /** Мировая: бросок заклинания совершается с помехой, когда на сцене закончился Ресурс Элемента персонажа. */
    SPELL_DISADVANTAGE: 'spellDisadvantage',
    /** Мировая: за каждые 5 Ресурса Воды на сцене +1 Фокус персонажам, использующим Воду. */
    WATER_FOCUS: 'waterFocus',
    /** Мировая: за каждые 5 Ресурса Огня на сцене +1 к Броскам Урона персонажей, использующих Огонь. */
    FIRE_DAMAGE: 'fireDamage',
    /** Мировая: окно Стресса за перегрузку Сосуда при получении Активации. */
    OVERLOAD_STRESS: 'overloadStress',
    /** Клиентская: показывать ли GM виджет-панель (Фон, Ресурс Элементов, бросок таблицы Аномалий). */
    GM_WIDGET: 'showGmWidget',
    /** Мировые: кости базы Льда и Космоса. */
    ICE_DIE: 'iceDie',
    FATE_DIE: 'fateDie',
    /** Мировая: что продвигает Отсчёт накопления Воздуха. */
    AIR_COUNTDOWN: 'airCountdown',
    /** Клиентская: положение виджета-панели GM { left, top } и свёрнутость { collapsed }. */
    GM_WIDGET_POSITION: 'gmWidgetPosition'
});

/** Ключи флагов документов. */
export const FLAGS = Object.freeze({
    SCENE_STATE: 'sceneState',
    ACTOR_STATE: 'actorState',
    /** Сцена: сколько Ресурса уже добавлено автоматикой источников (Горение и т.п.): { applied: { [elementId]: number } }. */
    AUTO_STATE: 'autoState',
    /** Сцена: личный Ресурс заклинателей: { [id актёра или несвязанного токена]: { element, value } }. */
    PERSONAL: 'personalResources'
});

/**
 * «Свойства» эффектов. Это ключи изменений (changes) обычных эффектов системы Daggerheart:
 * эффект на карте или на персонаже с изменением такого ключа и типом «Добавить» (add)
 * влияет на Сосуд и Фокус, пока эффект активен. Пути выглядят как флаги Foundry,
 * поэтому их можно вписать в окне эффекта (они же есть в подсказках списка ключей).
 */
export const EFFECT_KEYS = Object.freeze({
    /** Сколько мест в Сосуде занимает эффект (умножается на число зарядов, если они есть). */
    VESSEL_LOAD: `flags.${MODULE_ID}.vesselLoad`,
    /** Модификатор показателя Сосуда: повышает или понижает его максимум, пока эффект активен. */
    VESSEL_BONUS: `flags.${MODULE_ID}.vesselBonus`,
    /** Модификатор Фокуса: прибавляется к его значению по умолчанию. */
    POWER_BONUS: `flags.${MODULE_ID}.powerBonus`,
    /** Значение больше 0: игрок видит весь Фон и Ресурс всех элементов. */
    SEES_BACKGROUND: `flags.${MODULE_ID}.seesBackground`,
    /**
     * Рост Ресурса при трате: сколько Ресурса прибавляется Элементу персонажа каждый раз, когда персонаж
     * тратит Ресурс (после траты). Условие («Ресурс >= 10») задаётся обычным условием эффекта.
     */
    SPEND_GROWTH: `flags.${MODULE_ID}.spendGrowth`
});

/**
 * Имя переменной в данных формул Daggerheart (как @cast и @level): @dhres.cards.<домен>, @dhres.loadout.<домен>,
 * @dhres.resource, @dhres.resources.<Элемент>.
 */
export const ROLL_DATA_KEY = 'dhres';

/** Модуль DFreds Convenient Effects: его эффекты помечены флагами с этим id. */
export const CE_MODULE_ID = 'dfreds-convenient-effects';

/** Показатель Сосуда по умолчанию на первом Ранге; растёт на 1 за каждый новый Ранг. */
export const VESSEL_BASE = 2;

/** Старший уровень Нестабильности, у которого есть своя таблица Аномалий. */
export const MAX_TABLE_LEVEL = 3;

/**
 * Как считаются дополнительные броски Аномалий на уровнях Нестабильности выше 3.
 * Решение принято: каждый уровень выше 3 добавляет бросок (PER_LEVEL, по умолчанию).
 * Режим SINGLE оставлен настройкой на случай, если правило поменяется.
 */
export const EXTRA_ROLL_MODES = Object.freeze({
    /** Уровень 4 даёт 2 броска, уровень 5 даёт 3 и так далее. */
    PER_LEVEL: 'perLevel',
    /** Все уровни выше 3 дают ровно 2 броска. */
    SINGLE: 'single'
});

/**
 * Вкладка механик в листе персонажа. Один id служит и ключом части (PARTS), и ключом вкладки (TABS),
 * поэтому в шаблоне вкладки доступно tabs.dhresMechanics (так же, как tabs.features у системы).
 */
export const MECHANICS_TAB_ID = 'dhresMechanics';

/** Модуль Daggerheart Sleek UI: у него свой лист персонажа со своими вкладками. */
export const SLEEK_MODULE_ID = 'daggerheart-sleek-ui';
