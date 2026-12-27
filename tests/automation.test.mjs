/** Переменная @dhres, свойства эффектов и рост Ресурса при трате. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { countDomainCards, sceneResourceOf, sceneResourceMap } from '../scripts/logic/domain-cards.mjs';
import { normalizeSceneState } from '../scripts/logic/background.mjs';
import { planSpend, planReturn } from '../scripts/logic/actions.mjs';
import { EFFECT_KEYS, ROLL_DATA_KEY } from '../scripts/constants.mjs';

const card = (domain, inVault = false) => ({ type: 'domainCard', system: { domain, inVault } });

test('карты доменов: все карты и карты в наборе считаются отдельно', () => {
    const items = [card('fire'), card('fire'), card('fire', true), card('water', true), card('life')];
    const { all, loadout } = countDomainCards(items, ['fire', 'water', 'life', 'death']);
    assert.deepEqual(all, { fire: 3, water: 1, life: 1, death: 0 });
    assert.deepEqual(loadout, { fire: 2, water: 0, life: 1, death: 0 });
});

test('Ресурс сцены для формул', () => {
    assert.equal(sceneResourceOf({ fire: 7 }, 'fire'), 7);
    assert.equal(sceneResourceOf({ fire: 7 }, null), 0);
    assert.equal(sceneResourceOf({ fire: -3 }, 'fire'), 0);
    assert.deepEqual(sceneResourceMap({ fire: 7 }, ['fire', 'water']), { fire: 7, water: 0 });
});

const world = { presets: { normal: { cap: 30 } }, presetId: 'normal', elementIds: ['fire'], startValues: {} };
const sceneWith = (fire, value = 0) =>
    normalizeSceneState({ resources: { fire }, background: { cap: 30, preset: 'normal', value } }, world);

test('рост при трате: трата −1, рост +1, Фон поднимает только трата', () => {
    const plan = planSpend({ scene: sceneWith(10), element: 'fire', power: { free: 2 }, growth: 1 });
    assert.deepEqual([plan.grown, plan.scene.resources.fire, plan.scene.background.value], [1, 10, 1]);
    assert.equal(planSpend({ scene: sceneWith(10), element: 'fire', power: { free: 2 }, growth: -3 }).scene.resources.fire, 9);
    assert.equal(planSpend({ scene: sceneWith(0), element: 'fire', power: { free: 2 }, growth: 1 }).reason, 'noResource');
    assert.equal(planReturn({ scene: sceneWith(3, 4), element: 'fire' }).scene.resources.fire, 4);
});

const domains = { fire: { id: 'fire', label: 'Огонь' }, water: { id: 'water', label: 'Вода' } };
function stubFoundry(items = []) {
    class FakeActor {
        items = items;
        getRollData() { return { cast: 2 }; }
        getFlag() { return undefined; }
    }
    globalThis.CONFIG = {
        Actor: { documentClass: FakeActor },
        DH: { DOMAIN: { allDomains: () => domains }, ACTOR: { activeEffectExtraPaths: { character: [] } } }
    };
    globalThis.canvas = {};
    globalThis.game = { i18n: { has: () => false, localize: key => key, lang: 'ru' }, settings: { get: () => ({}) }, system: { api: {} } };
    return FakeActor;
}

test('@dhres подключается к getRollData один раз и сохраняет старые данные', async () => {
    const Actor = stubFoundry([card('fire'), card('fire', true), card('water')]);
    const { registerRollData } = await import('../scripts/data/roll-data.mjs');
    assert.equal(registerRollData(), true);
    const patched = Actor.prototype.getRollData;
    registerRollData();
    assert.equal(Actor.prototype.getRollData, patched);
    const data = new Actor().getRollData();
    assert.equal(data.cast, 2);
    assert.deepEqual({ ...data[ROLL_DATA_KEY].cards }, { fire: 2, water: 1 });
    assert.deepEqual({ ...data[ROLL_DATA_KEY].loadout }, { fire: 1, water: 1 });
});

test('свойства эффектов: формулы считает система, при сбое читается запись', async () => {
    stubFoundry();
    const { readEffectFlags } = await import('../scripts/data/effects.mjs');
    const make = changes => ({ getActiveEffects: () => [{ system: { changes } }] });
    globalThis.game.system.api.documents = { DhActiveEffect: { getChangeValue: () => 3 } };
    assert.equal(readEffectFlags(make([{ key: EFFECT_KEYS.VESSEL_BONUS, type: 'add', value: '@cast' }])).vesselBonus, 3);
    globalThis.game.system.api.documents = { DhActiveEffect: { getChangeValue: () => { throw new Error('нет'); } } };
    assert.equal(readEffectFlags(make([{ key: EFFECT_KEYS.POWER_BONUS, type: 'add', value: '2' }])).powerBonus, 2);
});

test('подсказки ключей добавляются один раз', async () => {
    stubFoundry();
    const { registerEffectPaths } = await import('../scripts/data/effects.mjs');
    registerEffectPaths();
    registerEffectPaths();
    const values = globalThis.CONFIG.DH.ACTOR.activeEffectExtraPaths.character.map(entry => entry.value);
    assert.equal(new Set(values).size, values.length);
    assert.ok(values.includes(EFFECT_KEYS.SPEND_GROWTH) && values.includes('@dhres.resource'));
});
