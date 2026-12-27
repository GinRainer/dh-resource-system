/**
 * Данные по умолчанию. Пресеты и таблицы редактируются в панели GM и в настройках мира.
 * Элементов здесь нет: они берутся из доменов карт системы Daggerheart.
 */

/**
 * Элементы по умолчанию: Описание, Источники, Уникальная Механика (ключи локализации) и Нейтральная Сцена.
 * Домен мира получает эти значения по id, а если id другой (homebrew), по названию из names
 * (см. defaultElementKey в logic/elements.mjs). Всё, что GM вписал сам, важнее.
 * personal: у каждого заклинателя свой Ресурс; иначе он общий для всех заклинателей Элемента на сцене.
 * Ключи локализации записаны целиком, чтобы тест локализации видел каждый.
 */
export const DEFAULT_ELEMENTS = Object.freeze({
    fire: { names: ['огонь', 'fire'], startValue: 0, personal: false, mechanicName: 'DHRES.Elements.fire.mechanicName', description: 'DHRES.Elements.fire.description', sources: 'DHRES.Elements.fire.sources', mechanic: 'DHRES.Elements.fire.mechanic' },
    water: { names: ['вода', 'water'], startValue: 0, personal: false, mechanicName: 'DHRES.Elements.water.mechanicName', description: 'DHRES.Elements.water.description', sources: 'DHRES.Elements.water.sources', mechanic: 'DHRES.Elements.water.mechanic' },
    ice: { names: ['лёд', 'хлад', 'ice', 'frost'], startValue: 0, personal: true, mechanicName: 'DHRES.Elements.ice.mechanicName', description: 'DHRES.Elements.ice.description', mechanic: 'DHRES.Elements.ice.mechanic' },
    air: { names: ['воздух', 'air', 'wind'], startValue: 2, personal: true, mechanicName: 'DHRES.Elements.air.mechanicName', description: 'DHRES.Elements.air.description', mechanic: 'DHRES.Elements.air.mechanic' },
    earth: { names: ['земля', 'earth'], startValue: 0, personal: true, mechanicName: 'DHRES.Elements.earth.mechanicName', description: 'DHRES.Elements.earth.description', mechanic: 'DHRES.Elements.earth.mechanic' },
    life: { names: ['жизнь', 'life'], startValue: 0, personal: false, mechanicName: 'DHRES.Elements.life.mechanicName', description: 'DHRES.Elements.life.description', sources: 'DHRES.Elements.life.sources', mechanic: 'DHRES.Elements.life.mechanic' },
    death: { names: ['смерть', 'death'], startValue: 0, personal: false, mechanicName: 'DHRES.Elements.death.mechanicName', description: 'DHRES.Elements.death.description', sources: 'DHRES.Elements.death.sources', mechanic: 'DHRES.Elements.death.mechanic' },
    flesh: { names: ['плоть', 'flesh'], startValue: 0, personal: false, mechanicName: 'DHRES.Elements.flesh.mechanicName', description: 'DHRES.Elements.flesh.description', sources: 'DHRES.Elements.flesh.sources', mechanic: 'DHRES.Elements.flesh.mechanic' },
    blood: { names: ['кровь', 'blood'], startValue: 0, personal: true, mechanicName: 'DHRES.Elements.blood.mechanicName', description: 'DHRES.Elements.blood.description', mechanic: 'DHRES.Elements.blood.mechanic' },
    spirit: { names: ['дух', 'spirit'], startValue: 0, personal: true, mechanicName: 'DHRES.Elements.spirit.mechanicName', description: 'DHRES.Elements.spirit.description', mechanic: 'DHRES.Elements.spirit.mechanic' },
    light: { names: ['свет', 'light'], startValue: 0, personal: true, mechanicName: 'DHRES.Elements.light.mechanicName', description: 'DHRES.Elements.light.description', mechanic: 'DHRES.Elements.light.mechanic' },
    darkness: { names: ['тьма', 'darkness', 'shadow'], startValue: 0, personal: true, mechanicName: 'DHRES.Elements.darkness.mechanicName', description: 'DHRES.Elements.darkness.description', mechanic: 'DHRES.Elements.darkness.mechanic' },
    space: { names: ['пространство', 'врата', 'space', 'gates'], startValue: 1, personal: true, mechanicName: 'DHRES.Elements.space.mechanicName', description: 'DHRES.Elements.space.description', mechanic: 'DHRES.Elements.space.mechanic' },
    time: { names: ['время', 'time'], startValue: 1, personal: true, mechanicName: 'DHRES.Elements.time.mechanicName', description: 'DHRES.Elements.time.description', mechanic: 'DHRES.Elements.time.mechanic' },
    cosmos: { names: ['космос', 'судьба', 'cosmos', 'fate'], startValue: 0, personal: true, mechanicName: 'DHRES.Elements.cosmos.mechanicName', description: 'DHRES.Elements.cosmos.description', mechanic: 'DHRES.Elements.cosmos.mechanic' }
});

