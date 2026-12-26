/**
 * 0.11.0: круглый виджет Ресурса в виде магического круга. Геометрия (руны, кольца Фокуса и Сосуда)
 * проверяется напрямую, связка разметки, скрипта и CSS чтением файлов.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    ORB,
    ORB_PAD,
    SPIN_PERIODS,
    RUNE_PATHS,
    polar,
    arcPath,
    runeRing,
    buildOrbArt,
    spinPhase,
    ringStates,
    buildRing,
    buildOrbRings,
    buildBackgroundRing,
    parseHex,
    runeColor,
    FALLBACK_RUNE_COLOR
} from '../scripts/logic/orb.mjs';
import { toCssColor } from '../scripts/logic/color.mjs';

const root = new URL('..', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf-8');
const readJson = path => JSON.parse(read(path));
const flatten = (obj, prefix = '') =>
    Object.entries(obj).flatMap(([key, value]) =>
        value && typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [`${prefix}${key}`]
    );

const angleOf = ({ x, y }) => ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;

/** Начало и конец дуги из пути «M x y A r r 0 large 1 x y». */
function arcEnds(d) {
    const [, x1, y1, , , , , , , x2, y2] = d.split(' '); // M x y A r r 0 large 1 x y
    return { start: { x: Number(x1), y: Number(y1) }, end: { x: Number(x2), y: Number(y2) } };
}

/* ---------- руны и декор ---------- */

test('руны: 24 непустых контура, каждый лежит в рамке x -4…4, y -5…5 и не совпадает с соседним', () => {
    assert.equal(RUNE_PATHS.length, 24);
    for (const [index, path] of RUNE_PATHS.entries()) {
        assert.match(path, /^M/, `руна ${index}`);
        const numbers = path.match(/-?\d+(?:\.\d+)?/g).map(Number);
        assert.ok(numbers.every(n => Math.abs(n) <= 5), `руна ${index} выходит за рамку`);
        if (index) assert.notEqual(path, RUNE_PATHS[index - 1]);
    }
});

test('точка на окружности: углы по часовой стрелке от «12 часов»', () => {
    assert.deepEqual(polar(10, 0), { x: 0, y: -10 });
    assert.deepEqual(polar(10, 90), { x: 10, y: 0 });
    assert.deepEqual(polar(10, 180), { x: 0, y: 10 });
    assert.deepEqual(polar(10, 270), { x: -10, y: 0 });
});

test('дуга: путь по часовой стрелке, флаг большой дуги только за 180 градусов', () => {
    assert.equal(arcPath(10, 0, 90), 'M 0 -10 A 10 10 0 0 1 10 0');
    assert.match(arcPath(10, 0, 270), /^M 0 -10 A 10 10 0 1 1 /);
    assert.match(arcPath(10, 20, 201), / 0 1 1 /, 'дуга больше 180° уже большая');
    assert.match(arcPath(10, 20, 199), / 0 0 1 /, 'дуга меньше 180° маленькая');
});

test('кольцо рун: руны равномерно по кругу, верх наружу, offset сдвигает набор рун', () => {
    const ring = runeRing({ number: 4, radius: 20, scale: 0.5 });
    assert.equal(ring.length, 4);
    assert.deepEqual(
        ring.map(rune => rune.transform),
        [0, 90, 180, 270].map(angle => `rotate(${angle}) translate(0 -20) scale(0.5)`)
    );
    assert.equal(ring[0].d, RUNE_PATHS[0]);
    assert.equal(runeRing({ number: 2, radius: 5, offset: 3 })[0].d, RUNE_PATHS[3]);
    assert.equal(runeRing({ number: 2, radius: 5, offset: 23 })[1].d, RUNE_PATHS[0], 'набор рун замыкается');
    assert.deepEqual(runeRing({ number: 0, radius: 5 }), []);
    assert.deepEqual(runeRing({ number: 'x', radius: 5 }), []);
});

test('декор круга: 24 внешние и 12 внутренних рун, две гексаграммные треугольника, шесть узлов на радиусе 40', () => {
    const art = buildOrbArt();
    assert.equal(art.outerRunes.length, 24);
    assert.equal(art.innerRunes.length, 12);
    assert.equal(art.triangles.length, 2);
    for (const triangle of art.triangles) assert.equal(triangle.split(' ').length, 3);
    assert.equal(art.nodes.length, 6);
    for (const node of art.nodes) assert.ok(Math.abs(Math.hypot(node.cx, node.cy) - 40) < 0.05);
    // внешнее кольцо рун целиком внутри радиуса круга (внешняя линия на 55, руны центром на 49 высотой 8,5)
    assert.ok(49 + 5 * 0.85 < ORB.RADIUS);
});

