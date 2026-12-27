import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseStates, stateFor, buildBarView, barMarkup, DEFAULT_STATES, RUNE_COUNT } from '../scripts/logic/background-bar.mjs';

const states = [{ from: 0, text: 'тихо' }, { from: 1, text: 'эхо' }, { from: 50, text: 'густо' }];
const scene = (value, cap = 30, instability = 0) => ({ background: { value, cap }, instability });

test('состояния из настройки: разбор, порядок, мусор', () => {
    assert.deepEqual(parseStates('50: Гудит; 0 : Тихо\n75%: Трещит; чепуха; :; 10:'), [
        { from: 0, text: 'Тихо' }, { from: 50, text: 'Гудит' }, { from: 75, text: 'Трещит' }
    ]);
    assert.deepEqual(parseStates(''), []);
    assert.deepEqual(parseStates(undefined), []);
});

test('текст состояния меняется ровно на пороге', () => {
    assert.equal(stateFor(states, 0, 30).text, 'тихо');
    assert.equal(stateFor(states, 1, 100).text, 'эхо');
    assert.equal(stateFor(states, 14, 30).text, 'эхо');
    assert.equal(stateFor(states, 15, 30).text, 'густо');
});

test('руны загораются по мере заполнения, цифры только у тех, кто видит весь Фон', () => {
    const half = buildBarView(scene(15, 30, 2), { states });
    assert.equal(half.runes.filter(Boolean).length, RUNE_COUNT / 2);
    assert.deepEqual([half.percent, half.tone, half.numbers, half.instability], [50, 'mid', '', 2]);
    assert.deepEqual(half.caps, [true, false]);
    assert.equal(buildBarView(scene(15), { states, seesNumbers: true }).numbers, '15 / 30');
    assert.equal(buildBarView(scene(0), { states }).runes.some(Boolean), false);
    assert.ok(buildBarView(scene(29), { states }).breath < half.breath);
});

test('разметка и локализация', () => {
    assert.equal(barMarkup().match(/class="dhres-bg-rune"/g).length, RUNE_COUNT * 2);
    for (const lang of ['ru', 'en']) {
        const dict = JSON.parse(readFileSync(new URL(`../lang/${lang}.json`, import.meta.url), 'utf-8'));
        for (const { key } of DEFAULT_STATES) assert.ok(dict.DHRES.BackgroundBar.state[key.split('.').at(-1)], `${lang}: ${key}`);
    }
});
