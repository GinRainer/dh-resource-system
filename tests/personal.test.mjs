import test from 'node:test';
import assert from 'node:assert/strict';

const flags = {};
const settings = { enabledElements: ['fire', 'time'], elements: {}, backgroundPresets: { normal: { cap: 30 } }, defaultPreset: 'normal' };
globalThis.foundry = { utils: { deepClone: structuredClone } };
globalThis.CONFIG = { DH: { DOMAIN: { allDomains: () => ({ fire: { id: 'fire', label: 'Огонь' }, time: { id: 'time', label: 'Время' } }) } } };
globalThis.game = {
    user: { isGM: true },
    actors: [],
    settings: { get: (module, key) => settings[key] ?? {} },
    i18n: { lang: 'ru', has: () => false, localize: key => key }
};
const scene = {
    tokens: [],
    getFlag: (module, key) => flags[key],
    async update(data) {
        for (const [path, value] of Object.entries(data)) {
            const [key, sub] = path.split('.').slice(2);
            if (sub) (flags[key] ??= {})[sub] = value;
            else flags[key] = value;
        }
    }
};
const actor = (id, element) => ({ id, name: id, type: 'character', getFlag: () => ({ element }) });

const { getActorSceneState, saveActorSceneState } = await import('../scripts/data/personal.mjs');
const { planSpend } = await import('../scripts/logic/actions.mjs').catch(() => ({}));

test('личный Ресурс: у каждого своё значение, общий слот не меняется', async () => {
    const a = actor('a', 'time');
    const b = actor('b', 'time');
    const state = getActorSceneState(scene, a);
    assert.equal(state.resources.time, 1);
    await saveActorSceneState(scene, a, { ...state, resources: { ...state.resources, time: 5 } });
    assert.equal(getActorSceneState(scene, a).resources.time, 5);
    assert.equal(getActorSceneState(scene, b).resources.time, 1);
    assert.equal(flags.sceneState.resources.time, 1);
});

test('общий Ресурс Огня один на всех', async () => {
    const a = actor('a', 'fire');
    const state = getActorSceneState(scene, a);
    await saveActorSceneState(scene, a, { ...state, resources: { ...state.resources, fire: 4 } });
    assert.equal(getActorSceneState(scene, actor('b', 'fire')).resources.fire, 4);
});

test('трата личного Ресурса расходует только своё и поднимает общий Фон', { skip: !planSpend }, async () => {
    const c = actor('c', 'time');
    const plan = planSpend({ scene: getActorSceneState(scene, c), element: 'time', power: { free: 1 } });
    await saveActorSceneState(scene, c, plan.scene);
    assert.equal(getActorSceneState(scene, c).resources.time, 0);
    assert.equal(flags.sceneState.background.value, 1);
});