test('фаза вращения: по часам, в пределах периода, непрерывна между перерисовками', () => {
    assert.equal(spinPhase(140, 0), 0);
    assert.equal(spinPhase(140, 10_000), 10);
    assert.equal(spinPhase(140, 150_000), 10);
    const a = spinPhase(SPIN_PERIODS.reverse, 12_340);
    const b = spinPhase(SPIN_PERIODS.reverse, 12_340 + 500);
    assert.ok(Math.abs(b - a - 0.5) < 0.011);
    for (const now of [0, 1, 99_999, 123_456_789]) {
        for (const period of Object.values(SPIN_PERIODS)) {
            const phase = spinPhase(period, now);
            assert.ok(phase >= 0 && phase < period);
        }
    }
});

/* ---------- деления колец ---------- */

test('деления: сначала светятся, потом погашены, потом перегрузка', () => {
    assert.deepEqual(ringStates({ max: 3, on: 2 }), ['on', 'on', 'off']);
    assert.deepEqual(ringStates({ max: 3, on: 0 }), ['off', 'off', 'off']);
    assert.deepEqual(ringStates({ max: 3, on: 3 }), ['on', 'on', 'on']);
    assert.deepEqual(ringStates({ max: 2, on: 2, over: 1 }), ['on', 'on', 'over']);
    assert.deepEqual(ringStates({ max: 0, on: 0, over: 2 }), ['over', 'over']);
});

test('деления: пустое кольцо без делений, мусор и «светится больше максимума» не ломают расчёт', () => {
    assert.deepEqual(ringStates({ max: 0 }), []);
    assert.deepEqual(ringStates({ max: -2, on: 5 }), []);
    assert.deepEqual(ringStates({ max: 'x', on: 'y' }), []);
    assert.deepEqual(ringStates({ max: 2, on: 9 }), ['on', 'on']);
});

test('деления: длинное кольцо сжимается до лимита, но светлая часть остаётся видимой и неполной', () => {
    const half = ringStates({ max: 30, on: 15, limit: 12 });
    assert.equal(half.length, 12);
    assert.equal(half.filter(state => state === 'on').length, 6);

    const nearlyFull = ringStates({ max: 30, on: 29, limit: 12 });
    assert.equal(nearlyFull.filter(state => state === 'off').length >= 1, true, 'почти полное кольцо не выглядит полным');
    const nearlyEmpty = ringStates({ max: 30, on: 1, limit: 12 });
    assert.equal(nearlyEmpty.filter(state => state === 'on').length, 1, 'единица на длинном кольце не исчезает');

    assert.equal(ringStates({ max: 30, on: 30, limit: 12 }).every(state => state === 'on'), true);
    assert.equal(ringStates({ max: 30, on: 0, limit: 12 }).every(state => state === 'off'), true);

    const overloaded = ringStates({ max: 20, on: 20, over: 10, limit: 12 });
    assert.equal(overloaded.length <= 12, true);
    assert.equal(overloaded.at(-1), 'over');
    assert.equal(overloaded[0], 'on');
});

/* ---------- геометрия кольца ---------- */

test('кольцо: разрыв сверху — деления идут от 22° до 338°, подпись на 12 часах', () => {
    const ring = buildRing({ radius: 69, states: ['on', 'on', 'off', 'off'], gap: 'top' });
    assert.equal(ring.segments.length, 4);
    const first = arcEnds(ring.segments[0].d);
    const last = arcEnds(ring.segments.at(-1).d);
    // деление начинается чуть дальше разрыва (22° плюс половина просвета) и кончается не доходя до 338°
    assert.ok(angleOf(first.start) > 22 && angleOf(first.start) < 25);
    assert.ok(angleOf(last.end) < 338 && angleOf(last.end) > 335);
    assert.equal(ring.badgeY, -69);
    assert.equal(ring.guideOuter, 69 + ORB.RING_GUIDE);
    assert.equal(ring.guideInner, 69 - ORB.RING_GUIDE);
    assert.deepEqual(ring.segments.map(segment => segment.state), ['on', 'on', 'off', 'off']);
});

