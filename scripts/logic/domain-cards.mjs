/**
 * Чистая логика переменной формул @dhres: сколько карт каждого домена у персонажа и сколько Ресурса на сцене.
 * Не зависит от Foundry, поэтому проверяется обычными тестами (node --test).
 */

const toCount = value => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
};

/**
 * Считает карты домена у персонажа.
 * all — все карты (набор и хранилище), loadout — только карты в наборе (не в хранилище).
 * Каждый id из domainIds присутствует в результате (0, если карт нет): формула с @dhres.cards.<домен>
 * не должна ломаться из-за домена, которого у персонажа нет. Домены вне списка тоже считаются.
 * @param {Iterable<{ type: string, system?: { domain?: string, inVault?: boolean } }>} items предметы персонажа
 * @param {string[]} [domainIds] известные домены
 * @returns {{ all: Record<string, number>, loadout: Record<string, number> }}
 */
export function countDomainCards(items, domainIds = []) {
    const all = Object.fromEntries(domainIds.map(id => [id, 0]));
    const loadout = Object.fromEntries(domainIds.map(id => [id, 0]));
    for (const item of items ?? []) {
        if (item?.type !== 'domainCard') continue;
        const domain = item.system?.domain;
        if (typeof domain !== 'string' || domain === '') continue;
        all[domain] = (all[domain] ?? 0) + 1;
        if (!item.system?.inVault) loadout[domain] = (loadout[domain] ?? 0) + 1;
    }
    return { all, loadout };
}

/** Ресурс сцены одного Элемента: целое, не меньше 0; без Элемента или без данных 0. */
export const sceneResourceOf = (resources, element) => (element ? toCount(resources?.[element]) : 0);

/** Ресурс сцены по всем Элементам; id из ids присутствуют всегда (0, если Ресурса нет). */
export function sceneResourceMap(resources, ids = []) {
    const map = Object.fromEntries(ids.map(id => [id, 0]));
    for (const [id, value] of Object.entries(resources ?? {})) map[id] = toCount(value);
    return map;
}
