/**
 * Чистая логика помехи на Броски Заклинаний при нулевом Ресурсе. Не зависит от Foundry, поэтому
 * проверяется обычными тестами (node --test).
 *
 * Правило: если на сцене закончился (0) Ресурс Элемента персонажа, все его Броски Заклинаний совершаются с помехой.
 * В Daggerheart преимущество и помеха гасят друг друга, а несколько помех не складываются:
 *   преимущество (1) + помеха → обычный бросок (0); обычный (0) → помеха (-1); помеха (-1) остаётся помехой.
 * Значения совпадают с D20Roll.ADV_MODE и CONFIG.DH.ACTIONS.advantageState системы (config.roll.advantage).
 */

/** Тип броска заклинания в системе Daggerheart (config.roll.type). */
export const SPELL_ROLL_TYPE = 'spellcast';

export const ADVANTAGE = Object.freeze({ DISADVANTAGE: -1, NORMAL: 0, ADVANTAGE: 1 });

/** Приводит значение config.roll.advantage (число или объект с type) к -1, 0 или 1. */
export function advantageValue(raw) {
    const n = Number(raw?.type ?? raw);
    if (!Number.isFinite(n) || n === 0) return ADVANTAGE.NORMAL;
    return n > 0 ? ADVANTAGE.ADVANTAGE : ADVANTAGE.DISADVANTAGE;
}

/** Состояние броска после того, как к нему добавлена помеха. */
export const withDisadvantage = raw => (advantageValue(raw) === ADVANTAGE.ADVANTAGE ? ADVANTAGE.NORMAL : ADVANTAGE.DISADVANTAGE);

/**
 * Нужно ли поставить помеху на этот бросок.
 * @param {object} input
 * @param {string|null|undefined} input.rollType config.roll.type броска
 * @param {string|null|undefined} input.element id Элемента персонажа
 * @param {Record<string, number>} input.resources Ресурс сцены по Элементам
 * @param {number|object} [input.advantage] текущее состояние броска (config.roll.advantage)
 * @param {boolean} [input.enabled] включена ли настройка модуля
 * @returns {{ applies: false, reason: string } | { applies: true, element: string, advantage: number,
 *           before: number, cancelsAdvantage: boolean, alreadyDisadvantage: boolean }}
 */
export function planSpellDisadvantage({ rollType, element, resources = {}, advantage = 0, enabled = true } = {}) {
    if (!enabled) return { applies: false, reason: 'disabled' };
    if (rollType !== SPELL_ROLL_TYPE) return { applies: false, reason: 'notSpell' };
    if (!element) return { applies: false, reason: 'noElement' };
    if (!resources || !(element in resources)) return { applies: false, reason: 'unknownElement' };
    if (!(Number(resources[element]) <= 0)) return { applies: false, reason: 'hasResource' };

    const before = advantageValue(advantage);
    return {
        applies: true,
        element,
        before,
        advantage: withDisadvantage(before),
        cancelsAdvantage: before === ADVANTAGE.ADVANTAGE,
        alreadyDisadvantage: before === ADVANTAGE.DISADVANTAGE
    };
}