test('кольцо: разрыв снизу — между концом и началом кольца в 6 часов, подпись внизу', () => {
    const ring = buildRing({ radius: 90, states: ['on', 'off', 'off'], gap: 'bottom' });
    const first = arcEnds(ring.segments[0].d);
    const last = arcEnds(ring.segments.at(-1).d);
    assert.ok(angleOf(first.start) > 202 && angleOf(first.start) < 206);
    assert.ok(angleOf(last.end) > 155 && angleOf(last.end) < 158);
    assert.equal(ring.badgeY, 90);
    // ни одно деление не заходит в разрыв шириной 44° вокруг 180°
    for (const segment of ring.segments) {
        const { start, end } = arcEnds(segment.d);
        for (const point of [start, end]) {
            const angle = angleOf(point);
            assert.ok(angle < 158.5 || angle > 201.5, `точка ${angle}° в разрыве`);
        }
    }
});

test('кольцо: одно деление занимает почти весь круг (большая дуга), пустое кольцо без делений', () => {
    const single = buildRing({ radius: 69, states: ['on'], gap: 'top' });
    assert.equal(single.segments.length, 1);
    assert.match(single.segments[0].d, / 0 1 1 /);
    assert.deepEqual(buildRing({ radius: 69, states: [] }).segments, []);
});

test('кольца виджета: Фокус (светятся оставшиеся) и Сосуд (светятся занятые), подписи, порядок', () => {
    const [power, vessel] = buildOrbRings({
        power: { max: 4, free: 3 },
        vessel: { max: 3, load: 1 }
    });
    assert.deepEqual([power.kind, vessel.kind], ['power', 'vessel']);
    assert.deepEqual(power.segments.map(segment => segment.state), ['on', 'on', 'on', 'off']);
    assert.deepEqual([power.now, power.max, power.over], [3, 4, 0]);
    assert.deepEqual(vessel.segments.map(segment => segment.state), ['on', 'off', 'off']);
    assert.deepEqual([vessel.now, vessel.max, vessel.over], [1, 3, 0]);
    assert.equal(power.radius, ORB.RING_RADII.power);
    assert.equal(vessel.radius, ORB.RING_RADII.vessel);
    assert.ok(power.badgeY < 0 && vessel.badgeY > 0, 'подписи по разные стороны: сверху и снизу');
});

test('кольцо Сосуда: перегрузка красными делениями сверх показателя, число в подписи честное', () => {
    const [, vessel] = buildOrbRings({ power: { max: 2, free: 0 }, vessel: { max: 2, load: 5 } });
    assert.deepEqual(vessel.segments.map(segment => segment.state), ['on', 'on', 'over', 'over', 'over']);
    assert.deepEqual([vessel.now, vessel.max, vessel.over], [5, 2, 3]);
});

test('кольца виджета: Фокус исчерпан, нулевой Сосуд, пустые данные', () => {
    const [power, vessel] = buildOrbRings({ power: { max: 2, free: 0 }, vessel: { max: 0, load: 0 } });
    assert.deepEqual(power.segments.map(segment => segment.state), ['off', 'off']);
    assert.deepEqual(vessel.segments, []);
    const [emptyPower, emptyVessel] = buildOrbRings();
    assert.deepEqual([emptyPower.segments, emptyVessel.segments, emptyPower.now, emptyVessel.now], [[], [], 0, 0]);
    // осталось больше максимума (рассинхрон данных) не рисует лишних делений
    assert.equal(buildOrbRings({ power: { max: 2, free: 9 } })[0].now, 2);
});

test('геометрия: кольца не касаются круга и друг друга, всё помещается в квадрат виджета', () => {
    const { power, vessel } = ORB.RING_RADII;
    assert.ok(power - ORB.RING_GUIDE > ORB.RADIUS, 'кольцо Фокуса снаружи круга');
    assert.ok(vessel - ORB.RING_GUIDE > power + ORB.RING_GUIDE, 'кольцо Сосуда снаружи кольца Фокуса');
    assert.ok(vessel + ORB.RING_GUIDE < ORB.BOX / 2, 'внешняя линия Сосуда внутри квадрата');
    assert.equal(ORB_PAD, (ORB.BOX - ORB.RADIUS * 2) / 2);
});

/* ---------- разметка, скрипт и CSS ---------- */

const widgetHbs = read('templates/widget.hbs');
const widgetMjs = read('scripts/apps/widget.mjs');
const css = read('styles/panel.css');

