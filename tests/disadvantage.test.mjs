/**
 * 0.13.0: помеха на Броски Заклинаний, когда на сцене закончился Ресурс Элемента персонажа.
 * Расчёт проверяется напрямую, хук системы daggerheart.preUseAction на заглушках Foundry.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    ADVANTAGE,
    SPELL_ROLL_TYPE,
    advantageValue,
    withDisadvantage,
    planSpellDisadvantage
} from '../scripts/logic/disadvantage.mjs';
import { SETTINGS, MODULE_ID, FLAGS } from '../scripts/constants.mjs';

const root = new URL('..', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf-8');
const readJson = path => JSON.parse(read(path));

/* ---------- расчёт ---------- */

test('значение преимущества: числа, объект с type и мусор приводятся к -1, 0 или 1', () => {
    assert.deepEqual([1, 0, -1, 2, -5].map(advantageValue), [1, 0, -1, 1, -1]);
    assert.equal(advantageValue({ type: -1 }), -1);
    assert.equal(advantageValue({ type: 1 }), 1);
    for (const junk of [undefined, null, 'x', NaN, {}, []]) assert.equal(advantageValue(junk), 0, String(junk));
    assert.deepEqual(Object.values(ADVANTAGE), [-1, 0, 1]);
});

test('помеха складывается по правилам Daggerheart: гасит преимущество, обычный бросок делает бросок с помехой, помехи не суммируются', () => {
    assert.equal(withDisadvantage(1), 0);
    assert.equal(withDisadvantage(0), -1);
    assert.equal(withDisadvantage(-1), -1);
    assert.equal(withDisadvantage(undefined), -1);
});

const base = { rollType: SPELL_ROLL_TYPE, element: 'fire', resources: { fire: 0, water: 4 } };

test('помеха ставится, когда Ресурса Элемента персонажа на сцене 0 и бросок — заклинание', () => {
    const plan = planSpellDisadvantage(base);
    assert.equal(plan.applies, true);
    assert.equal(plan.element, 'fire');
    assert.equal(plan.advantage, -1);
    assert.equal(plan.cancelsAdvantage, false);
    assert.equal(plan.alreadyDisadvantage, false);
});

test('помеха смотрит на Ресурс Элемента самого персонажа, а не чужого', () => {
    assert.equal(planSpellDisadvantage({ ...base, element: 'water' }).applies, false);
    assert.equal(planSpellDisadvantage({ ...base, resources: { fire: 1, water: 0 } }).applies, false);
    assert.equal(planSpellDisadvantage({ ...base, resources: { fire: 1, water: 0 }, element: 'water' }).applies, true);
});

test('помехи нет: другой тип броска, есть Ресурс, нет или неизвестен Элемент, настройка выключена', () => {
    const reasons = overrides => planSpellDisadvantage({ ...base, ...overrides }).reason;
    assert.equal(reasons({ rollType: 'attack' }), 'notSpell');
    assert.equal(reasons({ rollType: 'trait' }), 'notSpell');
    assert.equal(reasons({ rollType: undefined }), 'notSpell');
    assert.equal(reasons({ resources: { fire: 1 } }), 'hasResource');
    assert.equal(reasons({ element: null }), 'noElement');
    assert.equal(reasons({ element: 'void' }), 'unknownElement');
    assert.equal(reasons({ resources: undefined }), 'unknownElement');
    assert.equal(reasons({ enabled: false }), 'disabled');
});

test('помеха и преимущество: преимущество гасится, существующая помеха остаётся помехой', () => {
    const withAdv = planSpellDisadvantage({ ...base, advantage: 1 });
    assert.deepEqual([withAdv.advantage, withAdv.cancelsAdvantage], [0, true]);
    const withDis = planSpellDisadvantage({ ...base, advantage: -1 });
    assert.deepEqual([withDis.advantage, withDis.alreadyDisadvantage, withDis.cancelsAdvantage], [-1, true, false]);
    assert.equal(planSpellDisadvantage({ ...base, advantage: { type: 1 } }).advantage, 0);
});

test('Ресурс, ушедший в отрицательное или мусор, считается нулём только для настоящего нуля и минуса', () => {
    assert.equal(planSpellDisadvantage({ ...base, resources: { fire: -2 } }).applies, true);
    assert.equal(planSpellDisadvantage({ ...base, resources: { fire: 0.0 } }).applies, true);
    assert.equal(planSpellDisadvantage({ ...base, resources: { fire: 'x' } }).applies, false, 'нечисловое значение не считается нулём');
});

