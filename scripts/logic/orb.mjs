/**
 * Чистая геометрия круглого виджета Ресурса: руны, декор магического круга и кольца Фокуса и Сосуда.
 * Не зависит от Foundry, поэтому проверяется обычными тестами (node --test).
 *
 * Все размеры в единицах SVG: viewBox виджета равен -112 -112 224 224, центр круга в (0, 0), 1 единица = 1 px.
 * Углы отсчитываются по часовой стрелке от «12 часов».
 *
 * Слои (от центра наружу):
 *   ядро с числом (HTML, радиус 32) → внутреннее кольцо рун и гексаграмма → внешнее кольцо рун (за него
 *   виджет перетаскивается) → тонкое кольцо Магического Фона (только у тех, кто «видит весь Фон»)
 *   → при Ctrl+ЛКМ кольцо Фокуса → кольцо Сосуда.
 */

export { FALLBACK_RUNE_COLOR, parseHex, runeColor, toCssColor } from './color.mjs';

export const ORB = Object.freeze({
    /** Сторона квадрата виджета, px. Должна совпадать с --dhres-orb-box в styles/panel.css. */
    BOX: 224,
    /** Радиус основного круга (внешний край кольца рун). */
    RADIUS: 56,
    /** Радиусы колец Фокуса и Сосуда (без кольца Фона). */
    RING_RADII: Object.freeze({ power: 69, vessel: 90 }),
    /** Радиус тонкого кольца Магического Фона: вплотную к кругу. */
    BACKGROUND_RADIUS: 64.5,
    /** Половина толщины дорожки кольца Фона и длина зарубки-отметки в каждую сторону от центра дорожки. */
    BACKGROUND_HALF: 3,
    BACKGROUND_MARK: 4.5,
    /** На сколько кольца Фокуса и Сосуда отодвигаются наружу, когда есть кольцо Фона. */
    BACKGROUND_SHIFT: 8,
    /** Толщина дорожки кольца и отступ его направляющих линий от центра дорожки. */
    RING_GUIDE: 6.5,
    /** Сколько делений максимум рисуется на кольце; больше сжимается пропорционально. */
    MAX_UNITS: 16,
    /** Разрыв кольца под подпись, градусы. */
    GAP_DEG: 44,
    /** Просвет между соседними делениями, градусы. */
    SPACING_DEG: 3
});

/** Сколько px можно «выдвинуть» квадрат виджета за край экрана: за краем остаётся только прозрачное поле. */
export const ORB_PAD = (ORB.BOX - ORB.RADIUS * 2) / 2;

/** Периоды вращения колец рун, секунды. Должны совпадать с --dhres-spin-slow и --dhres-spin-reverse в CSS. */
export const SPIN_PERIODS = Object.freeze({ slow: 140, reverse: 90 });

/**
 * Руны старшего футарка, нарисованные линиями в рамке x -4…4, y -5…5 (верх руны смотрит наружу круга).
 * Свои контуры, а не символы Unicode: у части систем нет шрифта с рунами, и вместо них появились бы квадратики.
 */
export const RUNE_PATHS = Object.freeze([
    'M0 5V-5M0 -2L4 -5M0 1L4 -2', // ᚠ
    'M-3 5V-5L3 -1V5', // ᚢ
    'M0 5V-5M0 -3L3.5 0L0 3', // ᚦ
    'M0 5V-5M0 -5L3.5 -2M0 -1L3.5 2', // ᚨ
    'M0 5V-5L3.5 -2.5L0 0L3.5 5', // ᚱ
    'M3.5 -4L-1 0L3.5 4', // ᚲ
    'M-3.5 -5L3.5 5M3.5 -5L-3.5 5', // ᚷ
    'M0 5V-5L3.5 -2.5L0 0', // ᚹ
    'M-3 5V-5M3 5V-5M-3 -1.5L3 1.5', // ᚺ
    'M0 5V-5M-3 -2L3 2', // ᚾ
    'M0 5V-5', // ᛁ
    'M-1.5 -5L-3.5 -2.5L-1.5 0M1.5 0L3.5 2.5L1.5 5', // ᛃ
    'M0 5V-5M0 -5L-3 -2M0 5L3 2', // ᛇ
    'M-2 5V-5L3 -2.5L-2 0M-2 0L3 2.5L-2 5', // ᛈ
    'M0 5V0M-4 -5L0 0L4 -5', // ᛉ
    'M2 -5L-2 -1.5L2 1.5L-2 5', // ᛊ
    'M0 5V-5M-3.5 -2L0 -5L3.5 -2', // ᛏ
    'M-2 5V-5L2 -2.5L-2 0L2 2.5L-2 5', // ᛒ
    'M-3 5V-5L0 -1L3 -5V5', // ᛖ
    'M-3 5V-5M3 5V-5M-3 -5L3 1M3 -5L-3 1', // ᛗ
    'M0 5V-5M0 -5L3.5 -2', // ᛚ
    'M0 -5L4 0L0 5L-4 0Z', // ᛜ
    'M-3.5 -5V5L3.5 -5V5Z', // ᛞ
    'M0 -5L3.5 -1.5L0 2L-3.5 -1.5ZM-3.5 5L0 2L3.5 5' // ᛟ
]);

