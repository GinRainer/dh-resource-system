/**
 * Чистая логика пресетов Ресурса Элемента. Не зависит от Foundry, поэтому проверяется обычными тестами.
 *
 * У каждого Элемента есть основа, «Нейтральная Сцена» (поле startValue), и свои пресеты:
 *   - «Задать» (set): Ресурс на сцене равен значению пресета (например, «Пустыня»: 0). Выбирается один,
 *     вместо Нейтральной Сцены.
 *   - «Прибавить» (add): прибавка к Ресурсу (например, «Рядом водоём»: +5). Можно включить несколько.
 * Итог = основа + сумма включённых прибавок, но не меньше 0.
 */

export const PRESET_MODES = Object.freeze({ SET: 'set', ADD: 'add' });

/** id основы по умолчанию: «Нейтральная Сцена» (значение берётся из startValue Элемента). */
export const NEUTRAL_PRESET_ID = 'neutral';

const toInt = value => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : 0;
};
const nonNegative = value => Math.max(0, toInt(value));

/**
 * Приводит сохранённый список пресетов к корректной форме: [{ id, name, mode, value }].
 * Записи без id, с повторным id или с зарезервированным id основы отбрасываются.
 * У «Задать» значение не бывает отрицательным, у «Прибавить» может.
 */
export function normalizeResourcePresets(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set([NEUTRAL_PRESET_ID]);
    const result = [];
    for (const entry of raw) {
        const id = typeof entry?.id === 'string' ? entry.id.trim() : '';
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const mode = entry.mode === PRESET_MODES.SET ? PRESET_MODES.SET : PRESET_MODES.ADD;
        const value = mode === PRESET_MODES.SET ? nonNegative(entry.value) : toInt(entry.value);
        result.push({ id, name: typeof entry.name === 'string' ? entry.name : '', mode, value });
    }
    return result;
}

/** Список с добавленным пресетом (в конец). */
export const addPreset = (presets, preset) => normalizeResourcePresets([...normalizeResourcePresets(presets), preset]);

/** Список с изменёнными полями одного пресета (name, mode, value). */
export const updatePreset = (presets, id, patch) =>
    normalizeResourcePresets(normalizeResourcePresets(presets).map(item => (item.id === id ? { ...item, ...patch } : item)));

/** Список без пресета. */
export const removePreset = (presets, id) => normalizeResourcePresets(presets).filter(item => item.id !== id);

/**
 * Что можно выбрать для Элемента: bases (Нейтральная Сцена и пресеты «Задать») и mods (пресеты «Прибавить»).
 * @param {{ startValue?: number, presets?: object[] }} element
 */
export function presetChoices(element) {
    const presets = normalizeResourcePresets(element?.presets);
    return {
        bases: [
            { id: NEUTRAL_PRESET_ID, name: '', value: nonNegative(element?.startValue), neutral: true },
            ...presets.filter(item => item.mode === PRESET_MODES.SET).map(item => ({ ...item, neutral: false }))
        ],
        mods: presets.filter(item => item.mode === PRESET_MODES.ADD)
    };
}

/**
 * Ресурс Элемента на сцене: основа плюс включённые прибавки, не меньше 0.
 * Неизвестная основа считается Нейтральной Сценой, неизвестные прибавки пропускаются.
 */
export function resolveResource({ startValue = 0, presets = [], baseId = NEUTRAL_PRESET_ID, modIds = [] } = {}) {
    const list = normalizeResourcePresets(presets);
    const base = baseId === NEUTRAL_PRESET_ID ? null : list.find(item => item.id === baseId && item.mode === PRESET_MODES.SET);
    const enabled = new Set(modIds ?? []);
    const bonus = list
        .filter(item => item.mode === PRESET_MODES.ADD && enabled.has(item.id))
        .reduce((sum, item) => sum + item.value, 0);
    return Math.max(0, (base ? base.value : nonNegative(startValue)) + bonus);
}