/* ---------- хук на заглушках Foundry ---------- */

class FakeElement {
    children = [];
    className = '';
    textContent = '';
    isConnected = true;
    classList = { add: () => {} };
    appendChild(child) {
        child.parent = this;
        this.children.push(child);
        return child;
    }
    remove() {
        if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this);
    }
    get firstElementChild() {
        return this.children[0];
    }
}

/** Слой уведомлений создаётся один раз за запуск (apps/notices.mjs хранит его в модуле), поэтому «тело страницы» общее. */
const sharedBody = new FakeElement();
const noticeLayer = () => sharedBody.firstElementChild;
const shownNotices = () => noticeLayer()?.children ?? [];

const domains = { fire: { id: 'fire', label: 'Огонь' }, water: { id: 'water', label: 'Вода' } };

function stubFoundry({ resources = { fire: 0, water: 3 }, element = 'fire', spellDisadvantage = true } = {}) {
    const settings = {
        [SETTINGS.PRESETS]: { normal: { id: 'normal', cap: 30 } },
        [SETTINGS.DEFAULT_PRESET]: 'normal',
        [SETTINGS.ENABLED_ELEMENTS]: ['fire', 'water'],
        [SETTINGS.ELEMENTS]: {},
        [SETTINGS.NOTICES]: {},
        [SETTINGS.SPELL_DISADVANTAGE]: spellDisadvantage
    };
    const hooks = [];
    const timers = [];
    const body = sharedBody;
    noticeLayer()?.children.splice(0);
    const flags = { [FLAGS.SCENE_STATE]: { resources, background: { cap: 30, preset: 'normal', value: 0 } } };
    const originals = { setTimeout: globalThis.setTimeout };
    globalThis.setTimeout = (fn, ms) => {
        timers.push({ fn, ms });
        return timers.length;
    };
    globalThis.foundry = { utils: { deepClone: value => structuredClone(value), debounce: fn => fn } };
    globalThis.CONFIG = { DH: { id: 'daggerheart', DOMAIN: { allDomains: () => domains } } };
    globalThis.document = { createElement: () => new FakeElement(), body };
    globalThis.canvas = { scene: { id: 's1', getFlag: (module, key) => flags[key] } };
    globalThis.game = {
        i18n: {
            lang: 'ru',
            has: () => false,
            localize: key => key,
            format: (key, data = {}) => `${key}|${Object.entries(data).map(([k, v]) => `${k}=${v}`).join(',')}`
        },
        settings: { get: (module, key) => settings[key] }
    };
    globalThis.Hooks = { on: (name, fn) => hooks.push({ name, fn }) };
    const actor = {
        name: 'Аэлита',
        getFlag: (module, key) => (module === MODULE_ID && key === FLAGS.ACTOR_STATE ? { element } : undefined)
    };
    const restore = () => {
        globalThis.setTimeout = originals.setTimeout;
        for (const key of ['foundry', 'CONFIG', 'document', 'canvas', 'game', 'Hooks']) delete globalThis[key];
    };
    return { actor, hooks, timers, body, restore };
}

const spellConfig = (actor, advantage = 0, type = 'spellcast') => ({ actor, roll: { type, advantage } });

test('хук: на нулевом Ресурсе ставит помеху на бросок заклинания и показывает уведомление игроку', async () => {
    const env = stubFoundry();
    try {
        const { onPreUseAction } = await import('../scripts/data/disadvantage.mjs');
        const config = spellConfig(env.actor);
        const plan = onPreUseAction({}, config);
        assert.equal(plan.applies, true);
        assert.equal(config.roll.advantage, -1);

        const notices = shownNotices();
        assert.equal(notices.length, 1);
        assert.match(notices[0].className, /dhres-notice-spellDisadvantage/);
        assert.equal(notices[0].textContent, 'DHRES.Disadvantage.notice|name=Аэлита,element=Огонь');
        assert.deepEqual(env.timers.map(timer => timer.ms).slice(0, 1), [6000], 'плашка держится столько же, сколько остальные уведомления');
    } finally {
        env.restore();
    }
});

test('хук: преимущество и помеха гасят друг друга, текст уведомления об этом другой', async () => {
    const env = stubFoundry();
    try {
        const { onPreUseAction } = await import('../scripts/data/disadvantage.mjs');
        const config = spellConfig(env.actor, 1);
        onPreUseAction({}, config);
        assert.equal(config.roll.advantage, 0);
        assert.match(shownNotices()[0].textContent, /^DHRES\.Disadvantage\.noticeCancels\|/);
    } finally {
        env.restore();
    }
});

