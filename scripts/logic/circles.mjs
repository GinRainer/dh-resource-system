/** Круги Сил: чистая логика без Foundry. choices — массив по Кругам (setFlag заменяет массивы целиком). */
export const CIRCLES_FLAG = 'circles';
export const MAX_CIRCLE = 3;

export const CIRCLE_OPTIONS = Object.freeze([
    ['domain', 'card'],
    ['potential', 'heritage'],
    ['vessel', 'power'],
    ['cards', 'secret']
]);

/** Варианты, которые модуль выдаёт сам; остальные пока только записываются. */
export const OPTION_EFFECTS = Object.freeze({
    vessel: { key: 'flags.dh-resource-system.vesselBonus', value: 1 },
    power: { key: 'flags.dh-resource-system.powerBonus', value: 2 }
});

const clampRank = value => Math.min(MAX_CIRCLE, Math.max(0, Math.trunc(Number(value) || 0)));

export function normalizeCircles(raw) {
    const rank = clampRank(raw?.rank);
    const choices = CIRCLE_OPTIONS.map((options, circle) =>
        circle <= rank && options.includes(raw?.choices?.[circle]) ? raw.choices[circle] : null
    );
    return { rank, choices, cardTaken: choices[0] !== null && Boolean(raw?.cardTaken) };
}

/** Круги, на которых игрок ещё не сделал выбор. */
export const pendingCircles = state =>
    state.choices.map((choice, circle) => (circle <= state.rank && !choice ? circle : null)).filter(c => c !== null);

/** Смена Круга: выборы выше нового Круга пропадают. */
export const setRank = (state, rank) => normalizeCircles({ ...state, rank: clampRank(rank) });

export function choose(state, circle, option) {
    if (!pendingCircles(state).includes(circle) || !CIRCLE_OPTIONS[circle].includes(option)) return null;
    const choices = [...state.choices];
    choices[circle] = option;
    return { ...state, choices };
}

export function clearChoice(state, circle) {
    const choices = [...state.choices];
    choices[circle] = null;
    return normalizeCircles({ ...state, choices });
}

/**
 * Какие домены должны быть у класса. added — домен, который раньше дописал модуль.
 * Возвращает null, если менять нечего. Свои домены класса не убираются никогда.
 */
export function planDomains(current, added, element) {
    const own = current.filter(domain => domain !== added);
    const next = element && !own.includes(element) ? element : null;
    if ((added ?? null) === next && (!next || current.includes(next))) return null;
    return { domains: next ? [...own, next] : own, added: next };
}
