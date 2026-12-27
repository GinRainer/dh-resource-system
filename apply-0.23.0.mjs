/**
 * Патч 0.22.0 → 0.23.0: кнопки −/+ для Фона и Ресурса у GM, пресеты по Ctrl+«+», отметки 50 и 75 %.
 * Запуск из корня модуля: node apply-0.23.0.mjs
 * Сначала проверяются все места правок; если хоть одно не найдено, ничего не меняется.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const files = new Map();
const crlf = new Set();
const errors = [];

function load(path) {
    if (!files.has(path)) {
        const raw = readFileSync(path, 'utf-8');
        if (raw.includes('\r\n')) crlf.add(path);
        files.set(path, raw.replaceAll('\r\n', '\n'));
    }
    return files.get(path);
}
function replace(path, from, to) {
    const text = load(path);
    const found = text.split(from).length - 1;
    if (found !== 1) return errors.push(path + ': ожидалось 1 совпадение, найдено ' + found + ': ' + from.trim().slice(0, 70));
    files.set(path, text.replace(from, () => to));
}
const after = (path, anchor, insert) => replace(path, anchor, anchor + insert);
const before = (path, anchor, insert) => replace(path, anchor, insert + anchor);
function json(path, edit, indent) {
    const data = JSON.parse(load(path));
    edit(data);
    files.set(path, JSON.stringify(data, null, indent) + '\n');
}

if (existsSync('scripts/data/gm-controls.mjs')) {
    console.error('Патч уже применён.');
    process.exit(1);
}

/* ---------- новые файлы ---------- */

files.set('scripts/logic/gm-controls.mjs', String.raw`/** Чистая логика кнопок GM: пресеты Ресурса по Ctrl+«+». */
import { presetChoices } from './resource-presets.mjs';

/** Что предлагает Ctrl+«+»: сначала основы («Задать»), затем прибавки. */
export function presetActions(element) {
    const { bases, mods } = presetChoices(element);
    return [
        ...bases.map(item => ({ id: item.id, name: item.name, mode: 'set', value: item.value, neutral: Boolean(item.neutral) })),
        ...mods.map(item => ({ id: item.id, name: item.name, mode: 'add', value: item.value, neutral: false }))
    ];
}

/** Новое значение Ресурса: «Задать» заменяет, «Прибавить» складывает; не меньше 0. */
export function applyPreset(current, action) {
    const base = action.mode === 'set' ? 0 : Math.trunc(Number(current) || 0);
    return Math.max(0, base + Math.trunc(Number(action.value) || 0));
}
`);

