/**
 * Чистая логика сцены: Ресурс по элементам, Магический Фон, Нестабильность.
 * Не зависит от Foundry, поэтому проверяется обычными тестами (node --test).
 *
 * Состояние сцены:
 * {
 *   resources:   { [elementId]: number },
 *   background:  { value, cap, preset },
 *   instability: number,
 *   notified:    string[]   // уведомления о Фоне, уже показанные в этом круге Фона (см. notices.mjs)
 * }
 */
import { EXTRA_ROLL_MODES, MAX_TABLE_LEVEL } from '../constants.mjs';

const toInt = (value, fallback = 0) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : fallback;
};
const nonNegative = (value, fallback = 0) => Math.max(0, toInt(value, fallback));

/**
 * Приводит сохранённое состояние сцены к полной корректной форме.
 * Работает и для сцены, на которой модуль ещё ничего не сохранял (raw = undefined).
 */
export function normalizeSceneState(raw, { presets = {}, presetId, elementIds = [], startValues = {} } = {}) {
    const fallbackEntry = presets[presetId]
        ? [presetId, presets[presetId]]
        : (Object.entries(presets)[0] ?? ['default', { cap: 30 }]);
    const [fallbackKey, fallbackPreset] = fallbackEntry;

    const rawBackground = raw?.background ?? {};
    const hasCap = rawBackground.cap !== undefined && rawBackground.cap !== null;
    const presetKey = rawBackground.preset ?? (hasCap ? 'custom' : fallbackKey);
    const presetCap = presets[presetKey]?.cap ?? fallbackPreset.cap;
    const cap = Math.max(1, hasCap ? toInt(rawBackground.cap, presetCap) : toInt(presetCap, 30));

    const resources = {};
    for (const id of elementIds) {
        resources[id] = nonNegative(raw?.resources?.[id], startValues[id] ?? 0);
    }

    return {
        resources,
        background: {
            value: Math.min(nonNegative(rawBackground.value), cap - 1),
            cap,
            preset: presetKey
        },
        instability: nonNegative(raw?.instability),
        notified: Array.isArray(raw?.notified)
            ? [...new Set(raw.notified.filter(id => typeof id === 'string' && id !== ''))]
            : []
    };
}

/**
 * План бросков Аномалий для уровня Нестабильности.
 * Уровни 1–3: одна таблица своего уровня. Выше 3: таблица 3-го уровня с дополнительными бросками.
 * Уровень 0 автоматически не кидается, его таблицу вызывает GM вручную.
 */
export function anomalyPlan(level, extraRollMode = EXTRA_ROLL_MODES.PER_LEVEL) {
    const lvl = nonNegative(level);
    if (lvl <= MAX_TABLE_LEVEL) return { level: lvl, tableLevel: lvl, rolls: 1 };
    const rolls = extraRollMode === EXTRA_ROLL_MODES.SINGLE ? 2 : lvl - (MAX_TABLE_LEVEL - 1);
    return { level: lvl, tableLevel: MAX_TABLE_LEVEL, rolls };
}

/**
 * Поднимает Фон. Когда он достигает капа: Нестабильность +1, Фон обнуляется
 * (остаток не переносится), возвращается план броска Аномалий для НОВОГО уровня.
 * @returns {{ state: object, raised: boolean, anomaly: object|null }}
 */
export function addBackground(state, amount = 1, { extraRollMode } = {}) {
    const step = nonNegative(amount);
    const background = state.background;
    const total = background.value + step;

    if (total < background.cap) {
        return { state: { ...state, background: { ...background, value: total } }, raised: false, anomaly: null };
    }

    const instability = state.instability + 1;
    return {
        state: { ...state, background: { ...background, value: 0 }, instability },
        raised: true,
        anomaly: anomalyPlan(instability, extraRollMode)
    };
}

/**
 * Откатывает Фон при возврате Ресурса. Не опускается ниже 0 и не отменяет
 * ни повышение Нестабильности, ни уже выпавшую Аномалию.
 */
export function removeBackground(state, amount = 1) {
    const step = nonNegative(amount);
    const value = Math.max(0, state.background.value - step);
    return { ...state, background: { ...state.background, value } };
}

/** Задаёт уровень Нестабильности вручную (без броска таблицы). */
export function setInstability(state, level) {
    return { ...state, instability: nonNegative(level) };
}

/** Задаёт значение Фона вручную (без срабатывания капа): остаётся в диапазоне 0 … кап − 1. */
export function setBackgroundValue(state, value) {
    const capped = Math.min(nonNegative(value), state.background.cap - 1);
    return { ...state, background: { ...state.background, value: capped } };
}

/** Задаёт Ресурс элемента на сцене. */
export function setResource(state, elementId, value) {
    if (!(elementId in state.resources)) throw new Error(`Неизвестный элемент: ${elementId}`);
    return { ...state, resources: { ...state.resources, [elementId]: nonNegative(value) } };
}

/** Задаёт Ресурс сразу нескольких элементов ({ [id]: значение }); неизвестные элементы пропускаются. */
export function setResources(state, values = {}) {
    const resources = { ...state.resources };
    for (const [id, value] of Object.entries(values ?? {})) {
        if (id in resources) resources[id] = nonNegative(value);
    }
    return { ...state, resources };
}

/** Задаёт кап Фона (пресет или своё значение). Значение Фона остаётся ниже нового капа. */
export function setCap(state, cap, presetKey = 'custom') {
    const newCap = Math.max(1, toInt(cap, state.background.cap));
    return {
        ...state,
        background: {
            value: Math.min(state.background.value, newCap - 1),
            cap: newCap,
            preset: presetKey
        }
    };
}

/** «Новая Сцена»: сбрасывает выбранные части состояния. Ресурс возвращается к стартовому значению элемента. */
export function resetSceneState(state, { background = true, instability = true, resources = true } = {}, startValues = {}) {
    const next = structuredClone(state);
    if (background) {
        next.background.value = 0;
        next.notified = [];
    }
    if (instability) next.instability = 0;
    if (resources) {
        for (const id of Object.keys(next.resources)) next.resources[id] = nonNegative(startValues[id], 0);
    }
    return next;
}
