/**
 * Чистая логика чекбокса «Занимает место в Сосуде» в окне эффекта: добавляет эффекту изменение
 * flags.dh-resource-system.vesselLoad +1 (тип «Добавить») или убирает его. Не зависит от Foundry.
 *
 * Изменения эффекта приходят массивом [{ key, type, value, ... }]; остальные изменения не трогаются.
 */

/** Это изменение нужного ключа типа «Добавить» (изменения без типа тоже считаются «Добавить»). */
const isAddOf = (change, key) => change?.key === key && (!change.type || change.type === 'add');

/** Есть ли у эффекта изменение с таким ключом. */
export function hasChange(changes, key) {
    return Array.from(changes ?? []).some(change => isAddOf(change, key));
}

/**
 * Включает или выключает изменение. Включить: если изменение уже есть, список не меняется
 * (значение, заданное вручную, сохраняется); иначе в конец дописывается { ...initial, key, type: 'add', value }.
 * Выключить: убираются все изменения этого ключа типа «Добавить».
 * @param {object[]} changes
 * @param {string} key
 * @param {boolean} enabled
 * @param {{ value?: number, initial?: object }} [options] initial: заготовка нового изменения (поля по умолчанию)
 * @returns {object[]} новый массив
 */
export function setChange(changes, key, enabled, { value = 1, initial = {} } = {}) {
    const list = Array.from(changes ?? []);
    if (!enabled) return list.filter(change => !isAddOf(change, key));
    if (list.some(change => isAddOf(change, key))) return list;
    return [...list, { ...initial, key, type: 'add', value }];
}