files.set('scripts/data/gm-controls.mjs', String.raw`/** Кнопки GM «−» и «+» для Магического Фона и Ресурса (виджет-панель и полоса Фона). */
import { MODULE_ID, SETTINGS } from '../constants.mjs';
import { addBackground } from '../logic/background.mjs';
import { detectNotices, thresholdNotices } from '../logic/notices.mjs';
import { presetActions, applyPreset } from '../logic/gm-controls.mjs';
import { assertGM } from './permissions.mjs';
import { getSceneState, saveSceneState, setSceneBackground, setSceneResource } from './scene-state.mjs';
import { personalCasters, setPersonalValue } from './personal.mjs';
import { elementsCollection, noticesCollection } from './collections.mjs';
import { announceNotices } from '../apps/notices.mjs';
import { rollAnomaly, announceInstability } from './actions.mjs';

/** Быстрые клики выполняются по очереди, иначе два «+» подряд дали бы +1. */
let queue = Promise.resolve();
function inTurn(job) {
    const result = queue.then(job);
    queue = result.catch(() => {});
    return result;
}

/** «+» ведёт себя как рост Фона по правилам: на капе растёт Нестабильность и бросается таблица. */
export function stepBackground(delta, scene = canvas.scene) {
    assertGM();
    if (!scene) return null;
    return inTurn(async () => {
        const state = getSceneState(scene);
        if (delta < 0) return setSceneBackground(scene, state.background.value + delta);
        const result = addBackground(state, delta, { extraRollMode: game.settings.get(MODULE_ID, SETTINGS.EXTRA_ROLL_MODE) });
        const noticed = detectNotices(state, result.state, thresholdNotices(noticesCollection.get()));
        await saveSceneState(scene, noticed.scene);
        announceNotices(scene, noticed.fired);
        if (result.raised) {
            await announceInstability(result.anomaly.level);
            await rollAnomaly(result.anomaly);
        }
        return noticed.scene;
    });
}

/** Ресурс одной строки виджета: общий (elementId) или личный (key заклинателя). */
function target(scene, elementId, key) {
    if (key) {
        const caster = personalCasters(scene).find(entry => entry.key === key);
        return caster && { element: caster.element, value: caster.value, write: value => setPersonalValue(scene, caster.actor, value) };
    }
    const element = elementsCollection.get(elementId);
    return element && {
        element,
        value: getSceneState(scene).resources[elementId] ?? 0,
        write: value => setSceneResource(scene, elementId, value)
    };
}

export function stepResource(elementId, key, delta, scene = canvas.scene) {
    assertGM();
    if (!scene) return null;
    return inTurn(async () => {
        const row = target(scene, elementId, key);
        if (row) await row.write(Math.max(0, row.value + delta));
    });
}

/** Ctrl+«+»: окно с пресетами этого Элемента. */
export async function pickResourcePreset(elementId, key, scene = canvas.scene) {
    assertGM();
    const row = scene && target(scene, elementId, key);
    if (!row) return;
    const i18n = game.i18n;
    const actions = presetActions(row.element);
    const name = action =>
        action.neutral ? i18n.localize('DHRES.SceneSetup.neutral') : action.name || i18n.localize('DHRES.SceneSetup.unnamed');
    const label = action =>
        name(action) + (action.mode === 'set' ? ': = ' : action.value < 0 ? ': ' : ': +') + action.value;

    const picked = await foundry.applications.api.DialogV2.wait({
        window: { title: i18n.format('DHRES.GmWidget.presetTitle', { element: row.element.name }) },
        content: '<p>' + i18n.localize('DHRES.GmWidget.presetHint') + '</p>',
        buttons: actions.map(action => ({ action: action.id, label: label(action), callback: () => action.id })),
        rejectClose: false
    });
    const action = actions.find(item => item.id === picked);
    if (!action) return;
    await inTurn(async () => {
        // Пока окно было открыто, Ресурс мог измениться: считаем от текущего.
        const current = target(scene, elementId, key);
        if (current) await current.write(applyPreset(current.value, action));
    });
}
`);

files.set('tests/gm-controls.test.mjs', String.raw`import test from 'node:test';
import assert from 'node:assert/strict';
import { presetActions, applyPreset } from '../scripts/logic/gm-controls.mjs';

const element = {
    startValue: 2,
    presets: [
        { id: 'pond', name: 'Водоём', mode: 'add', value: 5 },
        { id: 'desert', name: 'Пустыня', mode: 'set', value: 0 }
    ]
};

test('пресеты по Ctrl+«+»: основы, затем прибавки', () => {
    assert.deepEqual(presetActions(element).map(a => [a.id, a.mode, a.value]), [
        ['neutral', 'set', 2], ['desert', 'set', 0], ['pond', 'add', 5]
    ]);
});

test('пресет: «Задать» заменяет, «Прибавить» складывает, не ниже 0', () => {
    assert.equal(applyPreset(7, { mode: 'set', value: 2 }), 2);
    assert.equal(applyPreset(7, { mode: 'add', value: 5 }), 12);
    assert.equal(applyPreset(3, { mode: 'add', value: -9 }), 0);
});
`);

/* ---------- виджет-панель GM ---------- */

const hbs = 'templates/gm-widget.hbs';
before(hbs, '            <div class="dhres-gmw-bar" data-tooltip="{{background.tooltip}}">',
    '            <div class="dhres-gmw-bgrow">\n            <button type="button" class="dhres-gmw-step" data-gmw="bgMinus" data-tooltip="{{localize \'DHRES.GmWidget.bgMinusHint\'}}">−</button>\n');
