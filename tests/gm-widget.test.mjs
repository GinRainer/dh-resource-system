/**
 * 0.13.0: виджет-панель GM (Магический Фон, Нестабильность, Ресурс Элементов на сцене, кнопка броска таблицы Аномалий
 * по текущему уровню). Расчёт проверяется напрямую, связка шаблона, скрипта и CSS чтением файлов.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { currentAnomaly, backgroundBar, resourceRows, buildGmWidgetView } from '../scripts/logic/gm-widget.mjs';
import { normalizeSceneState } from '../scripts/logic/background.mjs';
import { EXTRA_ROLL_MODES, SETTINGS } from '../scripts/constants.mjs';

const root = new URL('..', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf-8');
const readJson = path => JSON.parse(read(path));

/* ---------- бросок таблицы по текущему уровню ---------- */

test('бросок по текущему уровню: уровни 0–3 бросают свою таблицу один раз, в том числе уровень 0', () => {
    for (const level of [0, 1, 2, 3]) {
        assert.deepEqual(currentAnomaly(level), { level, tableLevel: level, rolls: 1, hasTable: true });
    }
});

test('бросок по текущему уровню: выше 3 таблица 3 уровня с дополнительными бросками, режим берётся из настройки', () => {
    assert.deepEqual(currentAnomaly(4), { level: 4, tableLevel: 3, rolls: 2, hasTable: true });
    assert.deepEqual(currentAnomaly(5), { level: 5, tableLevel: 3, rolls: 3, hasTable: true });
    assert.equal(currentAnomaly(5, { extraRollMode: EXTRA_ROLL_MODES.SINGLE }).rolls, 2);
});

test('бросок по текущему уровню: видно, привязана ли к нему таблица', () => {
    const bound = new Set([0, 3]);
    const tableBound = level => bound.has(level);
    assert.equal(currentAnomaly(0, { tableBound }).hasTable, true);
    assert.equal(currentAnomaly(1, { tableBound }).hasTable, false);
    assert.equal(currentAnomaly(5, { tableBound }).hasTable, true, 'выше 3 смотрится таблица 3 уровня');
    assert.equal(currentAnomaly(-2).level, 0, 'отрицательный уровень не бывает');
    assert.equal(currentAnomaly('x').level, 0);
});

/* ---------- полоса Фона ---------- */

test('полоса Фона: значение, кап, процент и отметки уведомлений с признаком «достигнута»', () => {
    const bar = backgroundBar({ value: 16, cap: 30 }, [75, 50]);
    assert.deepEqual([bar.value, bar.cap, bar.percent], [16, 30, 53]);
    assert.deepEqual(bar.marks, [{ percent: 50, reached: true }, { percent: 75, reached: false }]);
    assert.equal(backgroundBar({ value: 15, cap: 30 }, [50]).marks[0].reached, true, 'отметка достигается точно');
    assert.equal(backgroundBar({ value: 14, cap: 30 }, [50]).marks[0].reached, false);
});

test('полоса Фона: мусор, нулевой кап, «Фон больше капа», повторы и лишние отметки не ломают расчёт', () => {
    assert.deepEqual(backgroundBar(undefined), { value: 0, cap: 1, percent: 0, marks: [] });
    assert.equal(backgroundBar({ value: 99, cap: 10 }).value, 10);
    assert.equal(backgroundBar({ value: 99, cap: 10 }).percent, 100);
    assert.equal(backgroundBar({ value: 'x', cap: 'y' }).percent, 0);
    assert.deepEqual(backgroundBar({ value: 5, cap: 10 }, [50, 50, 0, 100, 'x', -3]).marks.map(mark => mark.percent), [50]);
});

/* ---------- строки Ресурса ---------- */

const elements = [
    { id: 'fire', name: 'Огонь', src: 'f.svg', color: '#e2680e', invertText: false },
    { id: 'water', name: 'Вода', src: 'w.svg', color: '#2a6fdb' },
    { id: 'earth', name: 'Земля' }
];
const participants = [
    { name: 'Аэлита', element: 'fire' },
    { name: 'Гоблин', element: 'water' },
    { name: 'Гоблин', element: 'water' },
    { name: 'Страж', element: null }
];

test('строки Ресурса: по умолчанию только Элементы игроков и противников на сцене, порядок как у Элементов', () => {
    const rows = resourceRows(elements, { fire: 0, water: 4, earth: 2 }, participants);
    assert.deepEqual(rows.map(row => row.id), ['fire', 'water']);
    assert.deepEqual(rows.map(row => row.resource), [0, 4]);
    assert.deepEqual(rows.map(row => row.users), [['Аэлита'], ['Гоблин ×2']]);
    assert.equal(rows[1].usersText, 'Гоблин ×2');
    assert.equal(rows[0].color, '#e2680e');
});

