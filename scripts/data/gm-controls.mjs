/** Кнопки GM «−» и «+» для Магического Фона и Ресурса (виджет-панель и полоса Фона). */
import { MODULE_ID, SETTINGS } from '../constants.mjs';
import { addBackground } from '../logic/background.mjs';
import { detectNotices, thresholdNotices } from '../logic/notices.mjs';
import { presetActions, applyPreset } from '../logic/gm-controls.mjs';
import { assertGM } from './permissions.mjs';
import { getSceneState, saveSceneState, setSceneBackground, setSceneResource } from './scene-state.mjs';
import { personalCasters, setPersonalValue } from './personal.mjs';
import { elementsCollection, noticesCollection } from './collections.mjs';
import { announceNotices } from '../apps/notices.mjs';
import { rollAnomaly, announceInstability } from './actions.mjs';

/** Быстрые клики выполняются по очереди, иначе два «+» подряд дали бы +1. */
let queue = Promise.resolve();
function inTurn(job) {
    const result = queue.then(job);
    queue = result.catch(() => {});
    return result;
}

/** «+» ведёт себя как рост Фона по правилам: на капе растёт Нестабильность и бросается таблица. */
export function stepBackground(delta, scene = canvas.scene) {
    assertGM();
    if (!scene) return null;
    return inTurn(async () => {
        const state = getSceneState(scene);
        if (delta < 0) return setSceneBackground(scene, state.background.value + delta);
        const result = addBackground(state, delta, { extraRollMode: game.settings.get(MODULE_ID, SETTINGS.EXTRA_ROLL_MODE) });
        const noticed = detectNotices(state, result.state, thresholdNotices(noticesCollection.get()));
        await saveSceneState(scene, noticed.scene);
        announceNotices(scene, noticed.fired);
        if (result.raised) {
            await announceInstability(result.anomaly.level);
            await rollAnomaly(result.anomaly);
        }
        return noticed.scene;
    });
}

/** Ресурс одной строки виджета: общий (elementId) или личный (key заклинателя). */
function target(scene, elementId, key) {
    if (key) {
        const caster = personalCasters(scene).find(entry => entry.key === key);
        return caster && { element: caster.element, value: caster.value, write: value => setPersonalValue(scene, caster.actor, value) };
    }
    const element = elementsCollection.get(elementId);
    return element && {
        element,
        value: getSceneState(scene).resources[elementId] ?? 0,
        write: value => setSceneResource(scene, elementId, value)
    };
}

export function stepResource(elementId, key, delta, scene = canvas.scene) {
    assertGM();
    if (!scene) return null;
    return inTurn(async () => {
        const row = target(scene, elementId, key);
        if (row) await row.write(Math.max(0, row.value + delta));
    });
}

/** Ctrl+«+»: окно с пресетами этого Элемента. */
export async function pickResourcePreset(elementId, key, scene = canvas.scene) {
    assertGM();
    const row = scene && target(scene, elementId, key);
    if (!row) return;
    const i18n = game.i18n;
    const actions = presetActions(row.element);
    const name = action =>
        action.neutral ? i18n.localize('DHRES.SceneSetup.neutral') : action.name || i18n.localize('DHRES.SceneSetup.unnamed');
    const label = action =>
        name(action) + (action.mode === 'set' ? ': = ' : action.value < 0 ? ': ' : ': +') + action.value;

    const picked = await foundry.applications.api.DialogV2.wait({
        window: { title: i18n.format('DHRES.GmWidget.presetTitle', { element: row.element.name }) },
        content: '<p>' + i18n.localize('DHRES.GmWidget.presetHint') + '</p>',
        buttons: actions.map(action => ({ action: action.id, label: label(action), callback: () => action.id })),
        rejectClose: false
    });
    const action = actions.find(item => item.id === picked);
    if (!action) return;
    await inTurn(async () => {
        // Пока окно было открыто, Ресурс мог измениться: считаем от текущего.
        const current = target(scene, elementId, key);
        if (current) await current.write(applyPreset(current.value, action));
    });
}
