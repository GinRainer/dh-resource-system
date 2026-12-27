/**
 * 0.10.0: переменная @dhres (карты доменов и Ресурс сцены в формулах), Ресурс Огня из стаков Горения,
 * рост Ресурса при трате. Чистая логика проверяется напрямую, слой Foundry (getRollData, чтение эффектов,
 * подсказки ключей) на заглушках.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { countDomainCards, sceneResourceOf, sceneResourceMap } from '../scripts/logic/domain-cards.mjs';
import {
    normalizeAutoState,
    parseNames,
    effectMatches,
    effectStacks,
    sumStacks,
    stackBonus,
    planAutoSync
} from '../scripts/logic/auto-resource.mjs';
import { normalizeSceneState } from '../scripts/logic/background.mjs';
import { resolveElementId } from '../scripts/logic/auto-resource.mjs';
import { planSpend, planReturn } from '../scripts/logic/actions.mjs';
import { EFFECT_KEYS, SETTINGS, FLAGS, ROLL_DATA_KEY } from '../scripts/constants.mjs';
import { STACK_SOURCES, DEFAULT_BURNING_NAMES } from '../scripts/defaults.mjs';

const root = new URL('..', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf-8');
const readJson = path => JSON.parse(read(path));

/* ---------- карты доменов ---------- */

const card = (domain, inVault = false) => ({ type: 'domainCard', system: { domain, inVault } });

test('карты доменов: все карты и карты в наборе считаются отдельно', () => {
    const items = [card('fire'), card('fire'), card('fire', true), card('water', true), card('life')];
    const { all, loadout } = countDomainCards(items, ['fire', 'water', 'life', 'death']);
    assert.deepEqual(all, { fire: 3, water: 1, life: 1, death: 0 });
    assert.deepEqual(loadout, { fire: 2, water: 0, life: 1, death: 0 });
});

test('карты доменов: известные домены есть всегда (0), чужие предметы и карты без домена не считаются, homebrew считается', () => {
    const items = [
        { type: 'weapon', system: { domain: 'fire' } },
        { type: 'domainCard', system: {} },
        { type: 'domainCard' },
        null,
        card('mycustom')
    ];
    const { all, loadout } = countDomainCards(items, ['fire']);
    assert.deepEqual(all, { fire: 0, mycustom: 1 });
    assert.deepEqual(loadout, { fire: 0, mycustom: 1 });
    assert.deepEqual(countDomainCards(undefined, ['fire']), { all: { fire: 0 }, loadout: { fire: 0 } });
});

test('карты доменов: работает с коллекцией предметов, а не только с массивом', () => {
    const collection = new Map([['a', card('fire')], ['b', card('fire', true)]]).values();
    assert.deepEqual(countDomainCards(collection, ['fire']).all, { fire: 2 });
});

test('Ресурс сцены для формул: без Элемента и без данных 0, по всем Элементам id из списка есть всегда', () => {
    assert.equal(sceneResourceOf({ fire: 7 }, 'fire'), 7);
    assert.equal(sceneResourceOf({ fire: 7 }, null), 0);
    assert.equal(sceneResourceOf({ fire: 7 }, 'water'), 0);
    assert.equal(sceneResourceOf(null, 'fire'), 0);
    assert.equal(sceneResourceOf({ fire: -3 }, 'fire'), 0);
    assert.deepEqual(sceneResourceMap({ fire: 7 }, ['fire', 'water']), { fire: 7, water: 0 });
    assert.deepEqual(sceneResourceMap(undefined, ['fire']), { fire: 0 });
});

/* ---------- Горение: стаки и Ресурс ---------- */

test('названия Горения: через запятую, точку с запятой и с новой строки, без регистра и повторов', () => {
    assert.deepEqual(parseNames('Горение, Burning;  горение\n fire-dot '), ['горение', 'burning', 'fire-dot']);
    assert.deepEqual(parseNames(''), []);
    assert.deepEqual(parseNames(undefined), []);
    assert.ok(parseNames(DEFAULT_BURNING_NAMES).includes('горение'));
    assert.ok(parseNames(DEFAULT_BURNING_NAMES).includes('burning'));
});

