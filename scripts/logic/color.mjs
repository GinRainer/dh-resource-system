/**
 * Чистая логика цвета Элементов: приведение цвета домена к строке и цвет рун круглого виджета.
 * Не зависит от Foundry, поэтому проверяется обычными тестами (node --test).
 *
 * Цвет домена приходит в трёх видах: строкой «#rrggbb» (домены системы), объектом foundry.utils.Color
 * (цвет homebrew-домена: поле ColorField системы отдаёт не строку, а наследника Number, у которого
 * toString даёт «#rrggbb») и, на всякий случай, числом 0xRRGGBB. Всё это разбирается здесь.
 */

/** Цвет рун, если цвет Элемента не разобрать. */
export const FALLBACK_RUNE_COLOR = '#b9bccc';

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

/**
 * Разбирает цвет в [r, g, b] (0…255). Понимает «#rgb», «#rrggbb», «#rrggbbaa» (прозрачность отбрасывается),
 * объект с toString вида «#rrggbb» (foundry.utils.Color) и целое число 0xRRGGBB. Остальное даёт null.
 */
export function parseHex(color) {
    let text = color;
    if (typeof color === 'number') {
        text = Number.isInteger(color) && color >= 0 && color <= 0xffffff ? `#${color.toString(16).padStart(6, '0')}` : '';
    } else if (color && typeof color === 'object') {
        text = String(color);
    }
    const match = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(typeof text === 'string' ? text.trim() : '');
    if (!match) return null;
    const hex = match[1].length === 3 ? [...match[1]].map(c => c + c).join('') : match[1].slice(0, 6);
    return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
}

/**
 * Цвет домена как строка для CSS. Цвета, которые разбираются (в том числе объект Color и число), приводятся к
 * «#rrggbb»; любая другая непустая строка (например, «rgb(…)» или «var(--x)») остаётся как есть; иначе fallback.
 */
export function toCssColor(value, fallback = '#555555') {
    const rgb = parseHex(value);
    if (rgb) return `#${rgb.map(v => v.toString(16).padStart(2, '0')).join('')}`;
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
    return fallback;
}

function rgbToHsl([r, g, b]) {
    const [rn, gn, bn] = [r, g, b].map(v => v / 255);
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return { h: 0, s: 0, l };
    const s = d / (1 - Math.abs(2 * l - 1));
    let h;
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    return { h: (h * 60 + 360) % 360, s, l };
}

function hslToHex({ h, s, l }) {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    const [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h / 60) % 6];
    return `#${[r, g, b].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Цвет рун и линий круга по цвету Элемента: тот же оттенок и насыщенность, но светлота зажата в рамки,
 * чтобы руны читались на тёмной подложке (тёмный домен светлеет, почти белый не выцветает в белый).
 * Серый цвет остаётся серым: насыщенность не добавляется.
 * Если цвет не разобрать, возвращается fallback (null означает «не задавать»: тогда CSS возьмёт цвет сам).
 */
export function runeColor(color, { min = 0.62, max = 0.8, fallback = FALLBACK_RUNE_COLOR } = {}) {
    const rgb = parseHex(color);
    if (!rgb) return fallback;
    const { h, s, l } = rgbToHsl(rgb);
    return hslToHex({ h, s, l: clamp(l, min, max) });
}
