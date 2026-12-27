import test from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeSceneState,
    addBackground,
    removeBackground,
    anomalyPlan,
    setResource,
    setCap,
    resetSceneState
} from '../scripts/logic/background.mjs';
import { vesselMax, vesselState, powerMax, powerState, normalizeActorState } from '../scripts/logic/vessel.mjs';
import { EXTRA_ROLL_MODES } from '../scripts/constants.mjs';

const presets = {
    thin: { cap: 10 },
    normal: { cap: 30 },
    rich: { cap: 50 },
    superrich: { cap: 100 }
};
const world = { presets, presetId: 'normal', elementIds: ['fire', 'water'], startValues: { fire: 0, water: 2 } };
const fresh = () => normalizeSceneState(undefined, world);

test('пустая сцена получает Обычный Фон (30), Нестабильность 0 и стартовые Ресурсы', () => {
    const s = fresh();
    assert.deepEqual(s, {
        resources: { fire: 0, water: 2 },
        background: { value: 0, cap: 30, preset: 'normal' },
        instability: 0,
        notified: []
    });
});

test('сохранённый кап сцены важнее пресета по умолчанию', () => {
    const s = normalizeSceneState({ background: { cap: 50, preset: 'rich', value: 7 } }, world);
    assert.equal(s.background.cap, 50);
    assert.equal(s.background.value, 7);
});

test('мусор в данных приводится к корректным значениям', () => {
    const s = normalizeSceneState(
        { background: { cap: 10, value: 99 }, instability: -4, resources: { fire: 'x' } },
        world
    );
    assert.equal(s.background.value, 9);
    assert.equal(s.instability, 0);
    assert.equal(s.resources.fire, 0);
});

test('Фон растёт на 1 за трату и не вызывает Аномалию ниже капа', () => {
    const r = addBackground(fresh(), 1);
    assert.equal(r.state.background.value, 1);
    assert.equal(r.raised, false);
    assert.equal(r.anomaly, null);
});

test('на капе: Нестабильность +1, Фон 0, таблица нового уровня', () => {
    let s = normalizeSceneState({ background: { cap: 10, preset: 'thin', value: 9 } }, world);
    const r = addBackground(s, 1);
    assert.equal(r.raised, true);
    assert.equal(r.state.background.value, 0);
    assert.equal(r.state.instability, 1);
    assert.deepEqual(r.anomaly, { level: 1, tableLevel: 1, rolls: 1 });
});

test('перескок капа обнуляет Фон без переноса остатка', () => {
    const s = normalizeSceneState({ background: { cap: 10, preset: 'thin', value: 9 } }, world);
    const r = addBackground(s, 5);
    assert.equal(r.state.background.value, 0);
    assert.equal(r.state.instability, 1);
});

test('уровни 1–3: своя таблица, один бросок', () => {
    for (const level of [1, 2, 3]) {
        assert.deepEqual(anomalyPlan(level), { level, tableLevel: level, rolls: 1 });
    }
});

test('выше 3: таблица 3 уровня с дополнительными бросками', () => {
    assert.deepEqual(anomalyPlan(4), { level: 4, tableLevel: 3, rolls: 2 });
    assert.deepEqual(anomalyPlan(5), { level: 5, tableLevel: 3, rolls: 3 });
    assert.deepEqual(anomalyPlan(5, EXTRA_ROLL_MODES.SINGLE), { level: 5, tableLevel: 3, rolls: 2 });
});

test('уровень 0 планируется как ручной бросок таблицы 0', () => {
    assert.deepEqual(anomalyPlan(0), { level: 0, tableLevel: 0, rolls: 1 });
});

test('возврат Ресурса откатывает Фон, но не ниже 0 и не трогает Нестабильность', () => {
    let s = normalizeSceneState({ background: { cap: 10, preset: 'thin', value: 1 }, instability: 2 }, world);
    s = removeBackground(s, 5);
    assert.equal(s.background.value, 0);
    assert.equal(s.instability, 2);
});

test('кап: новый кап ниже значения Фона подтягивает значение вниз', () => {
    let s = normalizeSceneState({ background: { cap: 50, preset: 'rich', value: 40 } }, world);
    s = setCap(s, 10, 'thin');
    assert.equal(s.background.cap, 10);
    assert.equal(s.background.value, 9);
    assert.equal(s.background.preset, 'thin');
});

test('Ресурс элемента задаётся только для известных элементов', () => {
    const s = setResource(fresh(), 'fire', 3);
    assert.equal(s.resources.fire, 3);
    assert.throws(() => setResource(fresh(), 'void', 1));
});

test('Новая Сцена сбрасывает выбранное и возвращает стартовый Ресурс', () => {
    let s = normalizeSceneState(
        { background: { cap: 10, preset: 'thin', value: 6 }, instability: 2, resources: { fire: 5, water: 7 } },
        world
    );
    const all = resetSceneState(s, {}, world.startValues);
    assert.equal(all.background.value, 0);
    assert.equal(all.instability, 0);
    assert.deepEqual(all.resources, { fire: 0, water: 2 });

    const onlyBackground = resetSceneState(s, { instability: false, resources: false }, world.startValues);
    assert.equal(onlyBackground.background.value, 0);
    assert.equal(onlyBackground.instability, 2);
    assert.equal(onlyBackground.resources.fire, 5);
});

test('Сосуд: 2 на первом Ранге и +1 за каждый новый Ранг', () => {
    assert.deepEqual([1, 2, 3, 4].map(tier => vesselMax({ tier })), [2, 3, 4, 5]);
});

test('Сосуд: значение вручную важнее расчёта по Рангу', () => {
    assert.equal(vesselMax({ tier: 3, override: 6 }), 6);
    assert.equal(vesselMax({ tier: 3, override: 0 }), 0);
});

test('Сосуд: эффекты занимают места, при нехватке места перегрузка', () => {
    assert.deepEqual(vesselState({ max: 3, load: 1 }), { max: 3, load: 1, free: 2, overflow: 0 });
    assert.deepEqual(vesselState({ max: 2, load: 3 }), { max: 2, load: 3, free: 0, overflow: 1 });
    assert.deepEqual(vesselState({ max: 2 }), { max: 2, load: 0, free: 2, overflow: 0 });
});

test('Фокус: по умолчанию Сосуд плюс модификатор, иначе вручную', () => {
    assert.equal(powerMax({ vessel: 3 }), 3);
    assert.equal(powerMax({ vessel: 3, modifier: 2 }), 5);
    assert.equal(powerMax({ vessel: 3, modifier: -5 }), 0);
    assert.equal(powerMax({ vessel: 3, modifier: 2, override: 1 }), 1);
    assert.equal(powerMax({ vessel: 3, override: 0 }), 0);
});

test('Фокус: осталось и перерасход', () => {
    assert.deepEqual(powerState({ max: 3, used: 1 }), { max: 3, used: 1, free: 2, overflow: 0 });
    assert.deepEqual(powerState({ max: 2, used: 2 }), { max: 2, used: 2, free: 0, overflow: 0 });
    assert.deepEqual(powerState({ max: 2, used: 4 }), { max: 2, used: 4, free: 0, overflow: 2 });
});

test('Фокус и Сосуд независимы: трата меняет Фокус, Сосуд остаётся прежним', () => {
    const vessel = vesselState({ max: 2, load: 1 });
    const before = powerState({ max: powerMax({ vessel: vessel.max }), used: 0 });
    const after = powerState({ max: powerMax({ vessel: vessel.max }), used: 1 });
    assert.equal(before.free, 2);
    assert.equal(after.free, 1);
    assert.deepEqual(vesselState({ max: 2, load: 1 }), vessel);
});

test('по умолчанию Фокус равен Сосуду, но вручную значения расходятся', () => {
    const vessel = vesselMax({ tier: 2 });
    assert.equal(powerMax({ vessel }), vessel);
    const manualVessel = vesselMax({ tier: 2, override: 6 });
    assert.equal(powerMax({ vessel: manualVessel }), 6);
    assert.equal(powerMax({ vessel: manualVessel, override: 2 }), 2);
});

test('состояние персонажа: неизвестный Элемент сбрасывается в null', () => {
    const s = normalizeActorState({ element: 'void', used: '2', vesselOverride: '', powerOverride: 4 }, ['fire']);
    assert.deepEqual(s, { element: null, used: 2, vesselOverride: null, powerOverride: 4, seesAll: false });
});

test('состояние персонажа: старое управление Ресурсом читается как Фокус', () => {
    assert.equal(normalizeActorState({ controlOverride: 3 }, []).powerOverride, 3);
    assert.equal(normalizeActorState({ controlOverride: 3, powerOverride: 1 }, []).powerOverride, 1);
    // Сброс на «авто» не должен откатываться к старому значению.
    assert.equal(normalizeActorState({ controlOverride: 3, powerOverride: null }, []).powerOverride, null);
    assert.equal(normalizeActorState({ seesAll: 1 }, []).seesAll, true);
});

import { setInstability, setBackgroundValue } from '../scripts/logic/background.mjs';
import { planSpend, planReturn } from '../scripts/logic/actions.mjs';

const sceneWith = (resources, background = { cap: 10, preset: 'thin', value: 0 }, instability = 0) =>
    normalizeSceneState({ resources, background, instability }, world);

test('ручная правка Нестабильности и Фона: Фон остаётся ниже капа', () => {
    const s = sceneWith({});
    assert.equal(setInstability(s, 3).instability, 3);
    assert.equal(setInstability(s, -2).instability, 0);
    assert.equal(setBackgroundValue(s, 50).background.value, 9);
    assert.equal(setBackgroundValue(s, -1).background.value, 0);
});

