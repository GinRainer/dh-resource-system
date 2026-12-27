/** Чистая логика кнопок GM: пресеты Ресурса по Ctrl+«+». */
import { presetChoices } from './resource-presets.mjs';

/** Что предлагает Ctrl+«+»: сначала основы («Задать»), затем прибавки. */
export function presetActions(element) {
    const { bases, mods } = presetChoices(element);
    return [
        ...bases.map(item => ({ id: item.id, name: item.name, mode: 'set', value: item.value, neutral: Boolean(item.neutral) })),
        ...mods.map(item => ({ id: item.id, name: item.name, mode: 'add', value: item.value, neutral: false }))
    ];
}

/** Новое значение Ресурса: «Задать» заменяет, «Прибавить» складывает; не меньше 0. */
export function applyPreset(current, action) {
    const base = action.mode === 'set' ? 0 : Math.trunc(Number(current) || 0);
    return Math.max(0, base + Math.trunc(Number(action.value) || 0));
}
