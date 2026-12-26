/**
 * Состояние сцены в флагах Foundry-сцены.
 *
 * Важно: setFlag сливает объекты, а не заменяет их. Поэтому состояние всегда пишется
 * в полной форме (все ключи на месте), и слияние совпадает с заменой.
 */
import { MODULE_ID, FLAGS, SETTINGS } from '../constants.mjs';
import {
    normalizeSceneState,
    setCap,
    setResource,
    setResources,
    setInstability,
    setBackgroundValue
} from '../logic/background.mjs';
import { detectNotices, thresholdNotices } from '../logic/notices.mjs';
import { assertGM } from './permissions.mjs';
import { presetsCollection, elementsCollection, noticesCollection } from './collections.mjs';
import { announceNotices } from '../apps/notices.mjs';

/** Мировые настройки, нужные для нормализации состояния сцены. */
export function worldContext() {
    const presets = game.settings.get(MODULE_ID, SETTINGS.PRESETS);
    const presetId = game.settings.get(MODULE_ID, SETTINGS.DEFAULT_PRESET);
    const elements = elementsCollection.list();
    const startValues = Object.fromEntries(elements.map(el => [el.id, el.startValue]));
    return { presets, presetId, elementIds: elements.map(el => el.id), startValues };
}

export function getSceneState(scene = canvas?.scene) {
    if (!scene) return null;
    const raw = scene.getFlag(MODULE_ID, FLAGS.SCENE_STATE);
    return normalizeSceneState(raw, worldContext());
}

export async function saveSceneState(scene, state) {
    assertGM();
    await scene.setFlag(MODULE_ID, FLAGS.SCENE_STATE, state);
    return state;
}

export async function setScenePreset(scene, presetId) {
    const preset = presetsCollection.get(presetId);
    if (!preset) throw new Error(`${MODULE_ID} | нет пресета «${presetId}»`);
    return saveSceneState(scene, setCap(getSceneState(scene), preset.cap, presetId));
}

/** Ресурс сразу нескольких элементов одной записью ({ [id]: значение }). */
export const setSceneResources = (scene, values) =>
    saveSceneState(scene, setResources(getSceneState(scene), values));
export const setSceneCap = (scene, cap) => saveSceneState(scene, setCap(getSceneState(scene), cap, 'custom'));
export const setSceneResource = (scene, elementId, value) =>
    saveSceneState(scene, setResource(getSceneState(scene), elementId, value));
export const setSceneInstability = (scene, level) =>
    saveSceneState(scene, setInstability(getSceneState(scene), level));

/**
 * Фон вручную (панель GM, макрос). Рост Фона через отметку показывает уведомление так же, как трата Ресурса;
 * ручное понижение «взводит» отметки выше нового значения.
 */
export async function setSceneBackground(scene, value) {
    const before = getSceneState(scene);
    const manual = setBackgroundValue(before, value);
    const { scene: next, fired } = detectNotices(before, manual, thresholdNotices(noticesCollection.get()), {
        rearm: true
    });
    await saveSceneState(scene, next);
    announceNotices(scene, fired);
    return next;
}
