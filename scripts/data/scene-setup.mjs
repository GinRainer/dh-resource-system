/**
 * Кто находится на сцене: участники с Элементом (для окна «Ресурс сцены») и противники (для панели GM).
 * Берутся токены сцены: у несвязанных токенов (обычно противники) актёр свой, флаги читаются вместе
 * с флагами исходного актёра.
 */
import { MODULE_ID, FLAGS } from '../constants.mjs';
import { normalizeActorState } from '../logic/vessel.mjs';
import { elementsCollection } from './collections.mjs';

/** Тип актёра-противника в системе Daggerheart. */
export const ADVERSARY_TYPE = 'adversary';

/**
 * Участники сцены, у которых выбран доступный Элемент: [{ name, element }].
 * Учитываются все токены сцены (скрытые тоже) и все типы актёров: достаточно, чтобы у актёра был Элемент.
 * elementIds — id доступных Элементов (по умолчанию из настроек модуля).
 */
export function sceneParticipants(scene, elementIds = elementsCollection.ids()) {
    const result = [];
    for (const token of scene?.tokens ?? []) {
        const actor = token.actor;
        if (!actor) continue;
        const { element } = normalizeActorState(actor.getFlag(MODULE_ID, FLAGS.ACTOR_STATE), elementIds);
        if (element) result.push({ name: token.name || actor.name, element });
    }
    return result;
}

/**
 * Противники, чьи токены стоят на сцене: [{ actor, tokens }], по одному на исходного актёра.
 * Элемент противника хранится в флагах исходного актёра, поэтому он общий для всех его токенов.
 */
export function sceneAdversaries(scene) {
    const found = new Map();
    for (const token of scene?.tokens ?? []) {
        const actor = token.baseActor ?? game.actors.get(token.actorId);
        if (actor?.type !== ADVERSARY_TYPE) continue;
        const entry = found.get(actor.id) ?? { actor, tokens: 0 };
        entry.tokens += 1;
        found.set(actor.id, entry);
    }
    return [...found.values()].sort((a, b) => a.actor.name.localeCompare(b.actor.name, game.i18n.lang));
}