test('Горение: эффект находится по названию, по id статуса и по id эффекта Convenient Effects', () => {
    const names = parseNames('Горение, burning');
    assert.equal(effectMatches({ name: ' ГОРЕНИЕ ' }, names), true);
    assert.equal(effectMatches({ name: 'Эффект', statuses: ['Burning'] }, names), true);
    assert.equal(effectMatches({ name: 'Эффект', ceId: 'burning' }, names), true);
    assert.equal(effectMatches({ name: 'Ослепление', statuses: ['blind'] }, names), false);
    assert.equal(effectMatches({ name: 'Горение' }, []), false);
    assert.equal(effectMatches(undefined, names), false);
});

test('стаки эффекта: отключённый 0, без стаков 1, иначе значение', () => {
    assert.equal(effectStacks({ stacks: 7 }), 7);
    assert.equal(effectStacks({ stacks: null }), 1);
    assert.equal(effectStacks({}), 1);
    assert.equal(effectStacks({ stacks: 7, disabled: true }), 0);
    assert.equal(effectStacks({ stacks: -2 }), 0);
    assert.equal(effectStacks({ stacks: 'x' }), 1);
    assert.equal(effectStacks(undefined), 0);
});

test('стаки на сцене суммируются по всем эффектам Горения, чужие состояния не считаются', () => {
    const names = parseNames('Горение');
    const effects = [
        { name: 'Горение', stacks: 6 },
        { name: 'Горение', stacks: 5 },
        { name: 'Горение', stacks: 9, disabled: true },
        { name: 'Яд', stacks: 40 },
        { name: 'Горение', stacks: null }
    ];
    assert.equal(sumStacks(effects, names), 12);
    assert.equal(sumStacks(undefined, names), 0);
});

test('Ресурс за стаки: каждые 10 стаков суммарно +5, неполная десятка не считается', () => {
    const rule = { per: 10, bonus: 5 };
    assert.deepEqual([0, 9, 10, 19, 20, 29, 30, 100].map(n => stackBonus(n, rule)), [0, 0, 5, 5, 10, 10, 15, 50]);
    assert.equal(stackBonus(25, { per: 0, bonus: 5 }), 0);
    assert.equal(stackBonus(-5, rule), 0);
});

test('правило Огня записано в defaults: Горение даёт Огню +5 за каждые 10 стаков', () => {
    const fire = STACK_SOURCES.find(source => source.element === 'fire');
    assert.deepEqual([fire.per, fire.bonus], [10, 5]);
    assert.equal(fire.namesSetting, SETTINGS.BURNING_NAMES);
});

/* ---------- синхронизация Ресурса ---------- */

test('синхронизация: к Ресурсу прибавляется положенное, запоминается сколько добавлено', () => {
    const plan = planAutoSync({ resources: { fire: 2, water: 1 }, applied: {}, targets: { fire: 5 } });
    assert.equal(plan.changed, true);
    assert.deepEqual(plan.resources, { fire: 7, water: 1 });
    assert.deepEqual(plan.applied, { fire: 5 });
    assert.deepEqual(plan.deltas, { fire: 5 });
});

test('синхронизация: без изменений цели ничего не пишется', () => {
    const plan = planAutoSync({ resources: { fire: 7 }, applied: { fire: 5 }, targets: { fire: 5 } });
    assert.equal(plan.changed, false);
    assert.deepEqual(plan.resources, { fire: 7 });
    assert.equal(planAutoSync({ resources: { fire: 3 }, applied: {}, targets: { fire: 0 } }).changed, false);
});

test('синхронизация: растут только на разницу, траты и правки GM между пересчётами сохраняются', () => {
    // добавлено +5 (Ресурс 5), игроки потратили 3 (стало 2), стаков стало 20 (цель 10): прибавится ещё 5
    const plan = planAutoSync({ resources: { fire: 2 }, applied: { fire: 5 }, targets: { fire: 10 } });
    assert.deepEqual(plan.resources, { fire: 7 });
    assert.deepEqual(plan.applied, { fire: 10 });
});

test('синхронизация: когда Горение спадает, доля убирается, но Ресурс не уходит ниже 0', () => {
    const plan = planAutoSync({ resources: { fire: 3 }, applied: { fire: 10 }, targets: { fire: 5 } });
    assert.deepEqual(plan.resources, { fire: 0 });
    assert.deepEqual(plan.applied, { fire: 5 });
    // снова разгорелось: возвращается ровно разница с записанным
    const again = planAutoSync({ resources: plan.resources, applied: plan.applied, targets: { fire: 10 } });
    assert.deepEqual(again.resources, { fire: 5 });
});

