/**
 * Состояние персонажа (Элемент, потраченная Фокус, ручные значения) в флагах актёра
 * и производные показатели: Сосуд и Фокус.
 */
import { MODULE_ID, FLAGS, SETTINGS } from '../constants.mjs';
import { normalizeActorState, vesselMax, vesselState, powerMax, powerState } from '../logic/vessel.mjs';
import { planElementBonus } from '../logic/element-bonus.mjs';
import { assertGM } from './permissions.mjs';
import { elementsCollection } from './collections.mjs';
import { readEffectFlags } from './effects.mjs';
import { getActorSceneState } from './personal.mjs';

export function getActorState(actor) {
    const raw = actor?.getFlag(MODULE_ID, FLAGS.ACTOR_STATE);
    return normalizeActorState(raw, elementsCollection.ids());
}

export async function saveActorState(actor, patch) {
    assertGM();
    const stored = actor.getFlag(MODULE_ID, FLAGS.ACTOR_STATE);
    const next = normalizeActorState({ ...getActorState(actor), ...patch }, elementsCollection.ids());

    // Домен персонажа могли временно убрать из «Доступных элементов». Если Элемент не меняют,
    // оставляем сохранённый id, чтобы он вернулся вместе с доменом.
    const keepElement = !('element' in patch) && next.element === null && typeof stored?.element === 'string';
    await actor.setFlag(MODULE_ID, FLAGS.ACTOR_STATE, keepElement ? { ...next, element: stored.element } : next);
    return next;
}

/** Ранг персонажа берётся из системы Daggerheart (actor.system.tier), для прочих актёров это 1. */
export function getTier(actor) {
    const tier = Number(actor?.system?.tier);
    return Number.isFinite(tier) && tier >= 1 ? tier : 1;
}

/**
 * Бонус Фокуса от Воды: за каждые 5 Ресурса Воды на сцене +1 Фокус персонажам, использующим Воду.
 * Считается динамически в момент чтения, поэтому обновляется сам при любом изменении Ресурса.
 */
export function waterFocusBonus(actor, state = getActorState(actor)) {
    try {
        const water = getActorSceneState(canvas?.scene, actor)?.resources?.water ?? 0;
        const plan = planElementBonus({
            element: state.element,
            required: 'water',
            resources: { water },
            enabled: game.settings.get(MODULE_ID, SETTINGS.WATER_FOCUS)
        });
        return plan.applies ? plan.bonus : 0;
    } catch (error) {
        console.error(`${MODULE_ID} | не удалось посчитать бонус Фокуса от Воды`, error);
        return 0;
    }
}

/**
 * Всё про магию персонажа одним вызовом: Сосуд (показатель с модификатором эффектов и нагрузка эффектами),
 * Фокус (максимум и сколько потрачено за Сцену) и видимость Фона.
 * Свойства эффектов читаются один раз за вызов.
 */
export function getMagic(actor) {
    const state = getActorState(actor);
    const effects = readEffectFlags(actor);
    const tier = getTier(actor);

    const vessel = {
        tier,
        ...vesselState({
            max: vesselMax({ tier, override: state.vesselOverride, modifier: effects.vesselBonus }),
            load: effects.vesselLoad
        }),
        modifier: effects.vesselBonus,
        manual: state.vesselOverride !== null
    };
    const water = waterFocusBonus(actor, state);
    const power = {
        ...powerState({
            max: powerMax({ vessel: vessel.max, override: state.powerOverride, modifier: effects.powerBonus }) + water,
            used: state.used
        }),
        modifier: effects.powerBonus + water,
        manual: state.powerOverride !== null
    };
    return { element: state.element, vessel, power, seesAll: state.seesAll || effects.seesBackground };
}

/** Рост Ресурса при трате (свойство spendGrowth активных эффектов персонажа), не меньше 0. */
export const getSpendGrowth = actor => Math.max(0, readEffectFlags(actor).spendGrowth);

/** Сосуд персонажа: показатель, нагрузка эффектами, свободное место, перегрузка. */
export const getVessel = actor => {
    const magic = getMagic(actor);
    return { element: magic.element, ...magic.vessel };
};

/** Фокус персонажа: максимум, потрачено, осталось, модификатор от эффектов. */
export const getPower = actor => {
    const magic = getMagic(actor);
    return { element: magic.element, ...magic.power };
};
