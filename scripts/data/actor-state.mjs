/**
 * Состояние персонажа (Элемент, потраченная Фокус, ручные значения) в флагах актёра
 * и производные показатели: Сосуд и Фокус.
 */
import { MODULE_ID, FLAGS } from '../constants.mjs';
import { normalizeActorState, vesselMax, vesselState, powerMax, powerState } from '../logic/vessel.mjs';
import { assertGM } from './permissions.mjs';
import { elementsCollection } from './collections.mjs';
import { readEffectFlags } from './effects.mjs';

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
    const power = {
        ...powerState({
            max: powerMax({ vessel: vessel.max, override: state.powerOverride, modifier: effects.powerBonus }),
            used: state.used
        }),
        modifier: effects.powerBonus,
        manual: state.powerOverride !== null
    };
    return { element: state.element, vessel, power, seesAll: state.seesAll || effects.seesBackground };
}

/** Рост Ресурса при трате (свойство spendGrowth активных эффектов персонажа), не меньше 0. */
export const getSpendGrowth = actor => Math.max(0, readEffectFlags(actor).spendGrowth);

/** Сосуд персонажа: показатель, нагрузка эффектами, свободное место, перегрузка. */
export const getVessel = actor => ({ element: getActorState(actor).element, ...getMagic(actor).vessel });

/** Фокус персонажа: максимум, потрачено, осталось, модификатор от эффектов. */
export const getPower = actor => ({ element: getActorState(actor).element, ...getMagic(actor).power });