after(hbs, '                <span class="dhres-gmw-bar-label">{{background.value}} / {{background.cap}}</span>\n            </div>\n',
    '            <button type="button" class="dhres-gmw-step" data-gmw="bgPlus" data-tooltip="{{localize \'DHRES.GmWidget.bgPlusHint\'}}">+</button>\n            </div>\n');
replace(hbs, '                    <strong class="dhres-gmw-value">{{resource}}</strong>\n',
    '                    <button type="button" class="dhres-gmw-step" data-gmw="resMinus" data-id="{{id}}" data-key="{{key}}">−</button>\n' +
    '                    <strong class="dhres-gmw-value">{{resource}}</strong>\n' +
    '                    <button type="button" class="dhres-gmw-step" data-gmw="resPlus" data-id="{{id}}" data-key="{{key}}" data-tooltip="{{localize \'DHRES.GmWidget.plusHint\'}}">+</button>\n');

const widget = 'scripts/apps/gm-widget.mjs';
after(widget, "import { openPanel } from './panel.mjs';\n",
    "import { stepBackground, stepResource, pickResourcePreset } from '../data/gm-controls.mjs';\n");
replace(widget, 'for (const { actor, name, element, value } of personalCasters(scene)) {',
    'for (const { key, actor, name, element, value } of personalCasters(scene)) {');
after(widget, '            view.rows.push({\n                id: element.id,\n', '                key,\n');
after(widget, "        root.addEventListener('click', event => this.#onClick(event));\n",
    "        // На macOS Ctrl+клик приходит не как click, а как contextmenu.\n" +
    "        root.addEventListener('contextmenu', event => {\n" +
    "            if (event.ctrlKey && event.button !== 2 && event.target.closest?.('[data-gmw=\"resPlus\"]')) this.#onClick(event);\n" +
    "        });\n");
after(widget, '        switch (button.dataset.gmw) {\n',
    "            case 'bgMinus':\n                return void stepBackground(-1);\n" +
    "            case 'bgPlus':\n                return void stepBackground(1);\n" +
    "            case 'resMinus':\n                return void stepResource(button.dataset.id, button.dataset.key, -1);\n" +
    "            case 'resPlus':\n" +
    "                if (event.ctrlKey || event.metaKey) return void pickResourcePreset(button.dataset.id, button.dataset.key);\n" +
    "                return void stepResource(button.dataset.id, button.dataset.key, 1);\n");

/* ---------- полоса Фона ---------- */

const barLogic = 'scripts/logic/background-bar.mjs';
replace(barLogic, "        ${rune(6, 'dhres-bg-cap')}\n",
    '        <button type="button" class="dhres-bg-step" data-step="-1">−</button>\n' +
    "        ${rune(6, 'dhres-bg-cap')}\n");
after(barLogic, '            <div class="dhres-bg-fill"></div>\n',
    '            <span class="dhres-bg-mark" data-at="50" style="left:50%"></span>\n' +
    '            <span class="dhres-bg-mark" data-at="75" style="left:75%"></span>\n');
after(barLogic, "        ${rune(23, 'dhres-bg-cap')}\n",
    '        <button type="button" class="dhres-bg-step" data-step="1">+</button>\n');

const barApp = 'scripts/apps/background-bar.mjs';
after(barApp, "import { barMarkup, buildBarView, parseStates, DEFAULT_STATES } from '../logic/background-bar.mjs';\n",
    "import { stepBackground } from '../data/gm-controls.mjs';\n");
before(barApp, "    node.addEventListener('pointerdown', onDragStart);\n",
    "    for (const button of node.querySelectorAll('.dhres-bg-step')) {\n" +
    "        button.addEventListener('click', () => stepBackground(Number(button.dataset.step)));\n" +
    "    }\n");
after(barApp, "    node.classList.toggle('is-stirring', view.percent > 0);\n",
    "    node.classList.toggle('is-gm', game.user.isGM);\n" +
    "    for (const mark of node.querySelectorAll('.dhres-bg-mark')) {\n" +
    "        mark.classList.toggle('is-reached', view.percent >= Number(mark.dataset.at));\n" +
    "    }\n");