const round2 = n => Math.round(n * 100) / 100 || 0;
const count = value => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
};

/** Точка на окружности: угол по часовой стрелке от «12 часов». */
export function polar(radius, degrees) {
    const rad = (degrees * Math.PI) / 180;
    return { x: round2(radius * Math.sin(rad)), y: round2(-radius * Math.cos(rad)) };
}

/** Дуга окружности от угла from до угла to (по часовой стрелке) в виде пути SVG. */
export function arcPath(radius, from, to) {
    const start = polar(radius, from);
    const end = polar(radius, to);
    const large = to - from > 180 ? 1 : 0;
    return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${large} 1 ${end.x} ${end.y}`;
}

/**
 * Кольцо рун: `number` рун по окружности радиуса `radius`, верх каждой смотрит наружу.
 * offset сдвигает начало в списке рун, чтобы соседние кольца не повторяли друг друга.
 * @returns {{ d: string, transform: string }[]}
 */
export function runeRing({ number, radius, scale = 1, offset = 0 }) {
    const total = count(number);
    return Array.from({ length: total }, (_, index) => ({
        d: RUNE_PATHS[(offset + index) % RUNE_PATHS.length],
        transform: `rotate(${round2((index * 360) / total)}) translate(0 ${-radius}) scale(${scale})`
    }));
}

/** Статичный декор круга: два кольца рун и гексаграмма. Считается один раз. */
export function buildOrbArt() {
    const triangle = shift => [0, 120, 240].map(angle => polar(40, angle + shift)).map(p => `${p.x},${p.y}`).join(' ');
    return {
        outerRunes: runeRing({ number: 24, radius: 49, scale: 0.85 }),
        innerRunes: runeRing({ number: 12, radius: 35.5, scale: 0.5, offset: 7 }),
        triangles: [triangle(0), triangle(60)],
        nodes: [0, 60, 120, 180, 240, 300].map(angle => {
            const p = polar(40, angle);
            return { cx: p.x, cy: p.y };
        })
    };
}

/**
 * Сдвиг начала анимации вращения, секунды: после перерисовки виджета (а она идёт при любом изменении сцены
 * и персонажа) руны продолжают вращение с того же угла, а не прыгают в начало.
 */
export const spinPhase = (period, nowMs = Date.now()) => round2((nowMs / 1000) % period);

/**
 * Состояния делений кольца: 'on' (светится), 'off' (погашено), 'over' (перегрузка, сверх вместимости).
 * Деления идут по часовой стрелке: сначала `on`, потом `off`, потом `over`.
 * Если делений больше limit, кольцо сжимается пропорционально (точные числа есть в подписи кольца).
 * @param {{ max: number, on?: number, over?: number, limit?: number }} input
 * @returns {('on'|'off'|'over')[]}
 */
export function ringStates({ max, on = 0, over = 0, limit = ORB.MAX_UNITS }) {
    const capacity = count(max);
    const lit = Math.min(count(on), capacity);
    const extra = count(over);
    const total = capacity + extra;
    if (total === 0) return [];

    let capBins = capacity;
    let litBins = lit;
    let overBins = extra;
    if (total > limit) {
        const scale = limit / total;
        overBins = extra > 0 ? Math.max(1, Math.round(extra * scale)) : 0;
        capBins = capacity > 0 ? Math.min(Math.max(1, Math.round(capacity * scale)), limit - overBins) : 0;
        if (lit <= 0) litBins = 0;
        else if (lit >= capacity) litBins = capBins;
        else litBins = Math.min(Math.max(1, Math.round(lit * scale)), Math.max(1, capBins - 1));
    }
    return [
        ...Array(litBins).fill('on'),
        ...Array(Math.max(0, capBins - litBins)).fill('off'),
        ...Array(overBins).fill('over')
    ];
}

/**
 * Геометрия одного кольца: дуги-деления, направляющие линии и место подписи.
 * Кольцо разомкнуто: разрыв (gap) под подпись стоит сверху (top) или снизу (bottom).
 * @returns {{ radius: number, guideOuter: number, guideInner: number, badgeY: number,
 *             segments: { state: string, d: string }[] }}
 */
export function buildRing({ radius, states, gap = 'top', gapDeg = ORB.GAP_DEG, spacing = ORB.SPACING_DEG }) {
    const total = states.length;
    const start = (gap === 'bottom' ? 180 : 0) + gapDeg / 2;
    const step = total ? (360 - gapDeg) / total : 0;
    const pad = Math.min(spacing, step * 0.5) / 2;
    return {
        radius,
        guideOuter: radius + ORB.RING_GUIDE,
        guideInner: radius - ORB.RING_GUIDE,
        badgeY: gap === 'bottom' ? radius : -radius,
        segments: states.map((state, index) => ({
            state,
            d: arcPath(radius, start + index * step + pad, start + (index + 1) * step - pad)
        }))
    };
}

/**
 * Два кольца, которые выходят из круга по Ctrl+ЛКМ.
 *   power  — Фокус: светятся деления «осталось», погашены потраченные. Разрыв сверху.
 *   vessel — Сосуд: светятся деления «занято эффектами», погашены свободные, красным идёт перегрузка. Разрыв снизу.
 * now и max — числа для подписи («осталось / максимум» и «занято / показатель»), over — перегрузка Сосуда.
 * shift отодвигает оба кольца наружу (ORB.BACKGROUND_SHIFT), когда внутри них стоит кольцо Фона.
 * @param {{ power?: { max: number, free: number }, vessel?: { max: number, load: number } }} magic
 */
export function buildOrbRings({ power, vessel } = {}, { limit = ORB.MAX_UNITS, shift = 0 } = {}) {
    const powerMax = count(power?.max);
    const powerFree = Math.min(count(power?.free), powerMax);
    const vesselMax = count(vessel?.max);
    const vesselLoad = count(vessel?.load);
    const over = Math.max(0, vesselLoad - vesselMax);

    return [
        {
            kind: 'power',
            now: powerFree,
            max: powerMax,
            over: 0,
            ...buildRing({
                radius: ORB.RING_RADII.power + shift,
                states: ringStates({ max: powerMax, on: powerFree, limit }),
                gap: 'top'
            })
        },
        {
            kind: 'vessel',
            now: vesselLoad,
            max: vesselMax,
            over,
            ...buildRing({
                radius: ORB.RING_RADII.vessel + shift,
                states: ringStates({ max: vesselMax, on: Math.min(vesselLoad, vesselMax), over, limit }),
                gap: 'bottom'
            })
        }
    ];
}

/**
 * Тонкое кольцо Магического Фона вплотную к кругу (его видят игроки с флагом «видит весь Фон»).
 * Заполняется по часовой стрелке от «12 часов»: доля заполнения равна Фон / кап. Зарубки стоят на отметках
 * уведомлений о Фоне (marks, проценты); достигнутая отметка помечается reached.
 * @param {{ value: number, cap: number, marks?: number[] }} input
 * @returns {{ radius: number, value: number, cap: number, percent: number, fill: string,
 *             marks: { percent: number, reached: boolean, d: string }[] }}
 */
export function buildBackgroundRing({ value, cap, marks = [] } = {}) {
    const radius = ORB.BACKGROUND_RADIUS;
    const capacity = Math.max(1, count(cap));
    const current = Math.min(count(value), capacity);
    const sweep = Math.min(359.9, (current / capacity) * 360);
    const percents = [...new Set((marks ?? []).map(Number).filter(n => Number.isFinite(n) && n >= 1 && n <= 99))].sort((a, b) => a - b);
    return {
        radius,
        value: current,
        cap: capacity,
        percent: Math.round((current * 100) / capacity),
        fill: current > 0 ? arcPath(radius, 0, sweep) : '',
        marks: percents.map(percent => {
            const inner = polar(radius - ORB.BACKGROUND_MARK, percent * 3.6);
            const outer = polar(radius + ORB.BACKGROUND_MARK, percent * 3.6);
            return {
                percent,
                reached: current * 100 >= percent * capacity,
                d: `M ${inner.x} ${inner.y} L ${outer.x} ${outer.y}`
            };
        })
    };
}
