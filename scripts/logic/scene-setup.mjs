/**
 * Чистая логика окна «Ресурс сцены»: какие Элементы показывать и что выбрано для каждого.
 * Не зависит от Foundry, поэтому проверяется обычными тестами.
 *
 * Выбор по Элементу (selection): { baseId, modIds, manual }
 *   baseId — основа (Нейтральная Сцена или пресет «Задать»), modIds — включённые прибавки,
 *   manual — число, введённое вручную (перекрывает расчёт, пока не изменят основу или прибавки).
 */
import { NEUTRAL_PRESET_ID, presetChoices, resolveResource } from './resource-presets.mjs';

/**
 * Какие Элементы есть у участников сцены и кто их использует.
 * Порядок как в orderedIds; повторяющиеся имена схлопываются («Гоблин ×3»).
 * @param {{ name: string, element: string|null }[]} participants
 * @param {string[]} orderedIds
 * @returns {{ id: string, users: string[] }[]}
 */
export function groupByElement(participants, orderedIds = []) {
    const byElement = new Map();
    for (const participant of participants ?? []) {
        if (!participant?.element) continue;
        const names = byElement.get(participant.element) ?? new Map();
        names.set(participant.name, (names.get(participant.name) ?? 0) + 1);
        byElement.set(participant.element, names);
    }
    return orderedIds
        .filter(id => byElement.has(id))
        .map(id => ({
            id,
            users: [...byElement.get(id)].map(([name, count]) => (count > 1 ? `${name} ×${count}` : name))
        }));
}

/** Выбор основы: расчёт заново, ручное значение сбрасывается. */
export const selectBase = (selection, baseId) => ({ ...selection, baseId, manual: null });

/** Включение и выключение прибавки: расчёт заново, ручное значение сбрасывается. */
export function toggleMod(selection, modId, enabled) {
    const modIds = new Set(selection?.modIds ?? []);
    if (enabled) modIds.add(modId);
    else modIds.delete(modId);
    return { ...selection, modIds: [...modIds], manual: null };
}

/** Ручное значение: пустое поле возвращает расчёт, остальное округляется и не бывает отрицательным. */
export function setManual(selection, raw) {
    const text = String(raw ?? '').trim();
    const n = Number(text);
    const manual = text === '' || !Number.isFinite(n) ? null : Math.max(0, Math.trunc(n));
    return { ...selection, manual };
}

/**
 * Строки окна: по одной на Элемент.
 * По умолчанию только Элементы участников сцены; с showAll все доступные Элементы.
 * @param {object} input
 * @param {{ id: string, startValue?: number, presets?: object[] }[]} input.elements доступные Элементы
 * @param {{ name: string, element: string|null }[]} input.participants игроки и противники на сцене
 * @param {boolean} [input.showAll]
 * @param {Record<string, number>} [input.resources] сколько Ресурса на сцене сейчас
 * @param {Record<string, object>} [input.selections] выбор по Элементам
 */
export function buildSetupRows({ elements = [], participants = [], showAll = false, resources = {}, selections = {} } = {}) {
    const present = new Map(
        groupByElement(
            participants,
            elements.map(element => element.id)
        ).map(group => [group.id, group.users])
    );
    return elements
        .filter(element => showAll || present.has(element.id))
        .map(element => {
            const choices = presetChoices(element);
            const selection = selections[element.id] ?? {};
            const baseId = choices.bases.some(base => base.id === selection.baseId) ? selection.baseId : NEUTRAL_PRESET_ID;
            const modIds = (selection.modIds ?? []).filter(id => choices.mods.some(mod => mod.id === id));
            const computed = resolveResource({ startValue: element.startValue, presets: element.presets, baseId, modIds });
            const manual = Number.isFinite(selection.manual) ? Math.max(0, Math.trunc(selection.manual)) : null;
            return {
                id: element.id,
                users: present.get(element.id) ?? [],
                current: Math.max(0, Math.trunc(Number(resources[element.id]) || 0)),
                baseId,
                modIds,
                bases: choices.bases,
                mods: choices.mods,
                computed,
                value: manual ?? computed
            };
        });
}