test('CSS: размер квадрата и периоды вращения совпадают с logic/orb.mjs', () => {
    assert.ok(css.includes(`--dhres-orb-box: ${ORB.BOX}px;`));
    assert.ok(css.includes(`--dhres-spin-slow: ${SPIN_PERIODS.slow}s;`));
    assert.ok(css.includes(`--dhres-spin-reverse: ${SPIN_PERIODS.reverse}s;`));
    assert.ok(widgetHbs.includes('viewBox="-112 -112 224 224"'), 'viewBox вдвое от радиуса квадрата, центр в (0, 0)');
    assert.equal(ORB.BOX, 224);
});

test('разметка и скрипт: классы, на которые опирается скрипт, есть в шаблоне и в CSS', () => {
    for (const cls of ['dhres-orb-core', 'dhres-orb-grip', 'dhres-orb', 'is-expanded']) {
        assert.ok(widgetMjs.includes(cls), `скрипт не знает ${cls}`);
        assert.ok(css.includes(`.${cls}`), `в CSS нет .${cls}`);
    }
    for (const cls of ['dhres-orb-core', 'dhres-orb-grip', 'dhres-orb-badge', 'dhres-orb-seg', 'dhres-orb-spin', 'dhres-orb-value']) {
        assert.ok(widgetHbs.includes(cls), `в шаблоне нет ${cls}`);
        assert.ok(css.includes(`.${cls}`), `в CSS нет .${cls}`);
    }
    for (const state of ['is-on', 'is-off', 'is-over', 'is-empty', 'is-exhausted', 'is-long']) {
        assert.ok(css.includes(state), `в CSS нет ${state}`);
    }
});

test('старые селекторы плашки не остались ни в скрипте, ни в шаблоне, ни в CSS', () => {
    for (const old of ['dhres-widget-main', 'dhres-widget-grip', 'dhres-widget-resource', 'dhres-widget-power', 'dhres-widget-text']) {
        for (const [name, text] of [['скрипт', widgetMjs], ['шаблон', widgetHbs], ['CSS', css]]) {
            assert.ok(!text.includes(old), `${name}: остался ${old}`);
        }
    }
});

test('клики: Ctrl+ЛКМ переключает кольца, на macOS Ctrl+клик приходит как contextmenu с кнопкой 0', () => {
    assert.match(widgetMjs, /event\.ctrlKey && \(kind === 'spend' \|\| event\.button !== 2\)/);
    assert.ok(widgetMjs.includes("classList.toggle('is-expanded'"));
    assert.ok(widgetMjs.includes('expanded: this.#expanded'), 'состояние колец переживает перерисовку');
    assert.ok(widgetHbs.includes('{{#if expanded}} is-expanded{{/if}}'));
});

test('прозрачный запас квадрата не ловит клики, закрытые кольца не ловят мышь вовсе', () => {
    assert.match(css, /\.dhres-widget-app \{[^}]*pointer-events: none;/s);
    assert.match(css, /\.dhres-orb-core \{[^}]*pointer-events: all;/s);
    // visibleStroke учитывает visibility: у закрытых колец ручки выключены вместе со скрытием
    assert.match(css, /\.dhres-orb-grip \{[^}]*pointer-events: visibleStroke;/s);
    assert.match(css, /\.dhres-orb-ring,\s*\.dhres-widget-app \.dhres-orb-badge \{[^}]*visibility: hidden;/s);
    assert.match(css, /\.is-expanded \.dhres-orb-ring \{[^}]*visibility: visible;/s);
});

test('анимации: вращение и «дыхание» отключаются при prefers-reduced-motion', () => {
    const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    assert.ok(block.includes('.dhres-orb-spin'));
    assert.ok(block.includes('animation: none'));
});

test('перерисовка: фаза вращения подставляется в разметку, чтобы руны не прыгали в начало', () => {
    assert.ok(widgetHbs.includes('animation-delay: -{{phase.slow}}s'));
    assert.ok(widgetHbs.includes('animation-delay: -{{phase.reverse}}s'));
    assert.ok(widgetMjs.includes('spinPhase(SPIN_PERIODS.slow)') && widgetMjs.includes('spinPhase(SPIN_PERIODS.reverse)'));
});