test('трата: Ресурс сцены −1, Фон +1, расход Фокуса +1', () => {
    const plan = planSpend({ scene: sceneWith({ fire: 3 }), element: 'fire', power: { free: 2 } });
    assert.equal(plan.ok, true);
    assert.equal(plan.scene.resources.fire, 2);
    assert.equal(plan.scene.background.value, 1);
    assert.equal(plan.usedDelta, 1);
    assert.equal(plan.raised, false);
});

test('трата на капе поднимает Нестабильность и даёт план броска нового уровня', () => {
    const scene = sceneWith({ fire: 3 }, { cap: 10, preset: 'thin', value: 9 }, 2);
    const plan = planSpend({ scene, element: 'fire', power: { free: 1 } });
    assert.equal(plan.raised, true);
    assert.equal(plan.scene.instability, 3);
    assert.deepEqual(plan.anomaly, { level: 3, tableLevel: 3, rolls: 1 });
});

test('трата невозможна: нет Элемента, неизвестный Элемент, нет Ресурса на сцене', () => {
    const scene = sceneWith({ fire: 0, water: 2 });
    assert.deepEqual(planSpend({ scene, element: null, power: { free: 2 } }), { ok: false, reason: 'noElement' });
    assert.deepEqual(planSpend({ scene, element: 'void', power: { free: 2 } }), { ok: false, reason: 'unknownElement' });
    assert.deepEqual(planSpend({ scene, element: 'fire', power: { free: 2 } }), { ok: false, reason: 'noResource' });
});

test('Фокус исчерпан: Ресурс всё равно тратится, Фон растёт, за каждый Ресурс 1 Стресс, Фокус не меняется', () => {
    const scene = sceneWith({ water: 2 });
    const plan = planSpend({ scene, element: 'water', power: { free: 0 } });
    assert.equal(plan.ok, true);
    assert.equal(plan.stressCost, 1);
    assert.equal(plan.usedDelta, 0);
    assert.equal(plan.scene.resources.water, 1);
    assert.equal(plan.scene.background.value, 1);
});

test('Фокус остался: Стресс не нужен', () => {
    const plan = planSpend({ scene: sceneWith({ water: 2 }), element: 'water', power: { free: 1 } });
    assert.equal(plan.stressCost, 0);
});

test('Ресурс на сцене 0 важнее Стресса: умение применить нельзя даже с исчерпанным Фокусом', () => {
    const plan = planSpend({ scene: sceneWith({ fire: 0 }), element: 'fire', power: { free: 0 } });
    assert.deepEqual(plan, { ok: false, reason: 'noResource' });
});

test('возврат: Ресурс +1, Фон −1; Фокус восстанавливается только по запросу', () => {
    const scene = sceneWith({ fire: 1 }, { cap: 10, preset: 'thin', value: 4 });
    const plain = planReturn({ scene, element: 'fire', used: 2 });
    assert.equal(plain.scene.resources.fire, 2);
    assert.equal(plain.scene.background.value, 3);
    assert.equal(plain.usedDelta, 0);
    assert.equal(planReturn({ scene, element: 'fire', used: 2, restorePower: true }).usedDelta, -1);
    assert.equal(planReturn({ scene, element: 'fire', used: 0, restorePower: true }).usedDelta, 0);
});

test('возврат не отменяет Нестабильность', () => {
    const scene = sceneWith({ fire: 0 }, { cap: 10, preset: 'thin', value: 0 }, 2);
    const plan = planReturn({ scene, element: 'fire', used: 1 });
    assert.equal(plan.scene.instability, 2);
    assert.equal(plan.scene.background.value, 0);
});

import { buildElements, normalizeEnabled } from '../scripts/logic/elements.mjs';
import { readFileSync } from 'node:fs';

const domains = [
    { id: 'fire', label: 'Огонь', src: 'icons/fire.svg', color: '#e2680e', invertText: false },
    { id: 'water', label: 'Вода', src: 'icons/water.svg', color: '#a4a9a8', invertText: true },
    { id: 'arcana', label: 'Аркана', src: 'icons/arcana.svg', color: '#4e345b' }
];

test('элементы: только включённые домены, порядок как у доменов, название, иконка и цвет из домена', () => {
    const list = buildElements(domains, ['water', 'fire']);
    assert.deepEqual(list.map(el => el.id), ['fire', 'water']);
    assert.deepEqual(list[0], {
        id: 'fire', name: 'Огонь', src: 'icons/fire.svg', color: '#e2680e', invertText: false,
        startValue: 0, description: '', sources: '', mechanic: '', mechanicName: '', presets: []
    });
    assert.equal(list[1].invertText, true);
    assert.equal(list[1].color, '#a4a9a8');
});

test('элементы: ничего не включено — пустой список', () => {
    assert.deepEqual(buildElements(domains, []), []);
    assert.deepEqual(buildElements(domains, undefined), []);
});

test('элементы: включённый id без домена пропускается (домен удалили)', () => {
    assert.deepEqual(buildElements(domains, ['fire', 'ghost']).map(el => el.id), ['fire']);
});

test('элементы: четыре поля из хранилища, мусор и записи старого формата читаются', () => {
    const stored = {
        fire: {
            id: 'fire', order: 0, icon: 'fa-solid fa-fire', name: 'Старое имя', startValue: '3', mechanic: 'Текст',
            description: 'Пламя', sources: 'Костры'
        },
        water: { startValue: 'x', mechanic: 42, description: 7, sources: null }
    };
    const [fire, water] = buildElements(domains, ['fire', 'water'], stored);
    assert.equal(fire.name, 'Огонь');
    assert.equal(fire.startValue, 3);
    assert.equal(fire.mechanic, 'Текст');
    assert.equal(fire.description, 'Пламя');
    assert.equal(fire.sources, 'Костры');
    assert.equal(water.startValue, 0);
    assert.equal(water.mechanic, '');
    assert.equal(water.description, '');
    assert.equal(water.sources, '');
});

test('список включённых: только непустые строки без повторов', () => {
    assert.deepEqual(normalizeEnabled(['fire', 'fire', '', 5, null, 'water']), ['fire', 'water']);
    assert.deepEqual(normalizeEnabled(undefined), []);
    assert.deepEqual(normalizeEnabled({ fire: true }), []);
});

test('у каждого языка есть источники и механика Огня по умолчанию', () => {
    for (const lang of ['ru', 'en']) {
        const dict = JSON.parse(readFileSync(new URL(`../lang/${lang}.json`, import.meta.url), 'utf-8'));
        assert.ok(dict.DHRES.Elements.fire.mechanic, `${lang}: нет текста механики Огня`);
        assert.ok(dict.DHRES.Elements.fire.sources, `${lang}: нет источников Огня`);
        assert.ok(dict.DHRES.Picker.title, `${lang}: нет заголовка окна «Доступные элементы»`);
    }
});

import { sumChanges } from '../scripts/logic/effects.mjs';
import { EFFECT_KEYS, MODULE_ID } from '../scripts/constants.mjs';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

test('ключи свойств эффектов выглядят как флаги модуля', () => {
    for (const key of Object.values(EFFECT_KEYS)) assert.ok(key.startsWith(`flags.${MODULE_ID}.`), key);
    assert.equal(new Set(Object.values(EFFECT_KEYS)).size, 5);
});

test('свойства эффектов: суммируются только изменения нужного ключа типа «Добавить»', () => {
    const effects = [
        { changes: [{ key: EFFECT_KEYS.POWER_BONUS, type: 'add', value: 1 }] },
        { changes: [{ key: EFFECT_KEYS.POWER_BONUS, type: 'add', value: '2' }, { key: 'system.evasion', type: 'add', value: 9 }] },
        { changes: [{ key: EFFECT_KEYS.POWER_BONUS, type: 'override', value: 50 }] },
        { changes: [{ key: EFFECT_KEYS.POWER_BONUS, value: -1 }] },
        { changes: [{ key: EFFECT_KEYS.POWER_BONUS, type: 'add', value: 'мусор' }] },
        {}
    ];
    assert.equal(sumChanges(effects, EFFECT_KEYS.POWER_BONUS), 2);
    assert.equal(sumChanges(effects, EFFECT_KEYS.VESSEL_LOAD), 0);
    assert.equal(sumChanges(undefined, EFFECT_KEYS.POWER_BONUS), 0);
});

test('свойства эффектов: нагрузка Сосуда умножается на заряды, модификатор нет', () => {
    const effects = [
        { stacks: 3, changes: [{ key: EFFECT_KEYS.VESSEL_LOAD, type: 'add', value: 1 }, { key: EFFECT_KEYS.POWER_BONUS, type: 'add', value: 1 }] },
        { changes: [{ key: EFFECT_KEYS.VESSEL_LOAD, type: 'add', value: 2 }] },
        { stacks: 0, changes: [{ key: EFFECT_KEYS.VESSEL_LOAD, type: 'add', value: 1 }] }
    ];
    assert.equal(sumChanges(effects, EFFECT_KEYS.VESSEL_LOAD, { perStack: true }), 3 + 2 + 1);
    assert.equal(sumChanges(effects, EFFECT_KEYS.VESSEL_LOAD), 4);
    assert.equal(sumChanges(effects, EFFECT_KEYS.POWER_BONUS), 1);
});

test('нагрузка эффектов вместе с Фокусом: модификатор поднимает максимум, нагрузка не меняет его', () => {
    const vessel = vesselState({ max: 2, load: 3 });
    const power = powerState({ max: powerMax({ vessel: vessel.max, modifier: 1 }), used: 0 });
    assert.equal(vessel.overflow, 1);
    assert.equal(power.max, 3);
    assert.equal(power.free, 3);
});

/* ---------- вкладка механик в листе персонажа ---------- */

const root = new URL('..', import.meta.url);