test('строки Ресурса: Ресурс 0 помечен empty (у его владельцев помеха на заклинания), показать все добавляет остальные', () => {
    const rows = resourceRows(elements, { fire: 0, water: 4 }, participants);
    assert.deepEqual(rows.map(row => row.empty), [true, false]);
    const all = resourceRows(elements, { fire: 0, water: 4 }, participants, true);
    assert.deepEqual(all.map(row => row.id), ['fire', 'water', 'earth']);
    assert.deepEqual(all.map(row => row.used), [true, true, false]);
    assert.equal(all[2].empty, true, 'Ресурса нет и у Элемента, которого на сцене ни у кого нет');
    assert.equal(all[2].color, '#555555');
});

test('строки Ресурса: нет данных, мусор и отрицательный Ресурс считаются нулём', () => {
    assert.deepEqual(resourceRows(undefined, undefined, undefined), []);
    assert.deepEqual(resourceRows(elements, {}, []), []);
    const rows = resourceRows(elements, { fire: -3, water: 'x' }, participants);
    assert.deepEqual(rows.map(row => row.resource), [0, 0]);
});

/* ---------- данные виджета целиком ---------- */

const world = { presets: { normal: { cap: 30 } }, presetId: 'normal', elementIds: ['fire', 'water', 'earth'], startValues: {} };

test('виджет GM: состояние сцены, Элементы, Нестабильность и кнопка броска собираются вместе', () => {
    const state = normalizeSceneState(
        { resources: { fire: 0, water: 4, earth: 1 }, background: { cap: 30, preset: 'normal', value: 12 }, instability: 2 },
        world
    );
    const view = buildGmWidgetView({ state, elements, participants, marks: [50, 75], tableBound: level => level === 2 });
    assert.deepEqual([view.background.value, view.background.cap, view.background.percent], [12, 30, 40]);
    assert.equal(view.background.marks.length, 2);
    assert.equal(view.instability, 2);
    assert.deepEqual(view.rows.map(row => row.id), ['fire', 'water']);
    assert.equal(view.hasRows, true);
    assert.equal(view.hiddenCount, 1);
    assert.deepEqual(view.anomaly, { level: 2, tableLevel: 2, rolls: 1, hasTable: true });

    const all = buildGmWidgetView({ state, elements, participants, showAll: true });
    assert.equal(all.hiddenCount, 0);
    assert.equal(all.rows.length, 3);
});

test('виджет GM: на уровне 0 кнопка бросает таблицу 0, без Элементов и без данных ничего не падает', () => {
    const state = normalizeSceneState({}, world);
    assert.deepEqual(buildGmWidgetView({ state, elements, participants }).anomaly, { level: 0, tableLevel: 0, rolls: 1, hasTable: true });

    const none = buildGmWidgetView({ state, elements: [], participants: [] });
    assert.equal(none.noElements, true);
    assert.equal(none.hasRows, false);
    const empty = buildGmWidgetView();
    assert.equal(empty.instability, 0);
    assert.deepEqual(empty.rows, []);
});

/* ---------- разметка, скрипт, CSS ---------- */

const widgetMjs = read('scripts/apps/gm-widget.mjs');
const widgetHbs = read('templates/gm-widget.hbs');
const css = read('styles/panel.css');

test('виджет GM: шаблон на месте, каждая кнопка data-gmw обрабатывается скриптом', () => {
    assert.ok(existsSync(new URL('templates/gm-widget.hbs', root)));
    assert.ok(widgetMjs.includes('templates/gm-widget.hbs'));
    const actions = [...widgetHbs.matchAll(/data-gmw="(\w+)"/g)].map(match => match[1]);
    assert.deepEqual([...new Set(actions)].sort(), ['bgMinus', 'bgPlus', 'collapse', 'openPanel', 'resMinus', 'resPlus', 'rollAnomaly', 'toggleAll']);
    for (const action of actions) assert.ok(widgetMjs.includes(`case '${action}'`), `скрипт не знает ${action}`);
});

test('виджет GM: классы шаблона описаны в CSS, прозрачное место вокруг не ловит клики', () => {
    for (const cls of ['dhres-gmw', 'dhres-gmw-head', 'dhres-gmw-bar-fill', 'dhres-gmw-mark', 'dhres-gmw-row', 'dhres-gmw-roll', 'dhres-gmw-tag', 'is-empty', 'is-missing', 'is-reached']) {
        assert.ok(css.includes(`.${cls}`), `в CSS нет .${cls}`);
    }
    for (const cls of ['dhres-gmw-bar-fill', 'dhres-gmw-roll', 'dhres-gmw-tag', 'dhres-gmw-grip']) {
        assert.ok(widgetHbs.includes(cls), `в шаблоне нет ${cls}`);
    }
    assert.match(css, /\.dhres-gmw-app \{[^}]*pointer-events: none;/s);
    assert.match(css, /\.dhres-gmw-app \.dhres-gmw \{[^}]*pointer-events: all;/s);
    assert.ok(widgetMjs.includes("'dhres-gmw-app'"));
});