/** Тексты уведомлений по умолчанию (ключи локализации). */
export const DEFAULT_NOTICE_TEXT_KEYS = Object.freeze({
    backgroundMid: 'DHRES.Notices.backgroundMid.text',
    backgroundHigh: 'DHRES.Notices.backgroundHigh.text',
    instability: 'DHRES.Notices.instability.text'
});

/** Названия уведомлений в панели GM (ключи локализации). */
export const NOTICE_LABEL_KEYS = Object.freeze({
    backgroundMid: 'DHRES.Notices.backgroundMid.label',
    backgroundHigh: 'DHRES.Notices.backgroundHigh.label',
    instability: 'DHRES.Notices.instability.label'
});

/** Подписи вариантов «Кому показывать» (ключи локализации). */
export const NOTICE_AUDIENCE_KEYS = Object.freeze({
    all: 'DHRES.Notices.audience.all',
    seers: 'DHRES.Notices.audience.seers',
    gm: 'DHRES.Notices.audience.gm'
});

/** Названия Горения по умолчанию (через запятую): русское и английское. GM меняет их в настройках модуля. */
export const DEFAULT_BURNING_NAMES = 'Горение, Burning';

/**
 * Источники Ресурса из стаков состояний на сцене. Каждые `per` стаков состояния на всей сцене суммарно
 * (на любых токенах) дают Элементу `bonus` Ресурса. Названия состояния берутся из мировой настройки namesSetting.
 * Какой Элемент получает Ресурс: id из настройки elementSetting, иначе Элемент с id `element`, иначе единственный
 * Элемент с названием из elementLabels (без учёта регистра).
 * Следующие Элементы добавляются сюда же.
 */
export const STACK_SOURCES = Object.freeze([
    Object.freeze({
        id: 'burning',
        element: 'fire',
        elementLabels: Object.freeze(['огонь', 'fire']),
        per: 10,
        bonus: 5,
        namesSetting: 'burningNames',
        elementSetting: 'burningElement',
        labelKey: 'DHRES.Auto.burning'
    })
]);

export const DEFAULT_PRESETS = Object.freeze({
    thin: { id: 'thin', order: 0, cap: 10, nameKey: 'DHRES.Presets.thin', name: '' },
    normal: { id: 'normal', order: 1, cap: 30, nameKey: 'DHRES.Presets.normal', name: '' },
    rich: { id: 'rich', order: 2, cap: 50, nameKey: 'DHRES.Presets.rich', name: '' },
    superrich: { id: 'superrich', order: 3, cap: 100, nameKey: 'DHRES.Presets.superrich', name: '' }
});

export const DEFAULT_PRESET_ID = 'normal';

/** UUID таблиц Аномалий по уровням Нестабильности 0–3 (пусто, пока не привязаны). */
export const DEFAULT_ANOMALY_TABLES = Object.freeze({ 0: '', 1: '', 2: '', 3: '' });
