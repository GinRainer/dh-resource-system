/**
 * Чистая логика источников Ресурса из стаков состояний (Горение даёт Ресурс Огня).
 * Не зависит от Foundry, поэтому проверяется обычными тестами (node --test).
 *
 * Модель «пополнение по разнице». Автоматика ведёт, сколько Ресурса она уже добавила Элементу (applied).
 * Когда цель (target) меняется, к Ресурсу прибавляется разница. Траты, возвраты и правки GM работают как обычно:
 * автоматика их не перезаписывает, а только добавляет или убирает свою долю.
 */

const toInt = value => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : 0;
};
const nonNegative = value => Math.max(0, toInt(value));
const norm = value => (typeof value === 'string' ? value.trim().toLowerCase() : '');

/** Состояние автоматики сцены: { applied: { [elementId]: number } }, мусор отбрасывается. */
export function normalizeAutoState(raw) {
    const applied = {};
    const stored = raw?.applied && typeof raw.applied === 'object' && !Array.isArray(raw.applied) ? raw.applied : {};
    for (const [id, value] of Object.entries(stored)) {
        if (typeof id === 'string' && id !== '') applied[id] = nonNegative(value);
    }
    return { applied };
}

/**
 * Какой Элемент получает Ресурс. Порядок: id, заданный вручную (если такого Элемента нет, null);
 * иначе Элемент с id fallbackId; иначе единственный Элемент, чьё название совпало с одним из labels
 * (без учёта регистра). Нет подходящего: null.
 * @param {{ id: string, name?: string }[]} elements доступные Элементы
 */
export function resolveElementId(elements, { preferred = '', fallbackId = '', labels = [] } = {}) {
    const list = elements ?? [];
    const has = id => list.some(element => element.id === id);
    const wanted = typeof preferred === 'string' ? preferred.trim() : '';
    if (wanted) return has(wanted) ? wanted : null;
    if (fallbackId && has(fallbackId)) return fallbackId;
    const byName = list.filter(element => labels.includes(norm(element.name)));
    return byName.length === 1 ? byName[0].id : null;
}

/** Названия состояния из настройки («Горение, Burning»): через запятую, точку с запятой или с новой строки. */
export function parseNames(text) {
    if (typeof text !== 'string') return [];
    return [...new Set(text.split(/[,;\n]/).map(norm).filter(Boolean))];
}

/**
 * Это нужное состояние? Совпадение по названию эффекта, по id статуса или по id эффекта Convenient Effects.
 * @param {{ name?: string, statuses?: string[], ceId?: string }} effect
 * @param {string[]} names результат parseNames
 */
export function effectMatches(effect, names) {
    if (!names?.length) return false;
    const keys = [effect?.name, ...Array.from(effect?.statuses ?? []), effect?.ceId].map(norm).filter(Boolean);
    return keys.some(key => names.includes(key));
}

/**
 * Сколько стаков у эффекта: у отключённого 0; у эффекта без стаков 1; иначе значение стаков (не меньше 0).
 * @param {{ disabled?: boolean, stacks?: number|null }} effect
 */
export function effectStacks(effect) {
    if (!effect || effect.disabled) return 0;
    if (effect.stacks === null || effect.stacks === undefined) return 1;
    const n = Number(effect.stacks);
    return Number.isFinite(n) ? nonNegative(n) : 1;
}

/** Суммарные стаки нужного состояния в списке эффектов. */
export function sumStacks(effects, names) {
    let total = 0;
    for (const effect of effects ?? []) if (effectMatches(effect, names)) total += effectStacks(effect);
    return total;
}

/** Ресурс за стаки: за каждые `per` стаков `bonus`. Неполная десятка не считается. */
export function stackBonus(stacks, { per = 10, bonus = 5 } = {}) {
    const step = toInt(per);
    if (step <= 0) return 0;
    return Math.floor(nonNegative(stacks) / step) * nonNegative(bonus);
}

/**
 * План синхронизации: к Ресурсу Элемента прибавляется разница между целью и уже добавленным.
 * Ресурс не уходит ниже 0. Элементы, которых нет в resources (не включены), пропускаются.
 * @param {{ resources: Record<string, number>, applied?: Record<string, number>, targets: Record<string, number> }} input
 * @returns {{ changed: boolean, resources: Record<string, number>, applied: Record<string, number>, deltas: Record<string, number> }}
 */
export function planAutoSync({ resources = {}, applied = {}, targets = {} }) {
    const nextResources = { ...resources };
    const nextApplied = { ...applied };
    const deltas = {};
    for (const [id, target] of Object.entries(targets)) {
        if (!(id in resources)) continue;
        const goal = nonNegative(target);
        const was = nonNegative(applied[id]);
        if (goal === was) continue;
        deltas[id] = goal - was;
        nextResources[id] = Math.max(0, nonNegative(resources[id]) + goal - was);
        nextApplied[id] = goal;
    }
    return { changed: Object.keys(deltas).length > 0, resources: nextResources, applied: nextApplied, deltas };
}