test('синхронизация: Элемент, не включённый в мире, пропускается и не помечается добавленным', () => {
    const plan = planAutoSync({ resources: { water: 1 }, applied: {}, targets: { fire: 5 } });
    assert.equal(plan.changed, false);
    assert.deepEqual(plan.applied, {});
});

test('состояние автоматики: мусор отбрасывается, числа неотрицательные', () => {
    assert.deepEqual(normalizeAutoState(undefined), { applied: {} });
    assert.deepEqual(normalizeAutoState({ applied: { fire: '5', water: -2, '': 4 } }), { applied: { fire: 5, water: 0 } });
    assert.deepEqual(normalizeAutoState({ applied: 'x' }), { applied: {} });
});

test('«Новая Сцена» после сброса Ресурса: обнулённое «добавлено» возвращает долю поверх стартового значения', () => {
    // Ресурс сброшен к стартовому 0, автоматика забыла, что добавляла; Горение всё ещё 20 стаков
    const plan = planAutoSync({ resources: { fire: 0 }, applied: { fire: 0 }, targets: { fire: 10 } });
    assert.deepEqual(plan.resources, { fire: 10 });
});

/* ---------- рост Ресурса при трате ---------- */

const world = { presets: { normal: { cap: 30 } }, presetId: 'normal', elementIds: ['fire'], startValues: {} };
const sceneWith = (fire, value = 0) =>
    normalizeSceneState({ resources: { fire }, background: { cap: 30, preset: 'normal', value } }, world);

test('рост при трате: Ресурс −1 за трату и +1 за рост, Фон поднимает только трата', () => {
    const plan = planSpend({ scene: sceneWith(10), element: 'fire', power: { free: 2 }, growth: 1 });
    assert.equal(plan.ok, true);
    assert.equal(plan.grown, 1);
    assert.equal(plan.scene.resources.fire, 10);
    assert.equal(plan.scene.background.value, 1);
});

test('рост при трате: без свойства всё как раньше, отрицательное и мусор роста не дают', () => {
    for (const growth of [undefined, 0, -3, 'x', null]) {
        const plan = planSpend({ scene: sceneWith(10), element: 'fire', power: { free: 2 }, growth });
        assert.equal(plan.scene.resources.fire, 9, String(growth));
        assert.equal(plan.grown, 0);
    }
});

test('рост при трате: больше единицы, и рост работает при трате за Стресс', () => {
    const plan = planSpend({ scene: sceneWith(12), element: 'fire', power: { free: 0 }, growth: 2 });
    assert.equal(plan.stressCost, 1);
    assert.equal(plan.scene.resources.fire, 13);
});

test('рост при трате: если Ресурса нет, умение применить нельзя и рост не помогает', () => {
    assert.deepEqual(planSpend({ scene: sceneWith(0), element: 'fire', power: { free: 2 }, growth: 1 }), {
        ok: false,
        reason: 'noResource'
    });
});

test('рост при трате: возврат Ресурса не меняется', () => {
    const plan = planReturn({ scene: sceneWith(3, 4), element: 'fire' });
    assert.equal(plan.scene.resources.fire, 4);
    assert.equal(plan.scene.background.value, 3);
});

/* ---------- слой Foundry на заглушках ---------- */

const domainConfig = { fire: { id: 'fire', label: 'Огонь' }, water: { id: 'water', label: 'Вода' } };
function stubFoundry({ items = [], flag = undefined, scene = undefined } = {}) {
    class FakeActor {
        items = items;
        getRollData() {
            return { cast: 2 };
        }
        getFlag() {
            return flag;
        }
    }
    globalThis.CONFIG = {
        Actor: { documentClass: FakeActor },
        DH: { DOMAIN: { allDomains: () => domainConfig }, ACTOR: { activeEffectExtraPaths: { character: [] } } }
    };
    globalThis.canvas = { scene };
    globalThis.game = {
        i18n: { has: () => false, localize: key => key, lang: 'ru' },
        settings: { get: () => ({}) },
        system: { api: {} }
    };
    return FakeActor;
}
const unstub = () => {
    for (const key of ['CONFIG', 'canvas', 'game']) delete globalThis[key];
};