import { mechanicLines, buildMechanicsView, buildMagicView, textParagraphs } from '../scripts/logic/mechanics.mjs';
import { installSheetTab } from '../scripts/logic/sheet-tab.mjs';
import { MECHANICS_TAB_ID } from '../scripts/constants.mjs';
import { MECHANICS_TEMPLATE } from '../scripts/apps/mechanics-tab.mjs';
import { existsSync } from 'node:fs';

test('текст механики: строки без пустых, заглавная первая строка становится заголовком', () => {
    assert.deepEqual(mechanicLines('РЕСУРС ОГНЯ\r\n\r\n  От источников пламени \nПо умолчанию 0'), [
        { text: 'РЕСУРС ОГНЯ', title: true },
        { text: 'От источников пламени', title: false },
        { text: 'По умолчанию 0', title: false }
    ]);
});

test('текст механики: не заголовок, если строка одна, есть строчные буквы или нет букв', () => {
    assert.deepEqual(mechanicLines('РЕСУРС ОГНЯ'), [{ text: 'РЕСУРС ОГНЯ', title: false }]);
    assert.equal(mechanicLines('Ресурс огня\nТекст')[0].title, false);
    assert.equal(mechanicLines('123\nТекст')[0].title, false);
});

test('текст механики: не строка или пустой текст дают пустой список', () => {
    assert.deepEqual(mechanicLines(undefined), []);
    assert.deepEqual(mechanicLines(null), []);
    assert.deepEqual(mechanicLines(42), []);
    assert.deepEqual(mechanicLines(' \n \r\n'), []);
});

test('вкладка: без Элемента данных нет, с Элементом берутся готовые тексты всех полей', () => {
    assert.deepEqual(buildMechanicsView(null), { hasElement: false, hasText: false, hasMagic: false });

    const view = buildMechanicsView({
        id: 'fire', name: 'Огонь', src: 'icons/fire.svg', color: '#e2680e', invertText: false, startValue: 2,
        mechanic: 'свой текст', displayMechanic: 'ТИТУЛ\nстрока',
        description: 'Пламя', displayDescription: 'Пламя пляшет\n\nи гаснет', displaySources: 'Костры\nФакелы'
    });
    assert.equal(view.hasElement, true);
    assert.equal(view.name, 'Огонь');
    assert.equal(view.neutral, 2);
    assert.equal(view.hasText, true);
    assert.deepEqual(view.description, ['Пламя пляшет', 'и гаснет']);
    assert.deepEqual(view.sources, ['Костры', 'Факелы']);
    assert.deepEqual(view.mechanic.map(line => line.text), ['ТИТУЛ', 'строка']);
    assert.equal(view.hasDescription && view.hasSources && view.hasMechanic, true);
});

test('вкладка: без display-полей берутся сохранённые, пустые поля помечаются, а пустой Элемент hasText = false', () => {
    const base = { id: 'water', name: 'Вода' };
    const filled = buildMechanicsView({ ...base, mechanic: 'Приливы', description: 'Море', sources: 'Дождь' });
    assert.deepEqual(filled.mechanic, [{ text: 'Приливы', title: false }]);
    assert.deepEqual(filled.description, ['Море']);
    assert.deepEqual(filled.sources, ['Дождь']);
    const empty = buildMechanicsView({ ...base, mechanic: '' });
    assert.equal(empty.hasText, false);
    assert.equal(empty.hasDescription || empty.hasSources || empty.hasMechanic, false);
    assert.equal(empty.neutral, 0);
    assert.equal(empty.color, '#555555');
    assert.equal(empty.src, '');
});

test('вкладка: показатели Сосуда и Фокуса берутся из getMagic, модификаторы со знаком', () => {
    const magic = {
        vessel: { max: 3, load: 1, free: 2, overflow: 0, modifier: 1 },
        power: { max: 4, used: 1, free: 3, overflow: 0, modifier: -2 }
    };
    const view = buildMechanicsView({ id: 'fire', name: 'Огонь' }, magic);
    assert.equal(view.hasMagic, true);
    assert.deepEqual(view.vessel, { load: 1, max: 3, overflow: 0, modifier: '+1' });
    assert.deepEqual(view.power, { free: 3, max: 4, used: 1, modifier: '-2' });

    const none = buildMechanicsView({ id: 'fire', name: 'Огонь' });
    assert.equal(none.hasMagic, false);
    assert.equal(none.vessel, undefined);
    assert.equal(buildMagicView({ vessel: { max: 2 } }), null);
    assert.equal(buildMagicView({ vessel: { max: 2, modifier: 0 }, power: { max: 2 } }).vessel.modifier, '');
});

test('текст в абзацы: без пустых строк, не строка даёт пустой список', () => {
    assert.deepEqual(textParagraphs(' Один \r\n\r\nДва\n'), ['Один', 'Два']);
    assert.deepEqual(textParagraphs(undefined), []);
    assert.deepEqual(textParagraphs(5), []);
});

test('вкладка: источники и механика Огня по умолчанию на обоих языках записаны без заголовка', () => {
    for (const lang of ['ru', 'en']) {
        const dict = JSON.parse(readFileSync(new URL(`../lang/${lang}.json`, import.meta.url), 'utf-8'));
        const view = buildMechanicsView({
            id: 'fire', name: 'Fire',
            displaySources: dict.DHRES.Elements.fire.sources, displayMechanic: dict.DHRES.Elements.fire.mechanic
        });
        assert.equal(view.sources.length, 1, lang);
        assert.equal(view.mechanic.length, 2, lang);
        assert.equal(view.mechanic[0].title, false, lang);
    }
});

/** Лист-заглушка: те же статические PARTS и TABS и _preparePartContext, что у листа системы. */
function fakeSheet() {
    class Sheet {
        static PARTS = { features: { id: 'features', template: 'features.hbs' } };
        static TABS = { primary: { tabs: [{ id: 'features' }], initial: 'features', labelPrefix: 'PREFIX' } };
        async _preparePartContext(partId, context) {
            (context.visited ??= []).push(partId);
            return context;
        }
    }
    return Sheet;
}
const tabConfig = prepare => ({
    partId: MECHANICS_TAB_ID, template: 'x.hbs', label: 'DHRES.Tab.mechanics', scrollable: ['.dhres-mechanics'], prepare
});

test('установка вкладки: часть и вкладка дописываются, остальные части не меняются', async () => {
    const Sheet = fakeSheet();
    assert.equal(installSheetTab(Sheet, tabConfig(() => {})), true);
    assert.deepEqual(Sheet.PARTS[MECHANICS_TAB_ID], {
        id: MECHANICS_TAB_ID, template: 'x.hbs', scrollable: ['.dhres-mechanics']
    });
    assert.deepEqual(Sheet.TABS.primary.tabs, [{ id: 'features' }, { id: MECHANICS_TAB_ID, label: 'DHRES.Tab.mechanics' }]);
    assert.deepEqual(Object.keys(Sheet.PARTS), ['features', MECHANICS_TAB_ID]);
    assert.equal(Sheet.TABS.primary.labelPrefix, 'PREFIX');
});

test('установка вкладки: повторный вызов ничего не дублирует и не оборачивает контекст второй раз', async () => {
    const Sheet = fakeSheet();
    let calls = 0;
    installSheetTab(Sheet, tabConfig(() => { calls++; }));
    assert.equal(installSheetTab(Sheet, tabConfig(() => { calls++; })), true);
    assert.equal(Sheet.TABS.primary.tabs.filter(tab => tab.id === MECHANICS_TAB_ID).length, 1);

    const context = await new Sheet()._preparePartContext(MECHANICS_TAB_ID, {});
    assert.deepEqual(context.visited, [MECHANICS_TAB_ID]);
    assert.equal(calls, 1);
});

test('установка вкладки: данные кладутся только в контекст своей части, прежняя логика листа работает', async () => {
    const Sheet = fakeSheet();
    installSheetTab(Sheet, tabConfig((sheet, context) => { context.dhresMechanics = { ok: true, sheet }; }));
    const sheet = new Sheet();

    const other = await sheet._preparePartContext('features', {});
    assert.deepEqual(other, { visited: ['features'] });

    const own = await sheet._preparePartContext(MECHANICS_TAB_ID, {});
    assert.equal(own.dhresMechanics.ok, true);
    assert.equal(own.dhresMechanics.sheet, sheet);
    assert.deepEqual(own.visited, [MECHANICS_TAB_ID]);
});

test('установка вкладки: лист без PARTS или TABS не ломается, вкладка не добавляется', () => {
    assert.equal(installSheetTab(undefined, tabConfig(() => {})), false);
    assert.equal(installSheetTab(class {}, tabConfig(() => {})), false);
    class NoTabs { static PARTS = {}; static TABS = {}; }
    assert.equal(installSheetTab(NoTabs, tabConfig(() => {})), false);
    assert.deepEqual(NoTabs.PARTS, {});
});

test('вкладка: шаблон лежит по указанному пути и берёт класс и атрибуты вкладки из tabs.<id>', () => {
    const relative = MECHANICS_TEMPLATE.replace(`modules/${MODULE_ID}/`, '');
    assert.ok(existsSync(new URL(relative, root)), `нет файла ${relative}`);
    const html = readFileSync(new URL(relative, root), 'utf-8');
    for (const field of ['cssClass', 'id', 'group']) {
        assert.ok(html.includes(`tabs.${MECHANICS_TAB_ID}.${field}`), `в шаблоне нет tabs.${MECHANICS_TAB_ID}.${field}`);
    }
    assert.ok(html.includes('data-tab='), 'у секции нет data-tab');
    assert.ok(html.includes('class="tab '), 'у секции нет класса tab');
});

