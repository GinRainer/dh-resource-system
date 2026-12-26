import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCircles, pendingCircles, setRank, choose, clearChoice, planDomains } from '../scripts/logic/circles.mjs';

test('все начинают на 0 Круге с несделанным выбором', () => {
    const state = normalizeCircles(undefined);
    assert.equal(state.rank, 0);
    assert.deepEqual(pendingCircles(state), [0]);
});

test('выбрать можно один раз и только из доступного Круга', () => {
    const state = choose(normalizeCircles(), 0, 'card');
    assert.equal(state.choices[0], 'card');
    assert.equal(choose(state, 0, 'domain'), null);
    assert.equal(choose(state, 2, 'vessel'), null);
    assert.equal(choose(setRank(state, 1), 1, 'vessel'), null);
});

test('понижение Круга убирает выборы выше, отмена возвращает выбор', () => {
    let state = choose(setRank(choose(normalizeCircles(), 0, 'domain'), 2), 2, 'power');
    assert.deepEqual(pendingCircles(state), [1]);
    state = setRank(state, 1);
    assert.equal(state.choices[2], null);
    assert.deepEqual(pendingCircles(clearChoice(state, 0)), [0, 1]);
    assert.equal(setRank(state, 9).rank, 3);
});

test('домен в классе: добавляется, меняется, свои домены класса не трогаются', () => {
    assert.deepEqual(planDomains(['blade', 'bone'], null, 'fire'), { domains: ['blade', 'bone', 'fire'], added: 'fire' });
    assert.equal(planDomains(['blade', 'bone', 'fire'], 'fire', 'fire'), null);
    assert.deepEqual(planDomains(['blade', 'bone', 'fire'], 'fire', 'water').domains, ['blade', 'bone', 'water']);
    assert.deepEqual(planDomains(['blade', 'bone', 'fire'], 'fire', null), { domains: ['blade', 'bone'], added: null });
    assert.equal(planDomains(['blade', 'bone'], null, 'bone'), null);
});