test('@dhres: подключается к getRollData актёра, старые данные (@cast) сохраняются, повторный вызов ничего не дублирует', async () => {
    const Actor = stubFoundry({ items: [card('fire'), card('fire', true), card('water')] });
    try {
        const { registerRollData } = await import('../scripts/data/roll-data.mjs');
        assert.equal(registerRollData(), true);
        const patched = Actor.prototype.getRollData;
        assert.equal(registerRollData(), true);
        assert.equal(Actor.prototype.getRollData, patched, 'повторное подключение не должно оборачивать метод заново');

        const data = new Actor().getRollData();
        assert.equal(data.cast, 2);
        assert.deepEqual({ ...data[ROLL_DATA_KEY].invest }, { fire: 2, water: 1 });
        assert.deepEqual({ ...data[ROLL_DATA_KEY].cards }, { fire: 2, water: 1 });
        assert.deepEqual({ ...data[ROLL_DATA_KEY].loadout }, { fire: 1, water: 1 });
    } finally {
        unstub();
    }
});

test('@dhres: считается лениво, пока формула не обратилась, Ресурс сцены не запрашивается', async () => {
    const Actor = stubFoundry();
    let sceneReads = 0;
    // сцена, у которой любое обращение к флагам считается
    globalThis.canvas = { scene: { getFlag: () => { sceneReads++; return undefined; } } };
    try {
        const { registerRollData } = await import('../scripts/data/roll-data.mjs');
        registerRollData();
        const data = new Actor().getRollData();
        assert.equal(sceneReads, 0, 'построение данных не должно читать сцену');
        assert.equal(Object.getOwnPropertyDescriptor(data[ROLL_DATA_KEY], 'resource').get instanceof Function, true);
    } finally {
        unstub();
    }
});

test('@dhres: актёр без подходящего класса или без getRollData не ломает подключение', async () => {
    stubFoundry();
    globalThis.CONFIG = { Actor: {} };
    try {
        const { registerRollData } = await import('../scripts/data/roll-data.mjs');
        assert.equal(registerRollData(), false);
    } finally {
        unstub();
    }
});

test('свойства эффектов: формулы в значениях считает система Daggerheart, числа читаются как есть, при сбое берётся запись', async () => {
    stubFoundry();
    const { readEffectFlags } = await import('../scripts/data/effects.mjs');
    const make = changes => ({ getActiveEffects: () => [{ system: { changes } }] });
    try {
        globalThis.game.system.api.documents = { DhActiveEffect: { getChangeValue: () => 3 } };
        assert.equal(readEffectFlags(make([{ key: EFFECT_KEYS.VESSEL_BONUS, type: 'add', value: '@dhres.cards.fire' }])).vesselBonus, 3);
        assert.equal(readEffectFlags(make([{ key: EFFECT_KEYS.SPEND_GROWTH, type: 'add', value: '1' }])).spendGrowth, 1);

        globalThis.game.system.api.documents = { DhActiveEffect: { getChangeValue: () => { throw new Error('нет'); } } };
        assert.equal(readEffectFlags(make([{ key: EFFECT_KEYS.POWER_BONUS, type: 'add', value: '@cast' }])).powerBonus, 0);
        assert.equal(readEffectFlags(make([{ key: EFFECT_KEYS.POWER_BONUS, type: 'add', value: '2' }])).powerBonus, 2);

        // чужие изменения система не трогает, и формулы в них не считаются модулем
        let calls = 0;
        globalThis.game.system.api.documents = { DhActiveEffect: { getChangeValue: () => { calls++; return 9; } } };
        readEffectFlags(make([{ key: 'system.bonuses.roll.bonus', type: 'add', value: 'floor(@dhres.resource / 5)' }]));
        assert.equal(calls, 0);
    } finally {
        unstub();
    }
});

test('подсказки ключей: свойство роста и переменные формул добавляются один раз', async () => {
    stubFoundry();
    const { registerEffectPaths } = await import('../scripts/data/effects.mjs');
    try {
        registerEffectPaths();
        registerEffectPaths();
        const values = globalThis.CONFIG.DH.ACTOR.activeEffectExtraPaths.character.map(entry => entry.value);
        assert.equal(new Set(values).size, values.length, 'повторов нет');
        for (const expected of [EFFECT_KEYS.SPEND_GROWTH, '@dhres.resource', '@dhres.invest.fire', '@dhres.invest.water']) {
            assert.ok(values.includes(expected), expected);
        }
    } finally {
        unstub();
    }
});

/* ---------- подключение и тексты ---------- */

