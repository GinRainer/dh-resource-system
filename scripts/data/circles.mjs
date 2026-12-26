/**
 * Круги персонажа в флаге актёра. Выбор игрок записывает сам (он владелец персонажа),
 * Круг меняет и выбор отменяет только GM.
 */
import { MODULE_ID } from '../constants.mjs';
import { CIRCLES_FLAG, OPTION_EFFECTS, normalizeCircles, setRank, choose, clearChoice } from '../logic/circles.mjs';
import { assertGM } from './permissions.mjs';

const EFFECT_MARK = 'circleEffect';

export const getCircles = actor => normalizeCircles(actor?.getFlag(MODULE_ID, CIRCLES_FLAG));

/** Приводит эффекты Кругов на персонаже в соответствие с выборами. */
async function syncEffects(actor, state) {
    const existing = Array.from(actor.effects).filter(e => e.getFlag(MODULE_ID, EFFECT_MARK));
    const wanted = state.choices.filter(option => OPTION_EFFECTS[option]);
    const extra = existing.filter(e => !wanted.includes(e.getFlag(MODULE_ID, EFFECT_MARK)));
    if (extra.length) await actor.deleteEmbeddedDocuments('ActiveEffect', extra.map(e => e.id));
    const missing = wanted.filter(option => !existing.some(e => e.getFlag(MODULE_ID, EFFECT_MARK) === option));
    if (!missing.length) return;
    await actor.createEmbeddedDocuments(
        'ActiveEffect',
        missing.map(option => ({
            name: game.i18n.localize(`DHRES.Circles.options.${option}.name`),
            img: 'icons/svg/aura.svg',
            flags: { [MODULE_ID]: { [EFFECT_MARK]: option } },
            system: { changes: [{ ...OPTION_EFFECTS[option], type: 'add' }] }
        }))
    );
}

async function save(actor, state) {
    await actor.setFlag(MODULE_ID, CIRCLES_FLAG, state);
    await syncEffects(actor, state);
    return state;
}

export async function setCircle(actor, rank) {
    assertGM();
    return save(actor, setRank(getCircles(actor), rank));
}

export async function chooseOption(actor, circle, option) {
    if (!actor?.isOwner) return null;
    const next = choose(getCircles(actor), circle, option);
    return next ? save(actor, next) : null;
}

export async function resetChoice(actor, circle) {
    assertGM();
    return save(actor, clearChoice(getCircles(actor), circle));
}
