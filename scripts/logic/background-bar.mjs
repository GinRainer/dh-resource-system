/**
 * Чистая логика полосы Магического Фона над трекером Страха: состояния Фона, что показывать, вязь рун.
 * Не зависит от Foundry, поэтому проверяется обычными тестами (node --test).
 */
import { RUNE_PATHS } from './orb.mjs';

/** Сколько рун в одной строке вязи. */
export const RUNE_COUNT = 18;

/** Состояния по умолчанию: с какого процента капа (from) какой текст. Ключи записаны целиком для теста локализации. */
export const DEFAULT_STATES = Object.freeze([
    { from: 0, key: 'DHRES.BackgroundBar.state.calm' },
    { from: 1, key: 'DHRES.BackgroundBar.state.echo' },
    { from: 25, key: 'DHRES.BackgroundBar.state.waking' },
    { from: 50, key: 'DHRES.BackgroundBar.state.thick' },
    { from: 75, key: 'DHRES.BackgroundBar.state.edge' },
    { from: 90, key: 'DHRES.BackgroundBar.state.tearing' }
]);

const count = value => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
};

/** Свои состояния из настройки: «0: Тихо; 50: Гудит». Непонятные части пропускаются. */
export function parseStates(text) {
    if (typeof text !== 'string') return [];
    return text
        .split(/[;\n]/)
        .map(part => /^\s*(\d{1,3})\s*%?\s*:\s*(\S.*?)\s*$/.exec(part))
        .filter(Boolean)
        .map(match => ({ from: Math.min(100, Number(match[1])), text: match[2] }))
        .sort((a, b) => a.from - b.from);
}

/** Действующее состояние: последнее, чей порог достигнут. Сравнение целочисленное, без округления. */
export function stateFor(states, value, cap) {
    return states.reduce((found, state) => (value * 100 >= state.from * cap ? state : found), states[0]);
}

/**
 * Всё, что показывает полоса.
 * @param {{ background: {value:number, cap:number}, instability: number }} state состояние сцены
 * @param {{ states: {from:number, text:string}[], seesNumbers?: boolean }} options
 */
export function buildBarView(state, { states, seesNumbers = false }) {
    const cap = Math.max(1, count(state?.background?.cap));
    const value = Math.min(count(state?.background?.value), cap);
    const ratio = value / cap;
    return {
        percent: Math.round(ratio * 1000) / 10,
        text: stateFor(states, value, cap)?.text ?? '',
        numbers: seesNumbers ? `${value} / ${cap}` : '',
        instability: count(state?.instability),
        tone: ratio >= 0.75 ? 'high' : ratio >= 0.5 ? 'mid' : 'low',
        runes: Array.from({ length: RUNE_COUNT }, (_, i) => value > 0 && (i + 0.5) / RUNE_COUNT <= ratio),
        /** Боковые печати: левая просыпается с первой единицей Фона, правая на самой грани. */
        caps: [value > 0, ratio >= 0.9],
        breath: Math.round((5.5 - 3.5 * ratio) * 10) / 10
    };
}

const rune = (index, className) =>
    `<svg class="${className}" viewBox="-5 -6 10 12" aria-hidden="true"><path d="${RUNE_PATHS[index % RUNE_PATHS.length]}"/></svg>`;

/** Две переплетённые нити: путь растягивается по ширине полосы, толщина линии не меняется. */
function weave() {
    const wave = sign => {
        let d = 'M0 7';
        for (let i = 0; i < RUNE_COUNT; i++) d += ` q5 ${(i % 2 ? -sign : sign) * 9} 10 0`;
        return `<path d="${d}" vector-effect="non-scaling-stroke"/>`;
    };
    return `<svg viewBox="0 0 ${RUNE_COUNT * 10} 14" preserveAspectRatio="none" aria-hidden="true">${wave(1)}${wave(-1)}</svg>`;
}

function band(edge, offset) {
    const runes = Array.from({ length: RUNE_COUNT }, (_, i) => rune(i + offset, 'dhres-bg-rune')).join('');
    return `<div class="dhres-bg-band is-${edge}">
        <div class="dhres-bg-weave">${weave()}</div>
        <div class="dhres-bg-weave is-lit">${weave()}</div>
        <div class="dhres-bg-runes">${runes}</div>
    </div>`;
}

/** Разметка строится один раз; дальше меняются только классы, тексты и переменные CSS, чтобы переходы были плавными. */
export function barMarkup() {
    return `${band('top', 0)}
    <div class="dhres-bg-row">
        <button type="button" class="dhres-bg-step" data-step="-1">−</button>
        ${rune(6, 'dhres-bg-cap')}
        <div class="dhres-bg-track">
            <div class="dhres-bg-fill"></div>
            <span class="dhres-bg-mark" data-at="50" style="left:50%"></span>
            <span class="dhres-bg-mark" data-at="75" style="left:75%"></span>
            <span class="dhres-bg-text"></span>
            <span class="dhres-bg-numbers"></span>
        </div>
        <div class="dhres-bg-instability"><strong></strong></div>
        ${rune(23, 'dhres-bg-cap')}
        <button type="button" class="dhres-bg-step" data-step="1">+</button>
    </div>
    ${band('bottom', 9)}
    <button type="button" class="dhres-bg-split"><i class="fa-solid fa-link-slash"></i></button>`;
}