test('хук: не трогает бросок, если это не заклинание, Ресурс есть, настройка выключена или Элемента нет', async () => {
    const cases = [
        { env: {}, config: actor => spellConfig(actor, 0, 'attack') },
        { env: { resources: { fire: 2, water: 3 } }, config: actor => spellConfig(actor) },
        { env: { spellDisadvantage: false }, config: actor => spellConfig(actor) },
        { env: { element: null }, config: actor => spellConfig(actor) }
    ];
    for (const { env: options, config: makeConfig } of cases) {
        const env = stubFoundry(options);
        try {
            const { onPreUseAction } = await import('../scripts/data/disadvantage.mjs');
            const config = makeConfig(env.actor);
            const before = config.roll.advantage;
            assert.equal(onPreUseAction({}, config), null);
            assert.equal(config.roll.advantage, before, JSON.stringify(options));
            assert.equal(shownNotices().length, 0, 'уведомления нет');
        } finally {
            env.restore();
        }
    }
});

test('хук: действие без броска и без персонажа пропускается, а сбой не мешает использовать карту', async () => {
    const env = stubFoundry();
    try {
        const { onPreUseAction } = await import('../scripts/data/disadvantage.mjs');
        assert.equal(onPreUseAction({}, { actor: env.actor, roll: null }), null);
        assert.equal(onPreUseAction({}, { roll: { type: 'spellcast' } }), null);
        assert.equal(onPreUseAction({ actor: env.actor }, { roll: { type: 'spellcast', advantage: 0 } })?.applies, true, 'персонаж берётся из действия, если его нет в config');

        const broken = { name: 'Сломан', getFlag: () => { throw new Error('нет флага'); } };
        const silence = console.error;
        console.error = () => {};
        try {
            assert.equal(onPreUseAction({}, spellConfig(broken)), null);
        } finally {
            console.error = silence;
        }
    } finally {
        env.restore();
    }
});

test('хук: подключается к daggerheart.preUseAction один раз и никогда не отменяет действие', async () => {
    const env = stubFoundry();
    try {
        const { registerSpellDisadvantage, onPreUseAction, hookName } = await import('../scripts/data/disadvantage.mjs');
        assert.equal(hookName(), 'daggerheart.preUseAction');
        assert.equal(registerSpellDisadvantage(), 'daggerheart.preUseAction');
        registerSpellDisadvantage();
        assert.equal(env.hooks.length, 1, 'повторный вызов ничего не дублирует');
        assert.equal(env.hooks[0].fn, onPreUseAction);
        // false из обработчика отменил бы использование карты
        assert.notEqual(onPreUseAction({}, spellConfig(env.actor)), false);
    } finally {
        env.restore();
    }
});

/* ---------- подключение и тексты ---------- */

test('подключение: хук регистрируется в main.mjs только для системы Daggerheart, настройка мировая и включена по умолчанию', () => {
    const main = read('scripts/main.mjs');
    assert.match(main, /safely\('[^']+', registerSpellDisadvantage\)/);
    assert.match(main, /game\.system\.id === 'daggerheart'\) safely\('[^']+', registerSpellDisadvantage/);
    assert.match(read('scripts/settings.mjs'), /register\(SETTINGS\.SPELL_DISADVANTAGE, \{[^}]*config: true[^}]*type: Boolean[^}]*default: true/s);
    const hook = read('scripts/data/disadvantage.mjs');
    assert.ok(hook.includes('config.roll.advantage = plan.advantage'));
    assert.ok(hook.includes('SETTINGS.SPELL_DISADVANTAGE'));
});

test('тексты: уведомление, его вариант «гасит преимущество» и настройка есть на обоих языках, в тексте есть подстановка Элемента', () => {
    for (const lang of ['ru', 'en']) {
        const dict = readJson(`lang/${lang}.json`).DHRES;
        for (const key of ['notice', 'noticeCancels']) {
            assert.ok(dict.Disadvantage[key].includes('{element}'), `${lang}: Disadvantage.${key}`);
        }
        assert.ok(dict.Settings.spellDisadvantage.name && dict.Settings.spellDisadvantage.hint, lang);
    }
    assert.match(read('styles/panel.css'), /\.dhres-notice-spellDisadvantage \{[^}]*--dhres-notice-accent/s);
});