replace('scripts/data/actions.mjs', 'async function announceInstability(level) {', 'export async function announceInstability(level) {');

/* ---------- стили ---------- */

files.set('styles/panel.css', load('styles/panel.css') + String.raw`
/* Кнопки GM «−» и «+» в виджете-панели. */
.dhres-gmw-app .dhres-gmw-bgrow {
    display: flex;
    align-items: center;
    gap: 0.3rem;
}

.dhres-gmw-app .dhres-gmw-bgrow .dhres-gmw-bar {
    flex: 1 1 auto;
}

.dhres-gmw-app button.dhres-gmw-step {
    flex: 0 0 auto;
    width: 1.4rem;
    min-width: 1.4rem;
    height: 1.4rem;
    min-height: 0;
    padding: 0;
    line-height: 1;
    border: 1px solid #8886;
    border-radius: 4px;
    background: #fff1;
    color: inherit;
    cursor: pointer;
}

.dhres-gmw-app button.dhres-gmw-step:hover {
    background: #7b5fb8aa;
}

.dhres-gmw-app .dhres-gmw-mark {
    opacity: 0.6;
}
`);

files.set('styles/background-bar.css', load('styles/background-bar.css') + String.raw`
/* Отметки 50 и 75 %. */
#dhres-background-bar .dhres-bg-mark {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    margin-left: -1px;
    background: #e8d9a8;
    opacity: 0.45;
    pointer-events: none;
}

#dhres-background-bar .dhres-bg-mark.is-reached {
    opacity: 1;
    box-shadow: 0 0 6px #e8d9a8;
}

/* Кнопки «−» и «+» видит только GM. */
#dhres-background-bar button.dhres-bg-step {
    display: none;
    flex: 0 0 auto;
    width: 20px;
    min-width: 0;
    height: 20px;
    min-height: 0;
    padding: 0;
    line-height: 1;
    border: 1px solid #8a7440;
    border-radius: 50%;
    background: #07050d;
    color: #efe6ff;
    cursor: pointer;
}

#dhres-background-bar.is-gm button.dhres-bg-step {
    display: block;
}
`);

/* ---------- тексты, тест, версия ---------- */

const TEXT = {
    ru: {
        bgMinusHint: 'Фон −1',
        bgPlusHint: 'Фон +1. На капе растёт Нестабильность и бросается таблица Аномалий.',
        plusHint: 'Ресурс +1. Ctrl+клик: пресеты Элемента.',
        presetTitle: 'Пресеты: {element}',
        presetHint: '«=» задаёт Ресурс, «+» прибавляет к текущему.'
    },
    en: {
        bgMinusHint: 'Background −1',
        bgPlusHint: 'Background +1. At the cap Instability rises and the Anomaly table is rolled.',
        plusHint: 'Resource +1. Ctrl+click: Element presets.',
        presetTitle: 'Presets: {element}',
        presetHint: '"=" sets the Resource, "+" adds to the current value.'
    }
};
for (const [lang, text] of Object.entries(TEXT)) {
    json('lang/' + lang + '.json', data => Object.assign(data.DHRES.GmWidget, text), 4);
}

replace('tests/gm-widget.test.mjs', "['collapse', 'openPanel', 'rollAnomaly', 'toggleAll']",
    "['bgMinus', 'bgPlus', 'collapse', 'openPanel', 'resMinus', 'resPlus', 'rollAnomaly', 'toggleAll']");

json('module.json', data => { data.version = '0.23.0'; }, 2);
json('package.json', data => { data.version = '0.23.0'; }, 2);
json('package-lock.json', data => { data.version = '0.23.0'; data.packages[''].version = '0.23.0'; }, 2);

if (errors.length) {
    console.error('Ничего не изменено. Не найдены места правок:\n- ' + errors.join('\n- '));
    process.exit(1);
}
for (const [path, text] of files) writeFileSync(path, crlf.has(path) ? text.replaceAll('\n', '\r\n') : text);
console.log('Готово: изменено файлов ' + files.size + '. Теперь npm test.');
