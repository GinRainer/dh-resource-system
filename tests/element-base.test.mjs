import test from 'node:test';
import assert from 'node:assert/strict';
import { elementBase, planBoost, tierDie, activeFoundations, FOUNDATION_KEYS } from '../scripts/logic/element-base.mjs';

test('база Элементов', () => {
    assert.equal(elementBase('blood', { hpMax: 6 }), 6);
    assert.equal(elementBase('cosmos', { level: 3, roll: 7 }), 10);
    assert.equal(elementBase('darkness', { experiences: [2, 3] }), 3);
    assert.equal(elementBase('darkness', {}), 0);
    assert.equal(elementBase('air', {}), null);
});

test('добор: цена, прибавка и отказы', () => {
    assert.deepEqual(planBoost('blood', { hp: 2, hpMax: 6 }), { ok: true, gain: 3, cost: 'hp' });
    assert.equal(planBoost('blood', { hp: 6, hpMax: 6 }).reason, 'noHp');
    assert.equal(planBoost('life', { hope: 0 }, { amount: 2 }).reason, 'noHope');
    assert.equal(planBoost('darkness', { hope: 1, fear: 2, level: 2 }).reason, 'lowFear');
    assert.equal(planBoost('darkness', { hope: 1, fear: 3, level: 2 }).gain, 1);
    assert.equal(planBoost('light', { hope: 4, uses: 2, proficiency: 2 }).reason, 'noUses');
    assert.equal(planBoost('flesh', { hp: 0, hpMax: 5, fleshCards: 0 }).reason, 'noGain');
    assert.equal(planBoost('fire').reason, 'noBoost');
});

test('кости по Рангу', () => {
    assert.deepEqual([1, 2, 3, 4, 9].map(t => tierDie('1d4, 1d6, 1d8, 1d12', t)), ['1d4', '1d6', '1d8', '1d12', '1d12']);
});

test('Фундамент: из хранилища или всегда', () => {
    const { vault, always } = FOUNDATION_KEYS;
    const cards = [
        { id: 'a', inVault: true, keys: [vault] },
        { id: 'b', inVault: false, keys: [vault] },
        { id: 'c', inVault: false, keys: [always] }
    ];
    assert.deepEqual(activeFoundations(cards), ['a', 'c']);
    assert.equal(planBoost('earth', { hope: 1, foundations: ['a', 'c'] }).gain, 2);
});

test('накопление Воздуха', () => {
    assert.equal(planBoost('air', {}, { amount: 4 }).gain, 4);
    assert.equal(planBoost('air', { running: true }, { amount: 4 }).reason, 'busy');
});
