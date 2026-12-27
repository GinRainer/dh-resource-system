/**
 * 0.14.0: стихийные бонусы от Ресурса сцены. Вода: за каждые 5 Ресурса +1 Фокус использующим Воду.
 * Огонь: за каждые 5 Ресурса +1 к Броскам Урона использующим Огонь. Чистая логика проверяется напрямую,
 * слой Foundry (бонус Фокуса, хук preDamageAction) на заглушках.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { elementBonus, planElementBonus } from '../scripts/logic/element-bonus.mjs';
import { SETTINGS, MODULE_ID, FLAGS } from '../scripts/constants.mjs';

const root = new URL('..', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf-8');
const readJson = path => JSON.parse(read(path));

/* ---------- расчёт ---------- */

test('бонус за Ресурс: +1 за каждые 5, неполная пятёрка и мусор не считаются', () => {
    assert.deepEqual([0, 4, 5, 9, 10, 14, 15, 50].map(n => elementBonus(n)), [0, 0, 1, 1, 2, 2, 3, 10]);
    assert.equal(elementBonus(-3), 0);
    assert.equal(elementBonus('x'), 0);
    assert.equal(elementBonus(7, { per: 0 }), 0);
    assert.equal(elementBonus(7, { per: 7 }), 1);
});

const base = { element: 'water', required: 'water', resources: { water: 12, fire: 3 } };

test('правило Воды: применяется к использующим Воду по Ресурсу их Элемента', () => {
    const plan = planElementBonus(base);
    assert.equal(plan.applies, true);
    assert.equal(plan.bonus, 2);
    assert.equal(plan.resource, 12);
});

test('правило Огня: считается по Ресурсу Огня, а не чужого Элемента', () => {
    const plan = planElementBonus({ element: 'fire', required: 'fire', resources: { water: 12, fire: 7 } });
    assert.deepEqual([plan.applies, plan.bonus], [true, 1]);
    assert.equal(planElementBonus({ ...base, required: 'fire' }).applies, false);
    assert.equal(planElementBonus({ element: 'fire', required: 'fire', resources: { water: 5 } }).applies, false);
});

test('бонуса нет: Элемента нет, Ресурс 0 или мусор, настройка выключена', () => {
    const reasons = overrides => planElementBonus({ ...base, ...overrides }).reason;
    assert.equal(reasons({ element: null }), 'noElement');
    assert.equal(reasons({ element: 'fire' }), 'notElement');
    assert.equal(reasons({ resources: { water: 0 } }), 'noResource');
    assert.equal(reasons({ resources: {} }), 'noResource');
    assert.equal(reasons({ resources: undefined }), 'noResource');
    assert.equal(reasons({ enabled: false }), 'disabled');
});

/* ---------- слой Foundry на заглушках ---------- */

const domains = { fire: { id: 'fire', label: 'Огонь' }, water: { id: 'water', label: 'Вода' } };

function stubFoundry({ resources = { fire: 10, water: 5 }, element = 'water', flags = {} } = {}) {
    const settings = {
        [SETTINGS.PRESETS]: { normal: { id: 'normal', cap: 30 } },
        [SETTINGS.DEFAULT_PRESET]: 'normal',
        [SETTINGS.ENABLED_ELEMENTS]: ['fire', 'water'],
        [SETTINGS.ELEMENTS]: {},
        [SETTINGS.WATER_FOCUS]: true,
        [SETTINGS.FIRE_DAMAGE]: true
    };
    const hooks = [];
    globalThis.foundry = {
        utils: { deepClone: value => structuredClone(value), debounce: fn => fn },
        dice: { terms: { OperatorTerm: class { constructor(options) { this.operator = options.operator; } } } }
    };
    globalThis.Roll = { parse: formula => [{ formula }] };
    globalThis.CONFIG = { DH: { id: 'daggerheart', DOMAIN: { allDomains: () => domains } } };
    globalThis.canvas = { scene: { id: 's1', getFlag: (module, key) => flags[key] } };
    globalThis.game = {
        i18n: { lang: 'ru', has: () => false, localize: key => key },
        settings: { get: (module, key) => settings[key] },
        system: { id: 'daggerheart', api: {} }
    };
    globalThis.Hooks = { on: (name, fn) => hooks.push({ name, fn }) };
    const actor = {
        name: 'Аэлита',
        getFlag: (module, key) => (module === MODULE_ID && key === FLAGS.ACTOR_STATE ? { element } : undefined)
    };
    const restore = () => {
        for (const key of ['foundry', 'Roll', 'CONFIG', 'canvas', 'game', 'Hooks']) delete globalThis[key];
    };
    return { actor, hooks, restore };
}

const sceneFlags = resources => ({ [FLAGS.SCENE_STATE]: { resources, background: { cap: 30, preset: 'normal', value: 0 } } });

test('Вода: getMagic прибавляет бонус Фокуса к модификатору, Элемент смотрится у самого персонажа', async () => {
    const env = stubFoundry({ flags: sceneFlags({ fire: 10, water: 11 }), element: 'water' });
    env.actor.system = { tier: 1 };
    try {
        const { getMagic } = await import('../scripts/data/actor-state.mjs');
        const magic = getMagic(env.actor);
        assert.equal(magic.element, 'water');
        assert.equal(magic.power.modifier, 2, 'за 11 Ресурса Воды +2 Фокуса');
        assert.equal(magic.power.max, 4, 'Сосуд 2 (Ранг 1) + бонус Воды');
    } finally {
        env.restore();
    }
});

