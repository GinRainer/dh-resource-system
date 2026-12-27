import test from 'node:test';
import assert from 'node:assert/strict';
import { presetActions, applyPreset } from '../scripts/logic/gm-controls.mjs';

const element = {
    startValue: 2,
    presets: [
        { id: 'pond', name: 'Водоём', mode: 'add', value: 5 },
        { id: 'desert', name: 'Пустыня', mode: 'set', value: 0 }
    ]
};

test('пресеты по Ctrl+«+»: основы, затем прибавки', () => {
    assert.deepEqual(presetActions(element).map(a => [a.id, a.mode, a.value]), [
        ['neutral', 'set', 2], ['desert', 'set', 0], ['pond', 'add', 5]
    ]);
});

test('пресет: «Задать» заменяет, «Прибавить» складывает, не ниже 0', () => {
    assert.equal(applyPreset(7, { mode: 'set', value: 2 }), 2);
    assert.equal(applyPreset(7, { mode: 'add', value: 5 }), 12);
    assert.equal(applyPreset(3, { mode: 'add', value: -9 }), 0);
});
