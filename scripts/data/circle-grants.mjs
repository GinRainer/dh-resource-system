/** 0-й Круг: выбор Элемента, домен в копии класса на персонаже, дополнительная или заменённая карта. */
import { MODULE_ID, FLAGS } from '../constants.mjs';
import { CIRCLES_FLAG, planDomains } from '../logic/circles.mjs';
import { getCircles } from './circles.mjs';

const ADDED = 'addedDomain';

export const elementOf = actor => actor?.getFlag(MODULE_ID, FLAGS.ACTOR_STATE)?.element ?? null;
export const mainClass = actor => actor?.items.find(i => i.type === 'class' && !i.system.isMulticlass) ?? null;

/** Игрок выбирает Элемент один раз; менять его дальше может только GM в панели. */
export async function pickElement(actor, element) {
    if (!actor.isOwner || elementOf(actor) || getCircles(actor).choices[0] !== 'domain') return;
    await actor.setFlag(MODULE_ID, FLAGS.ACTOR_STATE, { element });
}

export async function syncElementDomain(actor) {
    const cls = mainClass(actor);
    if (actor?.type !== 'character' || !cls) return;
    const plan = planDomains(Array.from(cls.system.domains), cls.getFlag(MODULE_ID, ADDED), elementOf(actor));
    if (!plan) return;
    const max = game.system.settings?.homebrew?.maxDomains ?? Infinity;
    if (plan.domains.length > max) {
        ui.notifications.warn(game.i18n.localize('DHRES.Circles.maxDomains'));
        return;
    }
    await cls.update({ 'system.domains': plan.domains, [`flags.${MODULE_ID}.${ADDED}`]: plan.added });
}

/** Карты 1-го Уровня этих доменов из мира и компендиумов, без уже взятых. */
export async function levelOneCards(actor, domains) {
    const owned = new Set(actor.items.filter(i => i.type === 'domainCard').map(i => i.name));
    const fits = i => i.type === 'domainCard' && Number(i.system?.level) === 1 && domains.includes(i.system?.domain) && !owned.has(i.name);
    const found = new Map();
    for (const item of game.items) if (fits(item)) found.set(item.name, item.uuid);
    for (const pack of game.packs.filter(p => p.documentName === 'Item' && p.visible)) {
        const index = await pack.getIndex({ fields: ['system.level', 'system.domain'] });
        for (const entry of index) if (fits(entry) && !found.has(entry.name)) found.set(entry.name, entry.uuid);
    }
    return Array.from(found, ([name, uuid]) => ({ name, uuid })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Выдаёт карту (одну за 0-й Круг); replaceId — стартовая карта, которую она заменяет. */
export async function grantCard(actor, uuid, replaceId = '') {
    const state = getCircles(actor);
    if (!actor.isOwner || state.choices[0] === null || state.cardTaken) return;
    const source = await fromUuid(uuid);
    if (!source) return;
    // Система сама отклоняет чужой домен и дубликат: тогда ничего не меняем.
    const [created] = await actor.createEmbeddedDocuments('Item', [game.items.fromCompendium(source)]);
    if (!created) return;
    if (replaceId && actor.items.get(replaceId)) await actor.deleteEmbeddedDocuments('Item', [replaceId]);
    await actor.setFlag(MODULE_ID, CIRCLES_FLAG, { ...state, cardTaken: true });
}