test('вкладка: стили вкладки привязаны к её id, а ключ названия есть в обоих языках', () => {
    assert.ok(readFileSync(new URL('styles/panel.css', root), 'utf-8').includes(`.tab.${MECHANICS_TAB_ID} `));
    for (const lang of ['ru', 'en']) {
        const dict = JSON.parse(readFileSync(new URL(`lang/${lang}.json`, root), 'utf-8'));
        assert.ok(dict.DHRES.Tab.mechanics, `${lang}: нет названия вкладки`);
    }
});

/* ---------- локализация ---------- */

const readJson = path => JSON.parse(readFileSync(new URL(path, root), 'utf-8'));
const flatten = (obj, prefix = '') =>
    Object.entries(obj).flatMap(([key, value]) =>
        value && typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [`${prefix}${key}`]
    );
const walk = dir =>
    readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : [path];
    });

test('локализация: в ru и en одинаковый набор ключей', () => {
    const ru = flatten(readJson('lang/ru.json')).sort();
    const en = flatten(readJson('lang/en.json')).sort();
    assert.deepEqual(ru, en);
});

test('локализация: все ключи DHRES.*, упомянутые в скриптах и шаблонах, есть в словаре', () => {
    // В набор входят и листья, и все родительские пути: ключ может собираться шаблонной строкой
    // с подстановкой (DHRES.Circles.options.${option}.name), поэтому упоминаться в скриптах
    // может и промежуточная часть пути.
    const dict = readJson('lang/ru.json');
    const keys = new Set(flatten(dict));
    const addPrefixes = (obj, prefix = '') => {
        for (const [key, value] of Object.entries(obj)) {
            if (value && typeof value === 'object') {
                const path = prefix ? `${prefix}.${key}` : key;
                keys.add(path);
                addPrefixes(value, path);
            }
        }
    };
    addPrefixes(dict);
    const files = [...walk(new URL('scripts', root).pathname), ...walk(new URL('templates', root).pathname)];
    const missing = [];
    for (const file of files) {
        const text = readFileSync(file, 'utf-8');
        for (const [key] of text.matchAll(/DHRES(?:\.[A-Za-z0-9_]+)+/g)) {
            // Ключи, собираемые шаблонной строкой с подстановкой (DHRES.Boost.fail.${reason}),
            // обрезаются по последней подстановке: проверяется статический префикс.
            const [staticKey] = key.split(/\.\$\{[^}]+\}$/);
            if (!keys.has(staticKey) && !keys.has(key)) missing.push(`${file.split('/').slice(-2).join('/')}: ${key}`);
        }
    }
    assert.deepEqual(missing, []);
});

test('локализация: в словаре нет старых названий «управление Ресурсом»', () => {
    for (const lang of ['ru', 'en']) {
        const keys = flatten(readJson(`lang/${lang}.json`));
        assert.ok(!keys.some(key => /control/i.test(key)), `${lang}: остались ключи control`);
    }
});

/* ---------- 0.7.0: модификатор Сосуда ---------- */

test('Сосуд: модификатор от эффектов повышает и понижает показатель, но не ниже 0', () => {
    assert.equal(vesselMax({ tier: 1, modifier: 1 }), 3);
    assert.equal(vesselMax({ tier: 2, modifier: 2 }), 5);
    assert.equal(vesselMax({ tier: 1, modifier: -1 }), 1);
    assert.equal(vesselMax({ tier: 1, modifier: -9 }), 0);
});

test('Сосуд: значение вручную перекрывает и Ранг, и модификатор', () => {
    assert.equal(vesselMax({ tier: 3, modifier: 2, override: 4 }), 4);
});

test('Сосуд: модификатор поднимает и Фокус по умолчанию, а нагрузка эффектами показатель не меняет', () => {
    const max = vesselMax({ tier: 1, modifier: 1 });
    const vessel = vesselState({ max, load: 2 });
    assert.deepEqual(vessel, { max: 3, load: 2, free: 1, overflow: 0 });
    assert.equal(powerMax({ vessel: vessel.max }), 3);
});

test('ключ vesselBonus отличается от vesselLoad и суммируется без зарядов', () => {
    assert.notEqual(EFFECT_KEYS.VESSEL_BONUS, EFFECT_KEYS.VESSEL_LOAD);
    const effects = [
        { stacks: 3, changes: [{ key: EFFECT_KEYS.VESSEL_BONUS, type: 'add', value: 1 }] },
        { changes: [{ key: EFFECT_KEYS.VESSEL_BONUS, type: 'add', value: -2 }, { key: EFFECT_KEYS.VESSEL_LOAD, type: 'add', value: 5 }] }
    ];
    assert.equal(sumChanges(effects, EFFECT_KEYS.VESSEL_BONUS), -1);
    assert.equal(sumChanges(effects, EFFECT_KEYS.VESSEL_LOAD, { perStack: true }), 5);
});

/* ---------- 0.7.0: виджет, видящий весь Фон ---------- */

import { visibleResourceLines } from '../scripts/logic/widget.mjs';

test('виджет: в списке «видит весь Фон» только Элементы с Ресурсом больше 0', () => {
    const elements = [
        { id: 'fire', name: 'Огонь', src: 'f.svg', color: '#e2680e' },
        { id: 'water', name: 'Вода', invertText: true },
        { id: 'earth', name: 'Земля' }
    ];
    const lines = visibleResourceLines(elements, { fire: 3, water: 0, earth: 1 }, 'earth');
    assert.deepEqual(lines.map(line => line.name), ['Огонь', 'Земля']);
    assert.deepEqual(lines.map(line => line.resource), [3, 1]);
    assert.deepEqual(lines.map(line => line.own), [false, true]);
    assert.equal(lines[1].color, '#555555');
});

test('виджет: Ресурс 0, отрицательный, мусор или отсутствие данных не попадают в список', () => {
    const elements = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
    assert.deepEqual(visibleResourceLines(elements, { a: 0, b: -2, c: 'x' }), []);
    assert.deepEqual(visibleResourceLines(elements, undefined), []);
    assert.deepEqual(visibleResourceLines(undefined, {}), []);
});

/* ---------- 0.7.0: уведомления о Фоне ---------- */

import {
    NOTICE_IDS,
    NOTICE_AUDIENCES,
    DEFAULT_NOTICES,
    normalizeNotices,
    thresholdNotices,
    audienceIncludes,
    formatNotice,
    reachesPercent,
    detectNotices
} from '../scripts/logic/notices.mjs';

const noticeScene = (value, cap = 30, instability = 0, notified = []) =>
    normalizeSceneState({ background: { cap, preset: 'custom', value }, instability, notified }, world);
const defaultThresholds = () => thresholdNotices(normalizeNotices());

test('уведомления: по умолчанию три уведомления, включены, для всех, отметки 50 и 75', () => {
    const cfg = normalizeNotices();
    assert.equal(cfg.duration, 6);
    assert.deepEqual(Object.keys(cfg.items), [NOTICE_IDS.MID, NOTICE_IDS.HIGH, NOTICE_IDS.INSTABILITY]);
    assert.equal(cfg.items.backgroundMid.threshold, 50);
    assert.equal(cfg.items.backgroundHigh.threshold, 75);
    assert.equal('threshold' in cfg.items.instability, false);
    for (const item of Object.values(cfg.items)) {
        assert.equal(item.enabled, true);
        assert.equal(item.audience, NOTICE_AUDIENCES.ALL);
        assert.equal(item.text, '');
    }
    assert.deepEqual(defaultThresholds(), [{ id: 'backgroundMid', threshold: 50 }, { id: 'backgroundHigh', threshold: 75 }]);
});

test('уведомления: сохранённые правки читаются, мусор заменяется значениями по умолчанию', () => {
    const cfg = normalizeNotices({
        duration: 500,
        items: {
            backgroundMid: { enabled: false, threshold: 120, audience: 'nobody', text: 'Своё' },
            backgroundHigh: { threshold: 'x', audience: 'gm', text: 7 },
            instability: { enabled: 'yes', audience: 'seers' }
        }
    });
    assert.equal(cfg.duration, 60);
    assert.deepEqual(cfg.items.backgroundMid, { enabled: false, audience: 'all', text: 'Своё', threshold: 99 });
    assert.deepEqual(cfg.items.backgroundHigh, { enabled: true, audience: 'gm', text: '', threshold: 75 });
    assert.deepEqual(cfg.items.instability, { enabled: true, audience: 'seers', text: '' });
    assert.equal(normalizeNotices({ duration: 0 }).duration, 1);
    assert.equal(normalizeNotices({ items: { backgroundMid: { threshold: 0 } } }).items.backgroundMid.threshold, 1);
    assert.deepEqual(thresholdNotices(cfg), [{ id: 'backgroundHigh', threshold: 75 }]);
});

test('уведомления: кому показывать', () => {
    assert.equal(audienceIncludes('all', {}), true);
    assert.equal(audienceIncludes('gm', { isGM: false, seesAll: true }), false);
    assert.equal(audienceIncludes('gm', { isGM: true }), true);
    assert.equal(audienceIncludes('seers', { isGM: false, seesAll: false }), false);
    assert.equal(audienceIncludes('seers', { isGM: false, seesAll: true }), true);
    assert.equal(audienceIncludes('seers', { isGM: true }), true);
});

test('уведомления: метки {percent}, {value}, {cap}, {level} подставляются, неизвестные остаются', () => {
    assert.equal(formatNotice('Фон {percent}% ({value}/{cap}), уровень {level}, {x}', { percent: 50, value: 15, cap: 30, level: 2 }),
        'Фон 50% (15/30), уровень 2, {x}');
    assert.equal(formatNotice(undefined), '');
});

