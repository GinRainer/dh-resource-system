/**
 * Чистая логика Сосуда и Фокуса персонажа.
 *
 * Сосуд: показатель (2 на первом Ранге, +1 за Ранг, плюс модификатор эффектов, либо вручную). Его занимают положительные
 *   магические эффекты и их заряды (нагрузка, load). Тратой Ресурса Сосуд не меняется.
 * Фокус: сколько Ресурса персонаж может потратить за Сцену. По умолчанию равна показателю
 *   Сосуда плюс модификаторы от эффектов, либо значение вручную. Трата Ресурса расходует именно её.
 *
 * Состояние персонажа (флаг модуля):
 * { element, used, vesselOverride, powerOverride, seesAll }
 *   used — сколько Фокуса потрачено за Сцену.
 */
import { VESSEL_BASE } from '../constants.mjs';

const toInt = (value, fallback = 0) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : fallback;
};
const nonNegative = (value, fallback = 0) => Math.max(0, toInt(value, fallback));
const optionalNonNegative = value => (value === null || value === undefined || value === '' ? null : nonNegative(value));

/**
 * Приводит сохранённое состояние персонажа к полной форме.
 * Старые данные читаются: до 0.5.0 Фокус называлась «управлением Ресурсом» (controlOverride).
 */
export function normalizeActorState(raw, elementIds = []) {
    const element = elementIds.includes(raw?.element) ? raw.element : null;
    const power = raw && 'powerOverride' in raw ? raw.powerOverride : raw?.controlOverride;
    return {
        element,
        used: nonNegative(raw?.used),
        vesselOverride: optionalNonNegative(raw?.vesselOverride),
        powerOverride: optionalNonNegative(power),
        seesAll: Boolean(raw?.seesAll)
    };
}

/**
 * Показатель Сосуда: 2 на первом Ранге, +1 за каждый новый Ранг, плюс модификатор от эффектов
 * (свойство vesselBonus: некоторые умения повышают или понижают максимум Сосуда),
 * либо значение, заданное вручную: оно перекрывает и Ранг, и модификатор.
 */
export function vesselMax({ tier = 1, override = null, base = VESSEL_BASE, modifier = 0 } = {}) {
    if (override !== null && override !== undefined) return nonNegative(override);
    return Math.max(0, base + Math.max(0, toInt(tier, 1) - 1) + toInt(modifier));
}

/**
 * Состояние Сосуда. `load` — сколько мест занимают положительные магические эффекты и их заряды.
 * `overflow` > 0: эффектов больше, чем выдерживает Сосуд, и за Действие нужно Отмечать Стресс.
 */
export function vesselState({ max, load = 0 }) {
    const taken = nonNegative(load);
    return {
        max,
        load: taken,
        free: Math.max(0, max - taken),
        overflow: Math.max(0, taken - max)
    };
}

/** Фокус: по умолчанию показатель Сосуда плюс модификатор, либо значение вручную. */
export function powerMax({ vessel, override = null, modifier = 0 }) {
    if (override !== null && override !== undefined) return nonNegative(override);
    return Math.max(0, toInt(vessel) + toInt(modifier));
}

/**
 * Состояние Фокуса на Сцене. `free` — сколько Ресурса ещё можно потратить без Стресса.
 * Когда `free` равно 0, трата Ресурса требует отметить Стресс за каждый дополнительный Ресурс.
 */
export function powerState({ max, used = 0 }) {
    const spent = nonNegative(used);
    return {
        max,
        used: spent,
        free: Math.max(0, max - spent),
        overflow: Math.max(0, spent - max)
    };
}
