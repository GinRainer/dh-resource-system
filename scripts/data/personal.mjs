/**
 * Личный Ресурс. У Огня, Воды, Жизни, Плоти и Смерти Ресурс общий для всех заклинателей на сцене, у остальных
 * Элементов (personal) свой у каждого. Хранится на сцене отдельным флагом, поэтому «Новая Сцена» его сбрасывает.
 * Пока значение не задано, оно равно Нейтральной Сцене Элемента.
 *
 * Расчёты траты, возврата и помехи не меняются: они получают «состояние сцены глазами персонажа», где в
 * resources его Элемента стоит личное значение.
 */
import { MODULE_ID, FLAGS } from '../constants.mjs';
import { assertGM } from './permissions.mjs';
import { getSceneState } from './scene-state.mjs';
import { getActorState } from './actor-state.mjs';
import { elementsCollection } from './collections.mjs';

const toValue = value => Math.max(0, Math.trunc(Number(value) || 0));

/** У несвязанного токена свой Ресурс, у остальных актёров общий на все токены. */
export const personalKey = actor => (actor.isToken ? actor.token.id : actor.id);

/** Личный Элемент персонажа или null, если Элемента нет или его Ресурс общий. */
export function personalElement(actor) {
    const element = elementsCollection.get(getActorState(actor).element);
    return element?.personal ? element : null;
}

function personalValue(scene, actor, element) {
    const entry = scene.getFlag(MODULE_ID, FLAGS.PERSONAL)?.[personalKey(actor)];
    // После смены Элемента старое значение не переносится.
    return entry?.element === element.id ? toValue(entry.value) : toValue(element.startValue);
}

/** Состояние сцены глазами персонажа. */
export function getActorSceneState(scene, actor) {
    const state = getSceneState(scene);
    const element = state && personalElement(actor);
    if (!element) return state;
    return { ...state, resources: { ...state.resources, [element.id]: personalValue(scene, actor, element) } };
}

/** Сохраняет такое состояние одной записью: личное значение отдельно, общий слот Элемента не меняется. */
export async function saveActorSceneState(scene, actor, state) {
    assertGM();
    const update = {};
    let next = state;
    const element = personalElement(actor);
    if (element) {
        const shared = getSceneState(scene).resources[element.id];
        next = { ...state, resources: { ...state.resources, [element.id]: shared } };
        update[`flags.${MODULE_ID}.${FLAGS.PERSONAL}.${personalKey(actor)}`] = {
            element: element.id,
            value: toValue(state.resources[element.id])
        };
    }
    update[`flags.${MODULE_ID}.${FLAGS.SCENE_STATE}`] = next;
    await scene.update(update);
    return next;
}

/** GM задаёт личный Ресурс вручную. */
export async function setPersonalValue(scene, actor, value) {
    assertGM();
    const element = personalElement(actor);
    if (!element) return;
    await scene.update({
        [`flags.${MODULE_ID}.${FLAGS.PERSONAL}.${personalKey(actor)}`]: { element: element.id, value: toValue(value) }
    });
}

export async function clearPersonal(scene) {
    assertGM();
    await scene.unsetFlag(MODULE_ID, FLAGS.PERSONAL);
}

/**
 * Заклинатели с личным Ресурсом: персонажи мира и все актёры токенов сцены (противники тоже).
 * @returns {{ key: string, actor: object, name: string, element: object, value: number }[]}
 */
export function personalCasters(scene) {
    if (!scene) return [];
    const found = new Map();
    const add = (actor, name) => {
        if (!actor || found.has(personalKey(actor))) return;
        const element = personalElement(actor);
        if (!element) return;
        const key = personalKey(actor);
        found.set(key, { key, actor, name, element, value: personalValue(scene, actor, element) });
    };
    for (const token of scene.tokens ?? []) add(token.actor, token.name || token.actor?.name);
    for (const actor of game.actors) if (actor.type === 'character') add(actor, actor.name);
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
}