test('уведомления: отметка достигается точно, без округления', () => {
    assert.equal(reachesPercent({ value: 15, cap: 30 }, 50), true);
    assert.equal(reachesPercent({ value: 14, cap: 30 }, 50), false);
    assert.equal(reachesPercent({ value: 7, cap: 10 }, 75), false);
    assert.equal(reachesPercent({ value: 8, cap: 10 }, 75), true);
});

test('уведомления: трата, пересёкшая 50 %, даёт одно уведомление и отмечает его показанным', () => {
    const before = noticeScene(14);
    const after = addBackground(before, 1).state;
    const { scene, fired } = detectNotices(before, after, defaultThresholds());
    assert.deepEqual(fired.map(item => item.id), ['backgroundMid']);
    assert.equal(fired[0].percent, 50);
    assert.deepEqual(scene.notified, ['backgroundMid']);
});

test('уведомления: между отметками и до первой ничего не срабатывает', () => {
    const before = noticeScene(3);
    assert.deepEqual(detectNotices(before, addBackground(before, 1).state, defaultThresholds()).fired, []);
    const mid = noticeScene(16);
    assert.deepEqual(detectNotices(mid, addBackground(mid, 1).state, defaultThresholds()).fired, []);
});

test('уведомления: 75 % срабатывает отдельно от 50 %', () => {
    const before = noticeScene(22, 30, 0, ['backgroundMid']);
    const { scene, fired } = detectNotices(before, addBackground(before, 1).state, defaultThresholds());
    assert.deepEqual(fired.map(item => item.id), ['backgroundHigh']);
    assert.deepEqual(scene.notified.sort(), ['backgroundHigh', 'backgroundMid']);
});

test('уведомления: возврат Ресурса и повторная трата не повторяют уведомление', () => {
    let state = noticeScene(14);
    let result = detectNotices(state, addBackground(state, 1).state, defaultThresholds());
    assert.equal(result.fired.length, 1);
    state = result.scene;

    const returned = removeBackground(state, 1);
    assert.deepEqual(returned.notified, ['backgroundMid']);
    result = detectNotices(returned, addBackground(returned, 1).state, defaultThresholds());
    assert.deepEqual(result.fired, []);
});

test('уведомления: перескок через обе отметки показывает только высшую, обе считаются показанными', () => {
    const before = noticeScene(10);
    const after = setBackgroundValue(before, 25);
    const { scene, fired } = detectNotices(before, after, defaultThresholds());
    assert.deepEqual(fired.map(item => item.id), ['backgroundHigh']);
    assert.deepEqual(scene.notified.sort(), ['backgroundHigh', 'backgroundMid']);
});

test('уведомления: рост Нестабильности даёт своё уведомление и начинает новый круг Фона', () => {
    const before = noticeScene(29, 30, 1, ['backgroundMid', 'backgroundHigh']);
    const { state: after } = addBackground(before, 1);
    const { scene, fired } = detectNotices(before, after, defaultThresholds());
    assert.deepEqual(fired.map(item => item.id), ['instability']);
    assert.equal(fired[0].level, 2);
    assert.deepEqual(scene.notified, []);
    assert.equal(scene.background.value, 0);

    // в новом круге 50 % снова срабатывает
    const next = detectNotices(scene, addBackground({ ...scene, background: { ...scene.background, value: 14 } }, 1).state, defaultThresholds());
    assert.deepEqual(next.fired.map(item => item.id), ['backgroundMid']);
});

test('уведомления: на капе Фон не даёт уведомление об отметке вместе с уведомлением о Нестабильности', () => {
    const before = noticeScene(9, 10);
    const { state: after } = addBackground(before, 1);
    const { fired } = detectNotices(before, after, defaultThresholds());
    assert.deepEqual(fired.map(item => item.id), ['instability']);
});

test('уведомления: выключенные отметки не срабатывают и не помечаются показанными', () => {
    const cfg = normalizeNotices({ items: { backgroundMid: { enabled: false } } });
    const before = noticeScene(14);
    const { scene, fired } = detectNotices(before, addBackground(before, 1).state, thresholdNotices(cfg));
    assert.deepEqual(fired, []);
    assert.deepEqual(scene.notified, []);
});

test('уведомления: ручное понижение Фона взводит отметки выше нового значения, обычный возврат нет', () => {
    const before = noticeScene(24, 30, 0, ['backgroundMid', 'backgroundHigh']);
    const lowered = setBackgroundValue(before, 16);
    const manual = detectNotices(before, lowered, defaultThresholds(), { rearm: true });
    assert.deepEqual(manual.scene.notified, ['backgroundMid']);
    const plain = detectNotices(before, lowered, defaultThresholds());
    assert.deepEqual(plain.scene.notified.sort(), ['backgroundHigh', 'backgroundMid']);

    const zeroed = detectNotices(before, setBackgroundValue(before, 0), defaultThresholds());
    assert.deepEqual(zeroed.scene.notified, []);
});

test('уведомления: сохранённое состояние сцены читает notified без мусора, «Новая Сцена» его очищает', () => {
    const s = normalizeSceneState({ notified: ['backgroundMid', 'backgroundMid', 5, ''] }, world);
    assert.deepEqual(s.notified, ['backgroundMid']);
    assert.deepEqual(normalizeSceneState({ notified: 'x' }, world).notified, []);
    assert.deepEqual(resetSceneState(s, {}, world.startValues).notified, []);
    assert.deepEqual(resetSceneState(s, { background: false }, world.startValues).notified, ['backgroundMid']);
});

test('уведомления: трата Ресурса возвращает сработавшие уведомления в плане', () => {
    const scene = sceneWith({ fire: 3 }, { cap: 10, preset: 'thin', value: 4 });
    const plan = planSpend({ scene, element: 'fire', power: { free: 2 }, thresholds: defaultThresholds() });
    assert.deepEqual(plan.notices.map(item => item.id), ['backgroundMid']);
    assert.deepEqual(plan.scene.notified, ['backgroundMid']);
    assert.deepEqual(planSpend({ scene, element: 'fire', power: { free: 2 } }).notices, []);

    const full = sceneWith({ fire: 3 }, { cap: 10, preset: 'thin', value: 9 }, 2);
    const raised = planSpend({ scene: full, element: 'fire', power: { free: 1 }, thresholds: defaultThresholds() });
    assert.deepEqual(raised.notices.map(item => item.id), ['instability']);
    assert.equal(raised.notices[0].level, 3);
});

test('уведомления: у каждого есть название, текст и варианты аудитории на обоих языках, ключи записаны в defaults', async () => {
    const { DEFAULT_NOTICE_TEXT_KEYS, NOTICE_LABEL_KEYS, NOTICE_AUDIENCE_KEYS } = await import('../scripts/defaults.mjs');
    for (const id of Object.keys(DEFAULT_NOTICES)) {
        assert.ok(DEFAULT_NOTICE_TEXT_KEYS[id], `нет ключа текста для ${id}`);
        assert.ok(NOTICE_LABEL_KEYS[id], `нет ключа названия для ${id}`);
    }
    for (const audience of Object.values(NOTICE_AUDIENCES)) assert.ok(NOTICE_AUDIENCE_KEYS[audience], audience);
    for (const lang of ['ru', 'en']) {
        const dict = JSON.parse(readFileSync(new URL(`../lang/${lang}.json`, import.meta.url), 'utf-8'));
        for (const id of Object.keys(DEFAULT_NOTICES)) {
            assert.ok(dict.DHRES.Notices[id].text.length > 0, `${lang}: нет текста ${id}`);
            assert.ok(!/\d/.test(dict.DHRES.Notices[id].text), `${lang}: в тексте по умолчанию для всех нет цифр Фона`);
        }
    }
});

/* ---------- 0.7.0: вкладка в листе Daggerheart Sleek UI ---------- */

import { installSleekTab } from '../scripts/logic/sleek-tab.mjs';

/** Лист-заглушка Sleek UI: свой список вкладок this.tabs, _prepareContext и _onRender, как у настоящего. */
function fakeSleekSheet() {
    class Sheet {
        tabs = {};
        _savedScrollPosition = 40;
        async _prepareContext() {
            if (Object.keys(this.tabs).length === 0) {
                this.tabs = { features: { id: 'features', active: true }, effects: { id: 'effects', active: false } };
            }
            return { tabs: this.tabs, original: true };
        }
        _onRender() {
            this.rendered = (this.rendered ?? 0) + 1;
        }
    }
    return Sheet;
}

/** Контейнер .tab-content из одних данных: хранит вставленный HTML и удаляет панели по селектору. */
function fakeHost() {
    const host = { panes: [], scrollTop: 0 };
    host.querySelectorAll = () => ({ forEach: callback => host.panes.splice(0).forEach(() => callback({ remove() {} })) });
    host.insertAdjacentHTML = (position, html) => {
        assert.equal(position, 'beforeend');
        host.panes.push(html);
    };
    return host;
}

const sleekConfig = renderPane => ({ tabId: MECHANICS_TAB_ID, tab: { label: 'Ресурс', icon: 'fa-solid fa-hat-wizard' }, renderPane });

test('Sleek UI: вкладка дописывается в this.tabs последней, остальные вкладки и их порядок не меняются', async () => {
    const Sheet = fakeSleekSheet();
    assert.equal(installSleekTab(Sheet, sleekConfig(async () => '<div>x</div>')), true);
    const sheet = new Sheet();
    const context = await sheet._prepareContext({});
    assert.equal(context.original, true);
    assert.deepEqual(Object.keys(sheet.tabs), ['features', 'effects', MECHANICS_TAB_ID]);
    assert.equal(context.tabs, sheet.tabs);
    assert.deepEqual(sheet.tabs[MECHANICS_TAB_ID], { id: MECHANICS_TAB_ID, active: false, label: 'Ресурс', icon: 'fa-solid fa-hat-wizard' });

    await sheet._prepareContext({});
    assert.deepEqual(Object.keys(sheet.tabs), ['features', 'effects', MECHANICS_TAB_ID]);
});

