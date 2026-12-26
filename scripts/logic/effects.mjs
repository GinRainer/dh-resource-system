/**
 * Чистая логика «свойств»: суммирует изменения эффектов с нужным ключом.
 *
 * Эффект приходит в упрощённом виде { stacks, changes: [{ key, type, value }] }; слой data/effects.mjs
 * собирает его из активных эффектов персонажа (с карт и наложенных на него).
 * Учитываются только изменения типа «Добавить» (add): остальные типы для этих ключей не имеют смысла.
 */

const toInt = value => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : 0;
};

/**
 * @param {{ stacks?: number, changes?: { key: string, type?: string, value?: any }[] }[]} effects
 * @param {string} key ключ изменения
 * @param {{ perStack?: boolean }} [options] perStack: значение умножается на число зарядов эффекта
 */
export function sumChanges(effects, key, { perStack = false } = {}) {
    let total = 0;
    for (const effect of effects ?? []) {
        const stacks = perStack ? Math.max(1, toInt(effect?.stacks ?? 1)) : 1;
        for (const change of Array.from(effect?.changes ?? [])) {
            if (change?.key !== key) continue;
            if (change.type && change.type !== 'add') continue;
            total += toInt(change.value) * stacks;
        }
    }
    return total;
}