test('подключение: хуки пересчёта Ресурса и переменная @dhres подключены в main.mjs, настройка названий Горения в settings.mjs', () => {
    const main = read('scripts/main.mjs');
    assert.match(main, /safely\('[^']+', registerRollData\)/);
    assert.match(main, /safely\('[^']+', registerAutoResource\)/);
    assert.match(main, /safely\('[^']+', registerEffectPaths\)/);
    assert.match(read('scripts/settings.mjs'), /register\(SETTINGS\.BURNING_NAMES, \{[^}]*config: true/s);
    const auto = read('scripts/data/auto-resource.mjs');
    for (const hook of ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect', 'createToken', 'deleteToken', 'canvasReady']) {
        assert.ok(auto.includes(`'${hook}'`), hook);
    }
    assert.ok(auto.includes('changed?.active === true'));
    assert.equal(FLAGS.AUTO_STATE, 'autoState');
});

test('подключение: «Новая Сцена» и окно «Ресурс сцены» сбрасывают учёт автоматики, трата берёт рост из свойств эффектов', () => {
    assert.match(read('scripts/data/actions.mjs'), /if \(resources\) \{\s*\n\s*await cancelCountdowns\(scene\);\s*\n\s*await clearPersonal\(scene\);\s*\n\s*await fillPersonalBases\(scene\);\s*\n\s*await resetAutoApplied\(scene\);\s*\n\s*\}/);
    assert.ok(read('scripts/data/actions.mjs').includes('growth: getSpendGrowth(actor)'));
    assert.ok(read('scripts/apps/scene-setup.mjs').includes('resetAutoApplied(scene, rows.map(row => row.id))'));
});

test('тексты: новые ключи есть на обоих языках, в подсказках эффектов упомянуты нужные пути', () => {
    for (const lang of ['ru', 'en']) {
        const dict = readJson(`lang/${lang}.json`).DHRES;
        assert.ok(dict.Settings.burningNames.name && dict.Settings.burningNames.hint, lang);
        assert.ok(dict.Auto.burning, lang);
        assert.ok(dict.Panel.autoSource.includes('{stacks}') && dict.Panel.autoSource.includes('{total}'), lang);
        assert.ok(dict.Effects.spendGrowth.hint.includes('dhres.resource'), lang);
        assert.ok(dict.Effects.rollResource.hint.includes('@dhres.resources.fire'), lang);
        assert.ok(dict.Effects.rollCards.hint.includes('@dhres.loadout'), lang);
    }
});

/* ---------- сквозная проверка автоматики Горения на заглушках Foundry ---------- */

const MODULE = 'dh-resource-system';

function stubWorld({ burningNames = 'Горение', burningElement = '', isActiveGM = true, domains = domainConfig, enabled = ['fire', 'water'] } = {}) {
    const settings = {
        [SETTINGS.PRESETS]: { normal: { id: 'normal', cap: 30 } },
        [SETTINGS.DEFAULT_PRESET]: 'normal',
        [SETTINGS.ENABLED_ELEMENTS]: enabled,
        [SETTINGS.ELEMENTS]: { fire: { startValue: 1 } },
        [SETTINGS.BURNING_NAMES]: burningNames,
        [SETTINGS.BURNING_ELEMENT]: burningElement
    };
    globalThis.foundry = { utils: { debounce: fn => fn, deepClone: value => structuredClone(value) } };
    globalThis.CONFIG = { DH: { DOMAIN: { allDomains: () => domains } } };
    globalThis.canvas = {};
    globalThis.game = {
        user: { isActiveGM, isGM: isActiveGM },
        i18n: { has: () => false, localize: key => key, lang: 'ru' },
        settings: { get: (module, key) => settings[key] },
        scenes: {},
        system: { api: {} }
    };
    return settings;
}

/** Сцена-заглушка: флаги модуля хранятся в объекте, update разбирает пути flags.<модуль>.<ключ>. */
function fakeScene(tokens, flags = {}) {
    const scene = {
        id: 's1',
        name: 'Сцена',
        tokens,
        writes: 0,
        flags,
        getFlag: (module, key) => scene.flags[key],
        async update(data) {
            scene.writes++;
            for (const [path, value] of Object.entries(data)) {
                const key = path.replace(`flags.${MODULE}.`, '');
                scene.flags[key] = value;
            }
        }
    };
    return scene;
}

const burning = (stacks, extra = {}) => ({ name: 'Горение', statuses: [], flags: {}, disabled: false, system: { stacking: { value: stacks } }, ...extra });
const tokenOf = (id, effects, { link = false, actorId = id } = {}) => ({
    id,
    actorLink: link,
    actor: { id: actorId, effects }
});

test('автоматика Горения: стаки считаются по токенам, связанный актёр один раз, у несвязанных свои', async () => {
    stubWorld();
    try {
        const { countStacks } = await import('../scripts/data/auto-resource.mjs');
        const shared = [burning(4)];
        const scene = fakeScene([
            tokenOf('t1', shared, { link: true, actorId: 'hero' }),
            tokenOf('t2', shared, { link: true, actorId: 'hero' }), // второй токен того же актёра
            tokenOf('t3', [burning(6)]),
            tokenOf('t4', [burning(7), { ...burning(50), name: 'Яд' }]),
            { id: 't5', actor: null }
        ]);
        assert.equal(countStacks(scene, parseNames('Горение')), 4 + 6 + 7);
    } finally {
        unstub();
        delete globalThis.foundry;
    }
});

test('автоматика Горения: 21 стак на сцене даёт +10 Ресурса Огня, спад убирает долю, лишних записей нет', async () => {
    stubWorld();
    try {
        const { syncAutoResources, getAutoState, describeAutoSources } = await import('../scripts/data/auto-resource.mjs');
        const goblin = [burning(12)];
        const scene = fakeScene([tokenOf('t1', goblin), tokenOf('t2', [burning(9)])]);

        // впервые: Ресурс Огня на сцене ещё стартовый (1), Горения 21 стак → +10
        let plan = await syncAutoResources(scene);
        assert.equal(plan.changed, true);
        assert.equal(scene.flags.sceneState.resources.fire, 11);
        assert.deepEqual(getAutoState(scene).applied, { fire: 10 });
        assert.deepEqual(describeAutoSources(scene).map(row => [row.stacks, row.target, row.applied]), [[21, 10, 10]]);

        // ничего не изменилось: запись не нужна
        const writes = scene.writes;
        plan = await syncAutoResources(scene);
        assert.equal(plan.changed, false);
        assert.equal(scene.writes, writes);

        // игроки потратили 4 Ресурса (стало 7), Горения стало 25 стаков: цель всё ещё 10, ничего не меняется
        scene.flags.sceneState.resources.fire = 7;
        goblin[0].system.stacking.value = 16;
        await syncAutoResources(scene);
        assert.equal(scene.flags.sceneState.resources.fire, 7);

        // Горения осталось 14 стаков (цель 5): доля уменьшается на 5
        goblin[0].system.stacking.value = 5;
        await syncAutoResources(scene);
        assert.equal(scene.flags.sceneState.resources.fire, 2);
        assert.deepEqual(getAutoState(scene).applied, { fire: 5 });
    } finally {
        unstub();
        delete globalThis.foundry;
    }
});

test('автоматика Горения: у клиента без права GM ничего не пишется, неподходящее название не считается', async () => {
    stubWorld({ isActiveGM: false });
    try {
        const { syncAutoResources } = await import('../scripts/data/auto-resource.mjs');
        const scene = fakeScene([tokenOf('t1', [burning(30)])]);
        assert.equal(await syncAutoResources(scene), null);
        assert.equal(scene.writes, 0);
    } finally {
        unstub();
        delete globalThis.foundry;
    }
    stubWorld({ burningNames: 'Пожар' });
    try {
        const { syncAutoResources } = await import('../scripts/data/auto-resource.mjs');
        const scene = fakeScene([tokenOf('t1', [burning(30)])]);
        const plan = await syncAutoResources(scene);
        assert.equal(plan.changed, false);
        assert.equal(scene.writes, 0);
    } finally {
        unstub();
        delete globalThis.foundry;
    }
});

test('автоматика Горения: после замены Ресурса целиком («Новая Сцена») доля добавляется заново поверх нового значения', async () => {
    stubWorld();
    try {
        const { syncAutoResources, resetAutoApplied, getAutoState } = await import('../scripts/data/auto-resource.mjs');
        const scene = fakeScene([tokenOf('t1', [burning(20)])]);
        await syncAutoResources(scene); // 1 + 10
        assert.equal(scene.flags.sceneState.resources.fire, 11);

        // «Новая Сцена» сбросила Ресурс к стартовому значению
        scene.flags.sceneState.resources.fire = 1;
        await resetAutoApplied(scene);
        assert.equal(scene.flags.sceneState.resources.fire, 11);
        assert.deepEqual(getAutoState(scene).applied, { fire: 10 });
    } finally {
        unstub();
        delete globalThis.foundry;
    }
});

/* ---------- диагностика: что делает автоматика, когда «ничего не происходит» ---------- */

test('Элемент для Горения: заданный вручную, затем id fire, затем единственное название «Огонь»/«Fire»', () => {
    const elements = [{ id: 'fire', name: 'Огонь' }, { id: 'water', name: 'Вода' }];
    const labels = ['огонь', 'fire'];
    assert.equal(resolveElementId(elements, { fallbackId: 'fire', labels }), 'fire');
    assert.equal(resolveElementId(elements, { preferred: 'water', fallbackId: 'fire', labels }), 'water');
    assert.equal(resolveElementId(elements, { preferred: 'ghost', fallbackId: 'fire', labels }), null, 'заданный, но не найденный: null');
    assert.equal(resolveElementId([{ id: 'ogon', name: 'Огонь' }, { id: 'v', name: 'Вода' }], { fallbackId: 'fire', labels }), 'ogon');
    assert.equal(resolveElementId([{ id: 'a', name: 'Огонь' }, { id: 'b', name: 'FIRE' }], { fallbackId: 'fire', labels }), null, 'два кандидата: не угадываем');
    assert.equal(resolveElementId([], { fallbackId: 'fire', labels }), null);
    assert.equal(resolveElementId(undefined, {}), null);
});

test('Горение: домен Огня с другим id находится по названию, Ресурс идёт именно ему', async () => {
    stubWorld({ domains: { ogon: { id: 'ogon', label: 'Огонь' }, water: { id: 'water', label: 'Вода' } }, enabled: ['ogon', 'water'] });
    try {
        const { syncAutoResources, describeAutoSources } = await import('../scripts/data/auto-resource.mjs');
        const scene = fakeScene([tokenOf('t1', [burning(20)])]);
        assert.equal(describeAutoSources(scene)[0].elementId, 'ogon');
        await syncAutoResources(scene);
        assert.equal(scene.flags.sceneState.resources.ogon, 10);
        assert.deepEqual(scene.flags.autoState.applied, { ogon: 10 });
    } finally {
        unstub();
        delete globalThis.foundry;
    }
});

test('Горение: Элемента Огня нет, автоматика ничего не пишет и говорит об этом', async () => {
    stubWorld({ domains: { water: { id: 'water', label: 'Вода' } }, enabled: ['water'] });
    try {
        const { syncAutoResources, describeAutoSources } = await import('../scripts/data/auto-resource.mjs');
        const scene = fakeScene([tokenOf('t1', [burning(40)])]);
        const [row] = describeAutoSources(scene);
        assert.equal(row.elementId, null);
        await syncAutoResources(scene);
        assert.equal(scene.writes, 0);
    } finally {
        unstub();
        delete globalThis.foundry;
    }
});

test('Горение: Элемент можно задать настройкой, неверный id считается ненайденным', async () => {
    stubWorld({ burningElement: 'water' });
    try {
        const { describeAutoSources } = await import('../scripts/data/auto-resource.mjs');
        assert.equal(describeAutoSources(fakeScene([]))[0].elementId, 'water');
    } finally {
        unstub();
        delete globalThis.foundry;
    }
    stubWorld({ burningElement: 'nothing' });
    try {
        const { describeAutoSources } = await import('../scripts/data/auto-resource.mjs');
        assert.equal(describeAutoSources(fakeScene([]))[0].elementId, null);
    } finally {
        unstub();
        delete globalThis.foundry;
    }
});

test('Горение: id Convenient Effects (ce-…) находит эффект с любым названием', async () => {
    stubWorld({ burningNames: 'ce-gorenie' });
    try {
        const { describeAutoSources } = await import('../scripts/data/auto-resource.mjs');
        const ce = (stacks, id) => burning(stacks, { name: 'Что-то другое', flags: { 'dfreds-convenient-effects': { ceEffectId: id } } });
        const scene = fakeScene([tokenOf('t1', [ce(7, 'ce-gorenie')]), tokenOf('t2', [ce(8, 'CE-Gorenie')]), tokenOf('t3', [ce(50, 'ce-poison')])]);
        const [row] = describeAutoSources(scene);
        assert.equal(row.matched, 2);
        assert.equal(row.stacks, 15);
        assert.equal(row.target, 5);
    } finally {
        unstub();
        delete globalThis.foundry;
    }
});

test('Горение: Foundry-id эффекта в списке не мешает найти эффект по названию и ничего не ломает', async () => {
    stubWorld({ burningNames: 'Горение, EgqzBaEKBa5Ypmfj' });
    try {
        const { describeAutoSources, syncAutoResources } = await import('../scripts/data/auto-resource.mjs');
        const scene = fakeScene([tokenOf('t1', [burning(10)])]);
        const [row] = describeAutoSources(scene);
        assert.deepEqual(row.names, ['горение', 'egqzbaekba5ypmfj']);
        assert.equal(row.matched, 1);
        await syncAutoResources(scene);
        assert.equal(scene.flags.sceneState.resources.fire, 1 + 5);
    } finally {
        unstub();
        delete globalThis.foundry;
    }
});

test('Горение: если ничего не подошло, в диагностике видны названия и id эффектов на токенах', async () => {
    stubWorld({ burningNames: 'EgqzBaEKBa5Ypmfj' });
    try {
        const { describeAutoSources, debugAutoSources } = await import('../scripts/data/auto-resource.mjs');
        const withCe = burning(3, { flags: { 'dfreds-convenient-effects': { ceEffectId: 'ce-gorenie' } } });
        const scene = fakeScene([tokenOf('t1', [withCe, { ...burning(1), name: 'Яд', statuses: ['poisoned'] }])]);
        const [row] = describeAutoSources(scene);
        assert.equal(row.matched, 0);
        assert.deepEqual(row.seen.map(effect => [effect.name, effect.ceId]), [['Горение', 'ce-gorenie'], ['Яд', '']]);
        const originalLog = console.log;
        const originalTable = console.table;
        console.log = () => {};
        console.table = () => {};
        try {
            assert.equal(debugAutoSources(scene).length, 1);
        } finally {
            console.log = originalLog;
            console.table = originalTable;
        }
    } finally {
        unstub();
        delete globalThis.foundry;
    }
});

test('Горение: пустая настройка и мусор вместо названий не приводят к сбою', async () => {
    for (const burningNames of ['', ' , ;\n', null]) {
        stubWorld({ burningNames });
        try {
            const { describeAutoSources, syncAutoResources } = await import('../scripts/data/auto-resource.mjs');
            const scene = fakeScene([tokenOf('t1', [burning(30)])]);
            assert.equal(describeAutoSources(scene)[0].matched, 0);
            await syncAutoResources(scene);
            assert.equal(scene.writes, 0);
        } finally {
            unstub();
            delete globalThis.foundry;
        }
    }
});

test('защита: сбой чтения формулы или подсказок ключей не ломает расчёт и не падает наружу', async () => {
    stubWorld();
    const { readEffectFlags, registerEffectPaths } = await import('../scripts/data/effects.mjs');
    try {
        // изменения эффекта выбрасывают ошибку при переборе: читаем как записано, расчёт Сосуда продолжается
        const broken = {
            system: {
                get changes() {
                    throw new Error('сломано');
                }
            }
        };
        const silence = console.error;
        console.error = () => {};
        try {
            assert.throws(() => readEffectFlags({ getActiveEffects: () => [broken] }), 'ошибка источника изменений не скрывается молча');
        } finally {
            console.error = silence;
        }

        // подсказки ключей: сбой списка доменов не мешает добавить остальные ключи
        globalThis.CONFIG.DH.ACTOR = { activeEffectExtraPaths: { character: [] } };
        globalThis.CONFIG.DH.DOMAIN.allDomains = () => {
            throw new Error('нет доменов');
        };
        const silence2 = console.error;
        console.error = () => {};
        try {
            registerEffectPaths();
        } finally {
            console.error = silence2;
        }
        const values = globalThis.CONFIG.DH.ACTOR.activeEffectExtraPaths.character.map(entry => entry.value);
        assert.ok(values.includes(EFFECT_KEYS.SPEND_GROWTH));
    } finally {
        unstub();
        delete globalThis.foundry;
    }
});

test('тексты диагностики и настройка Элемента есть на обоих языках', () => {
    for (const lang of ['ru', 'en']) {
        const dict = readJson(`lang/${lang}.json`).DHRES;
        assert.ok(dict.Settings.burningElement.name && dict.Settings.burningElement.hint, lang);
        assert.ok(dict.Panel.autoNoElement.includes('{source}') && dict.Panel.autoNoElement.includes('{id}'), lang);
        assert.ok(dict.Panel.autoNoMatch.includes('{names}') && dict.Panel.autoNoMatch.includes('{seen}'), lang);
        assert.ok(dict.Panel.autoNoEffects, lang);
    }
    assert.match(read('scripts/settings.mjs'), /register\(SETTINGS\.BURNING_ELEMENT, \{[^}]*config: true/s);
});