test('Sleek UI: содержимое готовится и вставляется только пока вкладка активна', async () => {
    const Sheet = fakeSleekSheet();
    let calls = 0;
    installSleekTab(Sheet, sleekConfig(async () => { calls++; return '<div data-tab="dhresMechanics">pane</div>'; }));
    const sheet = new Sheet();
    const host = fakeHost();
    sheet.element = { querySelector: selector => (selector === '.tab-content' ? host : null) };

    await sheet._prepareContext({});
    sheet._onRender({}, {});
    assert.equal(calls, 0);
    assert.deepEqual(host.panes, []);
    assert.equal(sheet.rendered, 1);

    for (const key of Object.keys(sheet.tabs)) sheet.tabs[key].active = key === MECHANICS_TAB_ID;
    await sheet._prepareContext({});
    sheet._onRender({}, {});
    assert.equal(calls, 1);
    assert.deepEqual(host.panes, ['<div data-tab="dhresMechanics">pane</div>']);
    assert.equal(host.scrollTop, 40);
    assert.equal(sheet.rendered, 2);

    // перерисовка не дублирует панель
    await sheet._prepareContext({});
    sheet._onRender({}, {});
    assert.equal(host.panes.length, 1);

    // переключение на другую вкладку убирает панель
    sheet.tabs[MECHANICS_TAB_ID].active = false;
    sheet.tabs.features.active = true;
    await sheet._prepareContext({});
    sheet._onRender({}, {});
    assert.deepEqual(host.panes, []);
});

test('Sleek UI: повторная установка ничего не оборачивает второй раз, лист без нужных методов пропускается', async () => {
    const Sheet = fakeSleekSheet();
    let calls = 0;
    const config = sleekConfig(async () => { calls++; return 'x'; });
    installSleekTab(Sheet, config);
    assert.equal(installSleekTab(Sheet, config), true);
    const sheet = new Sheet();
    sheet.element = { querySelector: () => fakeHost() };
    await sheet._prepareContext({});
    sheet.tabs[MECHANICS_TAB_ID].active = true;
    await sheet._prepareContext({});
    assert.equal(calls, 1);

    assert.equal(installSleekTab(undefined, config), false);
    assert.equal(installSleekTab(class {}, config), false);
});

test('Sleek UI: подкласс без собственных методов не ломается, лист без this.tabs не получает вкладку', async () => {
    class Plain {
        async _prepareContext() { return { plain: true }; }
        _onRender() {}
    }
    installSleekTab(Plain, sleekConfig(async () => 'x'));
    const sheet = new Plain();
    assert.deepEqual(await sheet._prepareContext({}), { plain: true });
    assert.doesNotThrow(() => sheet._onRender({}, {}));
});

test('Sleek UI: шаблоны вкладки на месте, общее содержимое подключено как partial, у панели есть data-tab', () => {
    const content = 'templates/mechanics-content.hbs';
    const sleek = 'templates/mechanics-sleek.hbs';
    const system = 'templates/mechanics-tab.hbs';
    for (const path of [content, sleek, system]) assert.ok(existsSync(new URL(path, root)), `нет файла ${path}`);
    const partial = `{{> "modules/${MODULE_ID}/${content}"}}`;
    assert.ok(readFileSync(new URL(sleek, root), 'utf-8').includes(partial), 'Sleek: нет partial');
    assert.ok(readFileSync(new URL(system, root), 'utf-8').includes(partial), 'система: нет partial');
    const sleekHtml = readFileSync(new URL(sleek, root), 'utf-8');
    assert.ok(sleekHtml.includes(`data-tab="${MECHANICS_TAB_ID}"`));
    assert.ok(sleekHtml.includes('tab-pane'));

    const html = readFileSync(new URL(content, root), 'utf-8');
    for (const field of ['description', 'sources', 'mechanic', 'neutral', 'vessel', 'power']) {
        assert.ok(html.includes(`dhresMechanics.${field}`), `в содержимом вкладки нет ${field}`);
    }
});

test('панель и вкладка: подписи полей Элемента на русском названы так, как их назвал автор', () => {
    const ru = readJson('lang/ru.json').DHRES;
    assert.equal(ru.Panel.elementDescription, 'Описание Элемента');
    assert.equal(ru.Panel.elementStart, 'Нейтральная Сцена');
    assert.equal(ru.Panel.elementSources, 'Распространённые Источники');
    assert.equal(ru.Panel.elementMechanic, 'Уникальная Механика');
    assert.equal(ru.Mechanics.description, ru.Panel.elementDescription);
    assert.equal(ru.Mechanics.neutral, ru.Panel.elementStart);
    assert.equal(ru.Mechanics.sources, ru.Panel.elementSources);
    assert.equal(ru.Mechanics.mechanic, ru.Panel.elementMechanic);
});

/* ---------- 0.8.0: Фокус не уходит в минус, возврат Shift+ПКМ ---------- */

import { setChange, hasChange } from '../scripts/logic/effect-toggle.mjs';

/** Прогон нескольких трат и возвратов так, как их применяет data/actions.mjs: потрачено меняется на usedDelta. */
function playPower({ max, resources, spends, returns }) {
    let used = 0;
    let scene = sceneWith({ fire: resources }, { cap: 1000, preset: 'custom', value: 0 });
    const free = () => powerState({ max, used }).free;
    for (let i = 0; i < spends; i++) {
        const plan = planSpend({ scene, element: 'fire', power: { free: free() } });
        assert.equal(plan.ok, true);
        scene = plan.scene;
        used += plan.usedDelta;
    }
    const afterSpends = { used, free: free() };
    const freeAfterReturn = [];
    for (let i = 0; i < returns; i++) {
        const plan = planReturn({ scene, element: 'fire', restorePower: true, used, max });
        scene = plan.scene;
        used += plan.usedDelta;
        freeAfterReturn.push(free());
    }
    return { afterSpends, freeAfterReturn, used, scene };
}

test('Фокус: повторные траты за Стресс не уводят «потрачено» выше максимума', () => {
    const { afterSpends } = playPower({ max: 2, resources: 10, spends: 6, returns: 0 });
    assert.deepEqual(afterSpends, { used: 2, free: 0 });
});

test('Shift+ПКМ после траты за Стресс сразу возвращает Фокус по одной единице', () => {
    const { freeAfterReturn, scene } = playPower({ max: 2, resources: 10, spends: 6, returns: 3 });
    assert.deepEqual(freeAfterReturn, [1, 2, 2]);
    assert.equal(scene.resources.fire, 7);
});

test('Shift+ПКМ при полном Фокусе его не увеличивает: «потрачено» не уходит ниже 0', () => {
    const plan = planReturn({ scene: sceneWith({ fire: 1 }), element: 'fire', restorePower: true, used: 0, max: 2 });
    assert.equal(plan.usedDelta, 0);
    assert.equal(planReturn({ scene: sceneWith({ fire: 1 }), element: 'fire', restorePower: true, used: 1, max: 2 }).usedDelta, -1);
});

test('Shift+ПКМ убирает старый перерасход: потрачено сначала приводится к максимуму', () => {
    const scene = sceneWith({ fire: 1 });
    // в данных осталось «потрачено 5» при максимуме 2: после одного возврата должно быть 1, а не 4
    assert.equal(planReturn({ scene, element: 'fire', restorePower: true, used: 5, max: 2 }).usedDelta, -4);
    // без максимума поведение прежнее
    assert.equal(planReturn({ scene, element: 'fire', restorePower: true, used: 5 }).usedDelta, -1);
    // максимум 0: потрачено просто обнуляется
    assert.equal(planReturn({ scene, element: 'fire', restorePower: true, used: 2, max: 0 }).usedDelta, -2);
});

test('ПКМ без Shift Фокус не трогает', () => {
    const plan = planReturn({ scene: sceneWith({ fire: 1 }), element: 'fire', restorePower: false, used: 2, max: 2 });
    assert.equal(plan.usedDelta, 0);
});

test('обработчики data/actions.mjs передают максимум Фокуса в planReturn', () => {
    const source = readFileSync(new URL('scripts/data/actions.mjs', root), 'utf-8');
    assert.equal(source.match(/max: getPower\(actor\)\.max/g)?.length, 2);
});

/* ---------- 0.8.0: чекбокс «Занимает место в Сосуде» в окне эффекта ---------- */

const LOAD = EFFECT_KEYS.VESSEL_LOAD;

test('чекбокс эффекта: включение дописывает vesselLoad +1 типа «Добавить», остальные изменения целы', () => {
    const other = { key: 'system.evasion', type: 'add', value: 2 };
    const next = setChange([other], LOAD, true, { initial: { phase: 'initial', priority: null } });
    assert.deepEqual(next, [other, { phase: 'initial', priority: null, key: LOAD, type: 'add', value: 1 }]);
    assert.equal(hasChange(next, LOAD), true);
});

test('чекбокс эффекта: повторное включение ничего не дублирует и не затирает число, заданное вручную', () => {
    const manual = [{ key: LOAD, type: 'add', value: 3 }];
    assert.deepEqual(setChange(manual, LOAD, true), manual);
    assert.equal(sumChanges([{ changes: setChange(manual, LOAD, true) }], LOAD), 3);
});

test('чекбокс эффекта: выключение убирает только vesselLoad типа «Добавить»', () => {
    const changes = [
        { key: LOAD, type: 'add', value: 1 },
        { key: EFFECT_KEYS.POWER_BONUS, type: 'add', value: 1 },
        { key: LOAD, type: 'override', value: 9 },
        { key: LOAD, value: 2 }
    ];
    assert.deepEqual(setChange(changes, LOAD, false), [
        { key: EFFECT_KEYS.POWER_BONUS, type: 'add', value: 1 },
        { key: LOAD, type: 'override', value: 9 }
    ]);
    assert.deepEqual(setChange(undefined, LOAD, false), []);
    assert.equal(hasChange(undefined, LOAD), false);
});