test('Вода: без Ресурса или с другим Элементом бонуса нет, модификатор остаётся прежним', async () => {
    for (const options of [{ flags: sceneFlags({ fire: 10, water: 4 }) }, { element: 'fire' }]) {
        const env = stubFoundry(options);
        try {
            const { getMagic } = await import('../scripts/data/actor-state.mjs');
            assert.equal(getMagic(env.actor).power.modifier, 0, JSON.stringify(options));
        } finally {
            env.restore();
        }
    }
});

test('Огонь: хук preDamageAction дописывает временный модификатор с бонусом в конфиг броска', async () => {
    const env = stubFoundry({ flags: sceneFlags({ fire: 11, water: 5 }), element: 'fire' });
    try {
        const { onPreDamageAction } = await import('../scripts/data/element-bonus.mjs');
        const config = { actor: env.actor, damageOptions: {} };
        const plan = onPreDamageAction({}, config);
        assert.equal(plan.applies, true);
        assert.equal(plan.bonus, 2);
        const modifier = config.damageOptions.tempModifiers.dhresFire;
        assert.equal(modifier.enabled, true);
        assert.equal(modifier.value, 2);
        assert.equal(typeof modifier.callback, 'function');
    } finally {
        env.restore();
    }
});

test('Огонь: не трогает бросок других Элементов, без Ресурса, при выключенной настройке или без damageOptions', async () => {
    const cases = [
        { element: 'water', flags: sceneFlags({ fire: 10, water: 5 }) },
        { element: 'fire', flags: sceneFlags({ fire: 4 }) },
        { element: 'fire', flags: sceneFlags({}) }
    ];
    for (const options of cases) {
        const env = stubFoundry(options);
        try {
            const { onPreDamageAction } = await import('../scripts/data/element-bonus.mjs');
            const config = { actor: env.actor, damageOptions: {} };
            assert.equal(onPreDamageAction({}, config), null, JSON.stringify(options));
            assert.equal(config.damageOptions.tempModifiers, undefined);
        } finally {
            env.restore();
        }
    }
});

test('Огонь: сбой расчёта не мешает броску урона', async () => {
    const env = stubFoundry();
    try {
        const { onPreDamageAction } = await import('../scripts/data/element-bonus.mjs');
        const broken = { name: 'Сломан', getFlag: () => { throw new Error('нет флага'); } };
        const silence = console.error;
        console.error = () => {};
        try {
            assert.equal(onPreDamageAction({}, { actor: broken, damageOptions: {} }), null);
        } finally {
            console.error = silence;
        }
    } finally {
        env.restore();
    }
});

test('Огонь: подключается к daggerheart.preDamageAction один раз и никогда не отменяет действие', async () => {
    const env = stubFoundry();
    try {
        const { registerFireDamageBonus, onPreDamageAction, hookName } = await import('../scripts/data/element-bonus.mjs');
        assert.equal(hookName(), 'daggerheart.preDamageAction');
        assert.equal(registerFireDamageBonus(), 'daggerheart.preDamageAction');
        registerFireDamageBonus();
        assert.equal(env.hooks.length, 1, 'повторный вызов ничего не дублирует');
        assert.equal(env.hooks[0].fn, onPreDamageAction);
        assert.notEqual(onPreDamageAction({}, { actor: env.actor, damageOptions: {} }), false);
    } finally {
        env.restore();
    }
});

/* ---------- подключение и тексты ---------- */

test('подключение: хук Огня регистрируется в main.mjs для системы Daggerheart, обе настройки мировые и включены', () => {
    const main = read('scripts/main.mjs');
    assert.match(main, /game\.system\.id === 'daggerheart'\) safely\('[^']+', registerFireDamageBonus/);
    const settings = read('scripts/settings.mjs');
    for (const key of ['WATER_FOCUS', 'FIRE_DAMAGE']) assert.match(settings, new RegExp(`SETTINGS\\.${key}`));
    for (const key of ['waterFocus', 'fireDamage']) {
        assert.match(settings, new RegExp(`register\\(SETTINGS\\.[A-Z_]+, \\{\\n[\\s\\S]*?DHRES\\.Settings\\.${key}\\.name`));
    }
});

test('тексты: обе настройки есть на обоих языках, у чистой логики есть правило «за каждые 5»', () => {
    for (const lang of ['ru', 'en']) {
        const dict = readJson(`lang/${lang}.json`).DHRES;
        for (const key of ['waterFocus', 'fireDamage']) {
            assert.ok(dict.Settings[key].name && dict.Settings[key].hint, `${lang}: Settings.${key}`);
        }
    }
    const logic = read('scripts/logic/element-bonus.mjs');
    assert.match(logic, /per = 5/);
});

test('названия механик: у каждого Элемента по умолчанию на обоих языках, у Огня и Воды ключи в defaults', () => {
    for (const lang of ['ru', 'en']) {
        const dict = readJson(`lang/${lang}.json`).DHRES;
        for (const [id, entry] of Object.entries(dict.Elements)) {
            assert.ok(entry.mechanicName?.length, `${lang}: Elements.${id}.mechanicName`);
        }
        assert.ok(dict.Panel.elementMechanicName && dict.Panel.elementMechanicNameHint, lang);
    }
    const defaults = read('scripts/defaults.mjs');
    assert.match(defaults, /fire: \{[^}]*mechanicName: 'DHRES\.Elements\.fire\.mechanicName'/s);
    assert.match(defaults, /water: \{[^}]*mechanicName: 'DHRES\.Elements\.water\.mechanicName'/s);
    const editor = read('scripts/apps/elements-editor.mjs');
    assert.ok(editor.includes('elementMechanicName') && editor.includes('mechanicName: el.displayMechanicName'));
    assert.match(read('templates/mechanics-content.hbs'), /dhresMechanics\.mechanicName/);
});