test('виджет GM: показывается только GM, кнопка бросает таблицу по текущему уровню через rollCurrentAnomaly', () => {
    assert.ok(widgetMjs.includes('!game.user.isGM'));
    assert.ok(widgetMjs.includes('SETTINGS.GM_WIDGET'));
    assert.ok(widgetMjs.includes('await rollCurrentAnomaly()'));
    const actions = read('scripts/data/actions.mjs');
    assert.match(actions, /export function rollCurrentAnomaly\(scene = canvas\.scene\) \{\s*assertGM\(\);/);
    assert.ok(actions.includes('rollAnomalyLevel(getSceneState(scene).instability)'));
    assert.match(read('scripts/api.mjs'), /actions: \{[^}]*rollCurrentAnomaly/s);
});

test('виджет GM: подключён в main.mjs (создание для GM и перерисовка при изменениях), настройки зарегистрированы', () => {
    const main = read('scripts/main.mjs');
    assert.ok(main.includes('if (game.user.isGM) await ensureGmWidget().render({ force: true })'));
    assert.ok(main.includes('refreshGmWidget();'));
    for (const hook of ['createToken', 'deleteToken', 'updateScene', 'updateActor']) assert.ok(main.includes(`'${hook}'`), hook);
    const settings = read('scripts/settings.mjs');
    assert.match(settings, /register\(SETTINGS\.GM_WIDGET, \{[^}]*scope: 'client'[^}]*config: true[^}]*default: true/s);
    assert.match(settings, /register\(SETTINGS\.GM_WIDGET_POSITION, \{[^}]*scope: 'client'[^}]*config: false/s);
    assert.equal(new Set(Object.values(SETTINGS)).size, Object.keys(SETTINGS).length);
    // таблицы Аномалий и уведомления меняют вид кнопки и зарубок, поэтому панель перерисовывается при их смене
    assert.match(settings, /register\(SETTINGS\.ANOMALY_TABLES, \{[^}]*refreshGmWidget\(\)/s);
    assert.match(settings, /register\(SETTINGS\.NOTICES, \{[\s\S]*?refreshGmWidget\(\);/);
});

test('виджет GM: положение и свёрнутость хранятся в одной клиентской настройке, двойной клик по заголовку возвращает на место', () => {
    assert.ok(widgetMjs.includes('SETTINGS.GM_WIDGET_POSITION'));
    assert.ok(widgetMjs.includes('collapsed'));
    assert.ok(widgetMjs.includes("addEventListener('dblclick'"));
    assert.ok(widgetMjs.includes("event.target.closest('button')"), 'кнопки в заголовке не начинают перетаскивание');
});

test('тексты виджета GM есть на обоих языках, подписи кнопки названы так, как сформулировал автор', () => {
    for (const lang of ['ru', 'en']) {
        const dict = readJson(`lang/${lang}.json`).DHRES;
        for (const key of ['title', 'roll', 'rollInfo', 'rollInfoMany', 'rollInfoNoTable', 'rollHint', 'emptyHint', 'disadvantageTag', 'showAll', 'showUsed', 'collapse', 'expand', 'drag', 'openPanel', 'backgroundHint', 'usersHint', 'hiddenMore', 'none', 'resources']) {
            assert.ok(dict.GmWidget[key], `${lang}: GmWidget.${key}`);
        }
        assert.ok(dict.GmWidget.rollInfoMany.includes('{rolls}'), lang);
        assert.ok(dict.GmWidget.rollInfo.includes('{level}') && dict.GmWidget.rollInfo.includes('{table}'), lang);
        assert.ok(dict.Settings.gmWidget.name && dict.Settings.gmWidget.hint, lang);
    }
    assert.equal(readJson('lang/ru.json').DHRES.GmWidget.roll, 'Совершить бросок таблицы Аномалий');
});

test('переименование: в локализации «Сила Магии» заменена на «Фокус», а Magic Power на Focus', () => {
    const ru = JSON.stringify(readJson('lang/ru.json'));
    const en = JSON.stringify(readJson('lang/en.json'));
    assert.ok(!/сил(?:а|ы|у|е|ой) магии/i.test(ru));
    assert.ok(!/magic power/i.test(en));
    const dict = readJson('lang/ru.json').DHRES;
    assert.equal(dict.Panel.power, 'Фокус');
    assert.equal(dict.Panel.powerOverride, 'Фокус вручную');
    assert.equal(dict.Mechanics.power, 'Фокус');
    assert.equal(dict.Widget.powerShort, 'Фокус');
    assert.equal(readJson('lang/en.json').DHRES.Panel.power, 'Focus');
});
