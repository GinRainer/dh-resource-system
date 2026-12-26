/**
 * Чистая логика базового Ресурса Элементов и кнопок «добрать Ресурс». Ключи — записи DEFAULT_ELEMENTS.
 */
const int = v => Math.max(0, Math.trunc(Number(v) || 0));

/** Кость, которую нужно бросить для базы, или null. */
export const baseDie = (key, dice = {}) => (key === 'ice' ? dice.ice : key === 'cosmos' ? dice.fate : null) ?? null;

/** Кость по Рангу из списка «1d4, 1d6, 1d8, 1d12»: Ранг 1 берёт первую; одна кость действует на всех Рангах. */
export function tierDie(list, tier = 1) {
    const dice = String(list ?? '').split(',').map(d => d.trim()).filter(Boolean);
    return dice.length ? dice[Math.min(Math.max(1, int(tier)), dice.length) - 1] : null;
}

/** Свойства карт «Фундамент»: обычный работает из хранилища, «всегда» — где бы карта ни лежала. */
export const FOUNDATION_KEYS = Object.freeze({
    vault: 'flags.dh-resource-system.foundation',
    always: 'flags.dh-resource-system.foundationAlways'
});

/** id активных Фундаментов. cards: [{ id, inVault, keys }], keys — ключи включённых изменений карты. */
export const activeFoundations = cards =>
    (cards ?? [])
        .filter(c => c.keys.includes(FOUNDATION_KEYS.always) || (c.inVault && c.keys.includes(FOUNDATION_KEYS.vault)))
        .map(c => c.id);

const BASES = {
    ice: s => int(s.roll),
    cosmos: s => int(s.level) + int(s.roll),
    earth: s => int(s.environmentTier),
    blood: s => int(s.hpMax),
    spirit: s => int(s.stressMax),
    light: s => int(s.hope),
    darkness: s => Math.max(0, ...(s.experiences ?? []).map(int))
};

/** База по характеристикам персонажа; null — у Элемента нет формулы (берётся Нейтральная Сцена). */
export const elementBase = (key, stats = {}) => (BASES[key] ? BASES[key](stats) : null);

/**
 * Кнопки добора. cost: hope | stress | hp | null. ask: что спросить у игрока ('tier' | 'amount').
 */
export const BOOSTS = Object.freeze({
    ice: { cost: 'stress', die: 'ice' },
    earth: { cost: 'hope' },
    air: { cost: null, ask: 'amount', countdown: true },
    blood: { cost: 'hp' },
    spirit: { cost: 'hope', ask: 'tier' },
    life: { cost: 'hope', ask: 'tier' },
    death: { cost: 'hope', ask: 'tier' },
    flesh: { cost: 'hp' },
    light: { cost: null, limited: true },
    darkness: { cost: 'hope', needsFear: true },
    space: { cost: null },
    time: { cost: null }
});

/**
 * Проверяет условия и считает прибавку.
 * @returns {{ ok: true, gain: number, cost: string|null } | { ok: false, reason: string }}
 */
export function planBoost(key, stats = {}, { amount = 0, roll = 0 } = {}) {
    const boost = BOOSTS[key];
    if (!boost) return { ok: false, reason: 'noBoost' };
    if (boost.cost === 'hope' && int(stats.hope) < 1) return { ok: false, reason: 'noHope' };
    if (boost.cost === 'hp' && int(stats.hp) >= int(stats.hpMax)) return { ok: false, reason: 'noHp' };
    // fear === null: прочитать Страх не удалось, условие остаётся на совести стола.
    if (boost.needsFear && stats.fear !== null && stats.fear !== undefined && int(stats.fear) <= int(stats.level)) {
        return { ok: false, reason: 'lowFear' };
    }
    if (boost.limited && int(stats.uses) >= int(stats.proficiency)) return { ok: false, reason: 'noUses' };

    let gain = 1;
    if (boost.countdown && stats.running) return { ok: false, reason: 'busy' };
    if (key === 'earth') gain = (stats.foundations ?? []).length;
    else if (boost.die) gain = int(roll);
    else if (boost.ask) gain = int(amount);
    // Отмеченные Раны считаются вместе с только что отмеченной.
    else if (key === 'blood') gain = int(stats.hp) + 1;
    else if (key === 'flesh') gain = int(stats.fleshCards);
    else if (key === 'light') gain = int(stats.hope);
    if (gain <= 0) return { ok: false, reason: 'noGain' };
    return { ok: true, gain, cost: boost.cost };
}