test('чекбокс эффекта: включённое изменение считается Сосудом (value 1, с зарядами умножается)', () => {
    const changes = setChange([], LOAD, true);
    assert.equal(sumChanges([{ stacks: 3, changes }], LOAD, { perStack: true }), 3);
});

test('чекбокс эффекта: хук подключён в main.mjs, ключи названия есть в обоих языках', () => {
    assert.ok(readFileSync(new URL('scripts/main.mjs', root), 'utf-8').includes('registerEffectSheetToggle()'));
    const source = readFileSync(new URL('scripts/apps/effect-sheet.mjs', root), 'utf-8');
    assert.ok(source.includes('EFFECT_KEYS.VESSEL_LOAD') && source.includes('data-tab="changes"'));
    for (const lang of ['ru', 'en']) {
        const dict = readJson(`lang/${lang}.json`).DHRES.EffectSheet;
        assert.ok(dict.vesselLoad && dict.vesselLoadHint, lang);
        assert.ok(dict.vesselLoadHint.includes(LOAD), `${lang}: в подсказке нет ключа ${LOAD}`);
    }
});

/* ---------- 0.8.0: каждый раздел настроек открывается своей кнопкой ---------- */

test('настройки модуля: у каждого раздела своя кнопка с названием, подписью и подсказкой на обоих языках', () => {
    const source = readFileSync(new URL('scripts/settings.mjs', root), 'utf-8');
    const menus = [...source.matchAll(/menu\('(\w+)'/g)].map(match => match[1]);
    assert.deepEqual(menus, ['panel', 'elements', 'elementsData', 'tables', 'noticeSettings']);
    for (const lang of ['ru', 'en']) {
        const settings = readJson(`lang/${lang}.json`).DHRES.Settings;
        for (const key of menus) {
            for (const field of ['name', 'label', 'hint']) assert.ok(settings[key]?.[field], `${lang}: Settings.${key}.${field}`);
        }
    }
});

test('окна разделов: шаблон на месте, поля data-change обрабатываются, у окна есть заголовок на обоих языках', () => {
    const windows = [
        { file: 'scripts/apps/tables-window.mjs', template: 'templates/tables.hbs', title: 'tables' },
        { file: 'scripts/apps/elements-editor.mjs', template: 'templates/elements-editor.hbs', title: 'elements' },
        { file: 'scripts/apps/notices-settings.mjs', template: 'templates/notices-settings.hbs', title: 'notices' }
    ];
    for (const { file, template, title } of windows) {
        const code = readFileSync(new URL(file, root), 'utf-8');
        assert.ok(code.includes(template.replace('templates/', 'templates/')), `${file}: нет шаблона ${template}`);
        assert.ok(existsSync(new URL(template, root)), `нет файла ${template}`);
        const html = readFileSync(new URL(template, root), 'utf-8');
        for (const [, name] of html.matchAll(/data-change="(\w+)"/g)) {
            assert.ok(code.includes(`'${name}'`), `${file}: не обрабатывается поле ${name}`);
        }
        for (const [, name] of html.matchAll(/data-action="(\w+)"/g)) {
            assert.ok(code.includes(`${name}:`), `${file}: нет действия ${name}`);
        }
        for (const lang of ['ru', 'en']) assert.ok(readJson(`lang/${lang}.json`).DHRES.Windows[title], `${lang}: Windows.${title}`);
    }
});

test('панель: разделы настроек вынесены, вместо них кнопки открытия окон, остальные поля панели обрабатываются', () => {
    const html = readFileSync(new URL('templates/panel.hbs', root), 'utf-8');
    const code = readFileSync(new URL('scripts/apps/panel.mjs', root), 'utf-8');
    for (const gone of ['data-change="table"', 'data-change="elementStart"', 'data-change="noticeText"', 'resetNotices']) {
        assert.ok(!html.includes(gone), `в панели остался ${gone}`);
    }
    const sections = [...html.matchAll(/data-section="(\w+)"/g)].map(match => match[1]);
    assert.deepEqual(sections, ['elements', 'tables', 'notices']);
    for (const section of sections) assert.ok(code.includes(`${section}: open`), `в панели нет открытия окна ${section}`);
    for (const [, name] of html.matchAll(/data-change="(\w+)"/g)) assert.ok(code.includes(`case '${name}'`), `панель: поле ${name}`);
    for (const [, name] of html.matchAll(/data-action="(\w+)"/g)) assert.ok(code.includes(`${name}:`), `панель: действие ${name}`);
});

/* ---------- 0.9.0: пресеты Ресурса и окно «Ресурс сцены» ---------- */

import {
    NEUTRAL_PRESET_ID,
    normalizeResourcePresets,
    addPreset,
    updatePreset,
    removePreset,
    presetChoices,
    resolveResource
} from '../scripts/logic/resource-presets.mjs';
import { groupByElement, selectBase, toggleMod, setManual, buildSetupRows } from '../scripts/logic/scene-setup.mjs';
import { setResources } from '../scripts/logic/background.mjs';
import { sceneParticipants, sceneAdversaries } from '../scripts/data/scene-setup.mjs';
import { SETTINGS } from '../scripts/constants.mjs';

const waterPresets = [
    { id: 'pond', name: 'Рядом водоём', mode: 'add', value: 5 },
    { id: 'rain', name: 'Дождь', mode: 'add', value: 3 },
    { id: 'desert', name: 'Пустыня', mode: 'set', value: 0 }
];

test('пресеты Ресурса: мусор отбрасывается, «Задать» не уходит в минус, «Прибавить» может', () => {
    assert.deepEqual(normalizeResourcePresets(undefined), []);
    assert.deepEqual(normalizeResourcePresets('x'), []);
    const list = normalizeResourcePresets([
        { id: 'a', name: 'А', mode: 'set', value: -4 },
        { id: 'b', name: 'Б', mode: 'add', value: '-2' },
        { id: 'b', name: 'Повтор', mode: 'add', value: 9 },
        { id: '', name: 'Без id' },
        { id: NEUTRAL_PRESET_ID, name: 'Занято' },
        { id: 'c', mode: 'странный', value: 'x' },
        null
    ]);
    assert.deepEqual(list, [
        { id: 'a', name: 'А', mode: 'set', value: 0 },
        { id: 'b', name: 'Б', mode: 'add', value: -2 },
        { id: 'c', name: '', mode: 'add', value: 0 }
    ]);
});

test('пресеты Ресурса: добавление, правка и удаление не трогают остальные', () => {
    let list = addPreset([], { id: 'pond', name: 'Рядом водоём', mode: 'add', value: 5 });
    list = addPreset(list, { id: 'desert', name: 'Пустыня', mode: 'set', value: 0 });
    assert.deepEqual(list.map(item => item.id), ['pond', 'desert']);
    list = updatePreset(list, 'pond', { value: 7, name: 'Озеро' });
    assert.deepEqual(list[0], { id: 'pond', name: 'Озеро', mode: 'add', value: 7 });
    assert.equal(list[1].name, 'Пустыня');
    assert.deepEqual(updatePreset(list, 'ghost', { value: 1 }), list);
    // смена режима на «Задать» убирает отрицательное значение
    const switched = updatePreset([{ id: 'x', name: 'Х', mode: 'add', value: -3 }], 'x', { mode: 'set' });
    assert.deepEqual(switched, [{ id: 'x', name: 'Х', mode: 'set', value: 0 }]);
    assert.deepEqual(removePreset(switched, 'x'), []);
    assert.deepEqual(removePreset(undefined, 'x'), []);
});

test('пресеты Ресурса: основы (Нейтральная Сцена и «Задать») отдельно от прибавок', () => {
    const { bases, mods } = presetChoices({ startValue: 2, presets: waterPresets });
    assert.deepEqual(bases.map(base => [base.id, base.value]), [[NEUTRAL_PRESET_ID, 2], ['desert', 0]]);
    assert.equal(bases[0].neutral, true);
    assert.deepEqual(mods.map(mod => [mod.id, mod.value]), [['pond', 5], ['rain', 3]]);
    assert.deepEqual(presetChoices({}).bases.map(base => base.value), [0]);
});

test('Ресурс по пресетам: основа плюс прибавки, не ниже 0', () => {
    const input = { startValue: 2, presets: waterPresets };
    assert.equal(resolveResource(input), 2);
    assert.equal(resolveResource({ ...input, modIds: ['pond'] }), 7);
    assert.equal(resolveResource({ ...input, modIds: ['pond', 'rain'] }), 10);
    assert.equal(resolveResource({ ...input, baseId: 'desert', modIds: ['rain'] }), 3);
    // неизвестная основа считается Нейтральной Сценой; неизвестная прибавка и пресет «Задать» как прибавка пропускаются
    assert.equal(resolveResource({ ...input, baseId: 'ghost', modIds: ['ghost', 'desert'] }), 2);
    const dry = [{ id: 'dry', name: 'Засуха', mode: 'add', value: -9 }];
    assert.equal(resolveResource({ startValue: 3, presets: dry, modIds: ['dry'] }), 0);
    assert.equal(resolveResource(), 0);
});

test('Элементы: пресеты Ресурса читаются из хранилища, мусор отбрасывается', () => {
    const stored = {
        water: { presets: [{ id: 'pond', name: 'Рядом водоём', mode: 'add', value: 5 }, { name: 'Без id' }] },
        fire: { presets: 'x' }
    };
    const [fire, water] = buildElements(domains, ['fire', 'water'], stored);
    assert.deepEqual(water.presets, [{ id: 'pond', name: 'Рядом водоём', mode: 'add', value: 5 }]);
    assert.deepEqual(fire.presets, []);
});

test('Ресурс нескольких Элементов одной записью: неизвестные пропускаются, значения не ниже 0', () => {
    assert.deepEqual(setResources(fresh(), { fire: 4, water: -3, void: 9 }).resources, { fire: 4, water: 0 });
    assert.deepEqual(setResources(fresh(), undefined).resources, { fire: 0, water: 2 });
});

test('участники сцены: Элементы в порядке списка, повторы схлопываются, без Элемента пропускаются', () => {
    const participants = [
        { name: 'Аэлита', element: 'water' },
        { name: 'Гоблин', element: 'fire' },
        { name: 'Гоблин', element: 'fire' },
        { name: 'Гоблин', element: 'fire' },
        { name: 'Жрец', element: 'fire' },
        { name: 'Страж', element: null },
        { name: 'Призрак', element: 'death' }
    ];
    assert.deepEqual(groupByElement(participants, ['fire', 'water', 'earth']), [
        { id: 'fire', users: ['Гоблин ×3', 'Жрец'] },
        { id: 'water', users: ['Аэлита'] }
    ]);
    assert.deepEqual(groupByElement(undefined, ['fire']), []);
});

const setupElements = [
    { id: 'fire', startValue: 0, presets: [] },
    { id: 'water', startValue: 2, presets: waterPresets },
    { id: 'earth', startValue: 1, presets: [] }
];
const setupWho = [
    { name: 'Аэлита', element: 'water' },
    { name: 'Гоблин', element: 'fire' }
];

test('окно «Ресурс сцены»: по умолчанию только Элементы участников, с showAll все', () => {
    const rows = buildSetupRows({ elements: setupElements, participants: setupWho, resources: { fire: 0, water: 7, earth: 1 } });
    assert.deepEqual(rows.map(row => row.id), ['fire', 'water']);
    assert.deepEqual(rows.map(row => row.value), [0, 2]);
    assert.equal(rows[1].current, 7);
    assert.deepEqual(rows[1].users, ['Аэлита']);
    const all = buildSetupRows({ elements: setupElements, participants: setupWho, showAll: true });
    assert.deepEqual(all.map(row => row.id), ['fire', 'water', 'earth']);
    assert.deepEqual(all[2].users, []);
    assert.deepEqual(buildSetupRows({ elements: setupElements, participants: [] }), []);
    assert.deepEqual(buildSetupRows(), []);
});

test('окно «Ресурс сцены»: основа и прибавки пересчитывают итог, ручное число держится до смены выбора', () => {
    const water = selections =>
        buildSetupRows({ elements: setupElements, participants: setupWho, selections }).find(row => row.id === 'water');
    const selections = {};
    selections.water = toggleMod(selections.water, 'pond', true);
    assert.equal(water(selections).value, 7);
    selections.water = toggleMod(selections.water, 'rain', true);
    assert.equal(water(selections).value, 10);

    selections.water = setManual(selections.water, '4');
    assert.equal(water(selections).value, 4);
    assert.equal(water(selections).computed, 10);

    selections.water = selectBase(selections.water, 'desert');
    assert.equal(water(selections).value, 8);
    selections.water = toggleMod(selections.water, 'pond', false);
    assert.deepEqual(water(selections).modIds, ['rain']);
    assert.equal(water(selections).value, 3);

    selections.water = setManual(selections.water, '-5');
    assert.equal(water(selections).value, 0);
    selections.water = setManual(selections.water, '');
    assert.equal(water(selections).value, 3);
    selections.water = setManual(selections.water, 'abc');
    assert.equal(water(selections).value, 3);
});

test('окно «Ресурс сцены»: удалённые пресеты в выборе игнорируются', () => {
    const selections = { water: { baseId: 'gone', modIds: ['gone', 'pond'] } };
    const water = buildSetupRows({ elements: setupElements, participants: setupWho, selections }).find(row => row.id === 'water');
    assert.equal(water.baseId, NEUTRAL_PRESET_ID);
    assert.deepEqual(water.modIds, ['pond']);
    assert.equal(water.value, 7);
});

test('участники сцены: берутся токены, у актёров которых выбран доступный Элемент', () => {
    const actorWith = element => ({ getFlag: () => ({ element }) });
    const scene = {
        tokens: [
            { name: 'Аэлита', actor: actorWith('water') },
            { name: '', actor: { name: 'Гоблин-маг', getFlag: () => ({ element: 'fire' }) } },
            { name: 'Бродяга', actor: actorWith('void') },
            { name: 'Страж', actor: { getFlag: () => undefined } },
            { name: 'Пустой токен', actor: null }
        ]
    };
    assert.deepEqual(sceneParticipants(scene, ['fire', 'water']), [
        { name: 'Аэлита', element: 'water' },
        { name: 'Гоблин-маг', element: 'fire' }
    ]);
    assert.deepEqual(sceneParticipants(null, ['fire']), []);
});

test('противники сцены: по одному на исходного актёра, токены считаются, по алфавиту', () => {
    const actors = new Map();
    globalThis.game = { actors, i18n: { lang: 'ru' } };
    try {
        const goblin = { id: 'g', name: 'Гоблин', type: 'adversary' };
        const archer = { id: 'a', name: 'Арбалетчик', type: 'adversary' };
        const hero = { id: 'h', name: 'Герой', type: 'character' };
        actors.set('a', archer);
        const scene = {
            tokens: [
                { baseActor: goblin },
                { baseActor: goblin },
                { baseActor: hero },
                { baseActor: null, actorId: 'a' },
                { baseActor: null, actorId: 'missing' }
            ]
        };
        assert.deepEqual(sceneAdversaries(scene).map(entry => [entry.actor.name, entry.tokens]), [['Арбалетчик', 1], ['Гоблин', 2]]);
    } finally {
        delete globalThis.game;
    }
});

test('окно «Ресурс сцены»: шаблоны на месте, поля и кнопки обрабатываются, ключи есть в обоих языках', () => {
    const code = readFileSync(new URL('scripts/apps/scene-setup.mjs', root), 'utf-8');
    for (const template of ['templates/scene-setup.hbs', 'templates/scene-setup-footer.hbs']) {
        assert.ok(existsSync(new URL(template, root)), `нет файла ${template}`);
        assert.ok(code.includes(template), `окно не подключает ${template}`);
        const html = readFileSync(new URL(template, root), 'utf-8');
        for (const [, name] of html.matchAll(/data-change="(\w+)"/g)) assert.ok(code.includes(`case '${name}'`), `не обрабатывается поле ${name}`);
        for (const [, name] of html.matchAll(/data-action="(\w+)"/g)) assert.ok(code.includes(`${name}:`), `нет действия ${name}`);
    }
    for (const lang of ['ru', 'en']) {
        const dict = readJson(`lang/${lang}.json`).DHRES;
        assert.ok(dict.Windows.sceneSetup, `${lang}: Windows.sceneSetup`);
        assert.ok(dict.Settings.promptOnActivate.name && dict.Settings.promptOnActivate.hint, `${lang}: настройка запроса при активации`);
    }
});

test('запуск сцены: окно открывается после «Новой Сцены» и при активации сцены, настройка включена по умолчанию', () => {
    const read = path => readFileSync(new URL(path, root), 'utf-8');
    assert.ok(read('scripts/apps/panel.mjs').includes('openSceneSetup(canvas.scene)'));
    assert.ok(read('scripts/apps/panel.mjs').includes('setupResource:'));
    assert.ok(read('scripts/main.mjs').includes('registerSceneActivationPrompt()'));
    const setup = read('scripts/apps/scene-setup.mjs');
    assert.ok(setup.includes("Hooks.on('updateScene'") && setup.includes('changed?.active !== true'));
    assert.ok(setup.includes('SETTINGS.PROMPT_ON_ACTIVATE'));
    const settings = read('scripts/settings.mjs');
    assert.match(settings, /register\(SETTINGS\.PROMPT_ON_ACTIVATE, \{[^}]*default: true/s);
    assert.equal(new Set(Object.values(SETTINGS)).size, Object.keys(SETTINGS).length);
});

/* ---------- 0.14.0: Элементы по умолчанию ---------- */

import { defaultElementKey } from '../scripts/logic/elements.mjs';
import { DEFAULT_ELEMENTS } from '../scripts/defaults.mjs';

test('Элементы по умолчанию: 15 штук, у каждого есть описание и механика на обоих языках', () => {
    assert.equal(Object.keys(DEFAULT_ELEMENTS).length, 15);
    for (const lang of ['ru', 'en']) {
        const dict = readJson(`lang/${lang}.json`).DHRES.Elements;
        for (const [key, entry] of Object.entries(DEFAULT_ELEMENTS)) {
            assert.ok(dict[key].description && dict[key].mechanic, `${lang}: ${key}`);
            assert.equal(Boolean(entry.sources), Boolean(dict[key].sources), `${lang}: источники ${key}`);
        }
    }
});

test('Элементы по умолчанию: homebrew-домен находится по названию, id важнее, чужой домен не совпадает', () => {
    const key = (id, name) => defaultElementKey({ id, name }, DEFAULT_ELEMENTS);
    assert.equal(key('fire', 'Что угодно'), 'fire');
    assert.equal(key('a1', 'Лед'), 'ice');
    assert.equal(key('a2', 'Пространство (Врата)'), 'space');
    assert.equal(key('a3', 'Космос / Судьба'), 'cosmos');
    assert.equal(key('arcana', 'Аркана'), null);
    assert.deepEqual(['air', 'space', 'time', 'fire'].map(k => DEFAULT_ELEMENTS[k].startValue), [2, 1, 1, 0]);
});