test('блок «видит весь Фон»: Фон кольцом вокруг круга, под кругом Нестабильность и Ресурс Элементов без полоски Фона', () => {
    for (const piece of ['backgroundRing', 'dhres-orb-bg-fill', 'dhres-orb-bg-mark', 'instability', 'DHRES.Widget.noneOnScene', 'dhres-widget-all']) {
        assert.ok(widgetHbs.includes(piece), piece);
    }
    assert.ok(!widgetHbs.includes('dhres-bar'), 'полоска Фона из плашки убрана');
    assert.ok(!css.includes('.dhres-widget-all .dhres-bar'));
    assert.ok(widgetMjs.includes('visibleResourceLines(') && widgetMjs.includes('buildBackgroundRing('));
    // кольцо Фона есть только у тех, кто видит весь Фон; остальные кольца отодвигаются вместе с ним
    assert.match(widgetMjs, /if \(magic\.seesAll\) \{[\s\S]*context\.backgroundRing/);
    assert.ok(widgetMjs.includes('shift: magic.seesAll ? ORB.BACKGROUND_SHIFT : 0'));
});

/* ---------- локализация ---------- */

test('локализация: новые ключи виджета есть на обоих языках, в подсказках упомянут Ctrl+ЛКМ', () => {
    for (const lang of ['ru', 'en']) {
        const widget = readJson(`lang/${lang}.json`).DHRES.Widget;
        for (const key of ['hint', 'powerShort', 'vesselShort', 'powerRing', 'vesselRing', 'vesselOverflow', 'drag']) {
            assert.ok(widget[key], `${lang}: Widget.${key}`);
        }
        assert.ok(widget.hint.includes('Ctrl'), `${lang}: в подсказке нет Ctrl`);
        assert.ok(widget.powerRing.includes('{free}') && widget.powerRing.includes('{max}'), lang);
        assert.ok(widget.vesselRing.includes('{load}') && widget.vesselRing.includes('{max}'), lang);
        assert.ok(widget.vesselOverflow.includes('{over}'), lang);
        assert.ok(readJson(`lang/${lang}.json`).DHRES.Settings.widget.hint.includes('Ctrl'), `${lang}: настройка виджета`);
    }
});

test('локализация: ru и en по-прежнему с одинаковым набором ключей, все DHRES.* из виджета есть в словаре', () => {
    const ru = flatten(readJson('lang/ru.json')).sort();
    const en = flatten(readJson('lang/en.json')).sort();
    assert.deepEqual(ru, en);
    const keys = new Set(ru);
    for (const [name, text] of [['widget.mjs', widgetMjs], ['widget.hbs', widgetHbs]]) {
        for (const [key] of text.matchAll(/DHRES(?:\.[A-Za-z0-9_]+)+/g)) assert.ok(keys.has(key), `${name}: ${key}`);
    }
});

/* ---------- 0.12.0: цвет рун ---------- */

const hueOf = hex => {
    const [r, g, b] = parseHex(hex).map(v => v / 255);
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    if (d === 0) return 0;
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
};
const lightnessOf = hex => {
    const [r, g, b] = parseHex(hex).map(v => v / 255);
    return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
};

test('разбор цвета: #rgb, #rrggbb, регистр и пробелы, всё остальное даёт null', () => {
    assert.deepEqual(parseHex('#e2680e'), [226, 104, 14]);
    assert.deepEqual(parseHex(' #F0A '), [255, 0, 170]);
    assert.deepEqual(parseHex('abc'), [170, 187, 204]);
    for (const bad of ['red', '#12', '#12345', 'rgb(1,2,3)', '', null, undefined, true, 'номер 42']) assert.equal(parseHex(bad), null, String(bad));
});

test('цвет рун: оттенок Элемента сохраняется, светлота зажата в рамки, чтобы руны читались на тёмной подложке', () => {
    for (const color of ['#e2680e', '#4e345b', '#3d9a4a', '#2a6fdb', '#d6336c', '#ffe08a', '#111111']) {
        const rune = runeColor(color);
        assert.match(rune, /^#[0-9a-f]{6}$/, color);
        const l = lightnessOf(rune);
        assert.ok(l >= 0.615 && l <= 0.805, `${color} → ${rune}: светлота ${l}`);
        const [r, g, b] = parseHex(color);
        if (Math.max(r, g, b) - Math.min(r, g, b) > 30) {
            const diff = Math.abs(hueOf(rune) - hueOf(color));
            assert.ok(Math.min(diff, 360 - diff) < 4, `${color} → ${rune}: оттенок уехал на ${diff}°`);
        }
    }
});

test('цвет рун: тёмный домен светлеет, серый остаётся серым, разные Элементы дают разные цвета', () => {
    assert.ok(lightnessOf(runeColor('#4e345b')) > lightnessOf('#4e345b') + 0.3);
    const [r, g, b] = parseHex(runeColor('#a4a9a8'));
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 12, 'серый не должен окраситься');
    assert.deepEqual(parseHex(runeColor('#808080')).every((v, _, all) => v === all[0]), true);
    const colors = ['#e2680e', '#3d9a4a', '#2a6fdb', '#4e345b'].map(runeColor);
    assert.equal(new Set(colors).size, colors.length);
});

test('цвет рун: цвет, который не разобрать, даёт запасной, а не ломает виджет', () => {
    for (const bad of ['red', '', undefined, null, 'var(--x)']) assert.equal(runeColor(bad), FALLBACK_RUNE_COLOR);
    assert.deepEqual(parseHex(FALLBACK_RUNE_COLOR).length, 3);
});

test('цвет рун: скрипт кладёт цвет в контекст, шаблон в --dhres-rune, CSS берёт его для линий и рун', () => {
    assert.ok(widgetMjs.includes('runeColor: runeColor(element.color, { fallback: null })'));
    assert.ok(widgetHbs.includes('{{#if runeColor}} --dhres-rune: {{runeColor}};{{/if}}'), 'без разобранного цвета переменная не задаётся');
    assert.match(css, /--orb-line: var\(--dhres-rune, /);
    // цвет линий и рун один и тот же: ядро, руны, шкала и узлы берут --orb-line
    for (const selector of ['.dhres-orb-rune', '.dhres-orb-line', '.dhres-orb-ticks', '.dhres-orb-node']) {
        assert.match(css, new RegExp(`\\${selector.replace('.', '.')} \\{[^}]*(stroke|fill): var\\(--orb-line\\)`, 's'), selector);
    }
});

test('без Ресурса на сцене руны серые, при исчерпанном Фокусе цвет рун не меняется', () => {
    assert.match(css, /\.dhres-orb\.is-empty \{\s*--orb-line: #[0-9a-f]{6};/);
    const exhausted = css.match(/\.dhres-orb\.is-exhausted \{[^}]*\}/s)[0];
    assert.ok(!exhausted.includes('--orb-line'), 'тёплый оттенок только у ядра, а не у рун');
    assert.ok(exhausted.includes('--orb-glow'));
    assert.match(css, /\.dhres-orb\.is-exhausted \.dhres-orb-core \{[^}]*border-color: #ff9a6a;/s);
});

/* ---------- 0.12.0: кольцо Магического Фона ---------- */

test('кольцо Фона: доля заполнения равна Фон / кап, дуга идёт по часовой стрелке от «12 часов»', () => {
    const quarter = buildBackgroundRing({ value: 5, cap: 20 });
    assert.equal(quarter.percent, 25);
    assert.equal(quarter.fill, arcPath(ORB.BACKGROUND_RADIUS, 0, 90));
    const half = buildBackgroundRing({ value: 15, cap: 30 });
    assert.equal(half.percent, 50);
    assert.equal(half.fill, arcPath(ORB.BACKGROUND_RADIUS, 0, 180));
    const { end } = arcEnds(buildBackgroundRing({ value: 3, cap: 4 }).fill);
    assert.ok(Math.abs(angleOf(end) - 270) < 0.1);
    assert.match(buildBackgroundRing({ value: 3, cap: 4 }).fill, / 0 1 1 /, 'больше половины круга: большая дуга');
});

test('кольцо Фона: пустой Фон без дуги, мусор и «Фон больше капа» не ломают расчёт', () => {
    assert.equal(buildBackgroundRing({ value: 0, cap: 30 }).fill, '');
    assert.deepEqual(buildBackgroundRing(), { ...buildBackgroundRing({ value: 0, cap: 1 }), marks: [] });
    assert.equal(buildBackgroundRing({ value: 'x', cap: 'y' }).fill, '');
    const over = buildBackgroundRing({ value: 99, cap: 10 });
    assert.equal(over.value, 10);
    assert.equal(over.percent, 100);
    assert.ok(over.fill.startsWith('M '), 'полное кольцо не вырождается в пустой путь');
    assert.ok(!Number.isNaN(Number(over.fill.split(' ').at(-1))));
});

test('кольцо Фона: зарубки на отметках уведомлений, достигнутые помечены, лишнее и повторы отбрасываются', () => {
    const ring = buildBackgroundRing({ value: 16, cap: 30, marks: [75, 50, 50, 0, 100, 'x', 120, -5] });
    assert.deepEqual(ring.marks.map(mark => mark.percent), [50, 75]);
    assert.deepEqual(ring.marks.map(mark => mark.reached), [true, false]);
    // зарубка 75 % стоит на 270° (левая точка круга), пересекает дорожку радиально
    const [first, second] = ring.marks[1].d.split(' L ').map(part => part.replace('M ', '').split(' ').map(Number));
    assert.ok(Math.abs(angleOf({ x: first[0], y: first[1] }) - 270) < 0.1);
    assert.ok(Math.hypot(...first) < ORB.BACKGROUND_RADIUS && Math.hypot(...second) > ORB.BACKGROUND_RADIUS);
    assert.deepEqual(buildBackgroundRing({ value: 5, cap: 30 }).marks, []);
    // отметка достигнута ровно на значении, без округлений
    assert.equal(buildBackgroundRing({ value: 15, cap: 30, marks: [50] }).marks[0].reached, true);
    assert.equal(buildBackgroundRing({ value: 14, cap: 30, marks: [50] }).marks[0].reached, false);
});

test('кольца Фокуса и Сосуда отодвигаются наружу вместе с кольцом Фона, внутри ничего не наезжает друг на друга', () => {
    const plain = buildOrbRings({ power: { max: 3, free: 3 }, vessel: { max: 3, load: 0 } });
    const shifted = buildOrbRings({ power: { max: 3, free: 3 }, vessel: { max: 3, load: 0 } }, { shift: ORB.BACKGROUND_SHIFT });
    assert.deepEqual(shifted.map(ring => ring.radius), plain.map(ring => ring.radius + ORB.BACKGROUND_SHIFT));
    assert.deepEqual(shifted.map(ring => ring.badgeY), [-shifted[0].radius, shifted[1].radius]);

    const backgroundOuter = ORB.BACKGROUND_RADIUS + Math.max(ORB.BACKGROUND_HALF, ORB.BACKGROUND_MARK);
    assert.ok(ORB.BACKGROUND_RADIUS - ORB.BACKGROUND_HALF > ORB.RADIUS, 'кольцо Фона снаружи круга');
    assert.ok(shifted[0].guideInner > backgroundOuter, 'кольцо Фокуса снаружи кольца Фона');
    assert.ok(shifted[1].guideInner > shifted[0].guideOuter, 'кольцо Сосуда снаружи кольца Фокуса');
    assert.ok(shifted[1].guideOuter < ORB.BOX / 2, 'внешняя линия Сосуда внутри квадрата');
    assert.ok(shifted[1].radius + 10 < ORB.BOX / 2, 'подпись Сосуда внутри квадрата');
});

test('кольцо Фона: стили, зарубки и подсказка; блок под кругом ниже колец с запасом', () => {
    for (const cls of ['.dhres-orb-bg-track', '.dhres-orb-bg-fill', '.dhres-orb-bg-mark', '.is-reached', '.dhres-orb-bg-hit']) {
        assert.ok(css.includes(cls), cls);
    }
    const compact = Number(css.match(/\.dhres-widget-all \{[^}]*top: calc\(50% \+ (\d+)px\)/s)[1]);
    const expanded = Number(css.match(/\.is-expanded \.dhres-widget-all \{[^}]*top: calc\(50% \+ (\d+)px\)/s)[1]);
    assert.ok(compact > ORB.BACKGROUND_RADIUS + ORB.BACKGROUND_MARK, 'блок ниже кольца Фона');
    assert.ok(expanded > ORB.RING_RADII.vessel + ORB.BACKGROUND_SHIFT + ORB.RING_GUIDE + 6, 'блок ниже подписи Сосуда');
    for (const lang of ['ru', 'en']) {
        const text = readJson(`lang/${lang}.json`).DHRES.Widget.backgroundRing;
        for (const label of ['{value}', '{cap}', '{level}']) assert.ok(text.includes(label), `${lang}: ${label}`);
    }
    assert.ok(widgetMjs.includes("'DHRES.Widget.backgroundRing'") && widgetMjs.includes('thresholdNotices('));
});

/* ---------- 0.12.1: цвет homebrew-домена приходит объектом Color, а не строкой ---------- */

/** Как foundry.utils.Color: наследник Number, у которого toString даёт «#rrggbb». Так отдаёт цвет поле ColorField системы. */
class FakeColor extends Number {
    toString() {
        return `#${this.valueOf().toString(16).padStart(6, '0')}`;
    }
}

test('цвет как объект Color и как число разбирается так же, как строка (из-за этого руны были белыми)', () => {
    assert.deepEqual(parseHex(new FakeColor(0xe2680e)), [226, 104, 14]);
    assert.deepEqual(parseHex(new FakeColor(0)), [0, 0, 0]);
    assert.deepEqual(parseHex(0x4e345b), [78, 52, 91]);
    assert.deepEqual(parseHex('#e2680eff'), [226, 104, 14], 'прозрачность отбрасывается');
    for (const bad of [-1, 0x1000000, 1.5, NaN, {}, [], new FakeColor(-5)]) assert.equal(parseHex(bad), null, String(bad));

    assert.equal(runeColor(new FakeColor(0xe2680e)), runeColor('#e2680e'));
    assert.notEqual(runeColor(new FakeColor(0xe2680e)), FALLBACK_RUNE_COLOR);
    assert.notEqual(runeColor(new FakeColor(0x2a6fdb)), runeColor(new FakeColor(0x3d9a4a)), 'разные Элементы дают разные цвета');
});

test('цвет рун: fallback null означает «не задавать», тогда CSS берёт цвет сам', () => {
    assert.equal(runeColor('rgb(1, 2, 3)', { fallback: null }), null);
    assert.equal(runeColor(undefined, { fallback: null }), null);
    assert.equal(runeColor('#e2680e', { fallback: null }), runeColor('#e2680e'));
});

test('цвет для CSS: Color, число и строки приводятся к «#rrggbb», чужой формат остаётся как есть, пустое даёт запасной', () => {
    assert.equal(toCssColor(new FakeColor(0x4e345b)), '#4e345b');
    assert.equal(toCssColor(new FakeColor(0)), '#000000', 'чёрный цвет по умолчанию не заменяется серым');
    assert.equal(toCssColor(0xe2680e), '#e2680e');
    assert.equal(toCssColor('#E2680E'), '#e2680e');
    assert.equal(toCssColor('#fa0'), '#ffaa00');
    assert.equal(toCssColor(' rgb(10, 20, 30) '), 'rgb(10, 20, 30)');
    assert.equal(toCssColor('var(--color-fire)'), 'var(--color-fire)');
    for (const empty of [undefined, null, '', '   ']) assert.equal(toCssColor(empty), '#555555');
    assert.equal(toCssColor(undefined, '#123456'), '#123456');
});

test('домены: цвет отдаётся строкой и у homebrew (Color), и у системных, и без цвета; руны получают цвет домена', async () => {
    const domains = {
        valor: { id: 'valor', label: 'Valor', src: 'v.svg', color: '#e2680e' },
        fire: { id: 'fire', label: 'Огонь', src: 'f.svg', color: new FakeColor(0xd94f1c), invertText: false },
        water: { id: 'water', label: 'Вода', src: 'w.svg', color: new FakeColor(0x2a6fdb) },
        black: { id: 'black', label: 'Чёрный', color: new FakeColor(0) },
        bare: { id: 'bare', label: 'Без цвета' }
    };
    globalThis.CONFIG = { DH: { DOMAIN: { allDomains: () => domains } } };
    globalThis.game = { i18n: { has: () => false, localize: key => key, lang: 'ru' } };
    try {
        const { listDomains } = await import('../scripts/data/domains.mjs');
        const list = Object.fromEntries(listDomains().map(domain => [domain.id, domain]));
        for (const domain of Object.values(list)) assert.equal(typeof domain.color, 'string', domain.id);
        assert.equal(list.fire.color, '#d94f1c');
        assert.equal(list.water.color, '#2a6fdb');
        assert.equal(list.valor.color, '#e2680e');
        assert.equal(list.black.color, '#000000');
        assert.equal(list.bare.color, '#555555');
        // по этим цветам руны получают разные оттенки и ни один не падает в запасной
        const runes = ['fire', 'water', 'valor'].map(id => runeColor(list[id].color));
        assert.equal(new Set(runes).size, 3);
        assert.ok(!runes.includes(FALLBACK_RUNE_COLOR));
    } finally {
        delete globalThis.CONFIG;
        delete globalThis.game;
    }
});

test('домены: слой данных подключает toCssColor, а виджет берёт цвет рун у Элемента', () => {
    assert.match(read('scripts/data/domains.mjs'), /import \{ toCssColor \} from '\.\.\/logic\/color\.mjs';/);
    assert.ok(read('scripts/data/domains.mjs').includes("color: toCssColor(domain.color, '#555555')"));
    assert.ok(!read('scripts/data/domains.mjs').includes("domain.color ||"), 'прежняя проверка «цвет || серый» не осталась');
});
