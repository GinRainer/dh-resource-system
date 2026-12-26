/**
 * Автоматический Ресурс из состояний на сцене: каждые 10 стаков Горения (на любых токенах сцены суммарно)
 * дают +5 Ресурса Огня. Состояние Горение создаётся в Convenient Effects (со стаками Daggerheart); как оно
 * называется, задаёт мировая настройка «Названия Горения».
 *
 * Работает только на клиенте активного GM (он единственный пишет в сцену). Пересчёт идёт при любых изменениях
 * эффектов и токенов, при активации сцены и при открытии мира. Стаки считаются по токенам сцены: у связанного
 * токена эффекты общие с актёром (актёр с несколькими токенами считается один раз), у несвязанных свои.
 * Правила описаны в logic/auto-resource.mjs.
 *
 * Если ничего не происходит, смотрите строку «Автоматика Ресурса» в панели GM и api.automation.debug():
 * они показывают, какой Элемент найден, сколько эффектов подошло и какие эффекты есть на токенах сцены.
 */
import { MODULE_ID, FLAGS, CE_MODULE_ID } from '../constants.mjs';
import { STACK_SOURCES } from '../defaults.mjs';
import {
    parseNames,
    effectMatches,
    effectStacks,
    stackBonus,
    planAutoSync,
    normalizeAutoState,
    resolveElementId
} from '../logic/auto-resource.mjs';
import { assertGM } from './permissions.mjs';
import { getSceneState } from './scene-state.mjs';
import { elementsCollection } from './collections.mjs';

const sceneFlag = key => `flags.${MODULE_ID}.${key}`;
const MAX_SEEN = 12;

export const getAutoState = scene => normalizeAutoState(scene?.getFlag(MODULE_ID, FLAGS.AUTO_STATE));

/** Эффект в простом виде для logic/auto-resource.mjs. */
const toPlain = effect => ({
    name: effect.name,
    statuses: Array.from(effect.statuses ?? []),
    ceId: effect.flags?.[CE_MODULE_ID]?.ceEffectId,
    disabled: Boolean(effect.disabled),
    stacks: effect.system?.stacking ? effect.system.stacking.value : null
});

/**
 * Разбор эффектов на токенах сцены: сколько стаков нужного состояния и какие эффекты там вообще есть.
 * Связанный актёр с несколькими токенами считается один раз, у несвязанных токенов эффекты свои.
 * @returns {{ stacks: number, matched: number, seen: { name: string, ceId: string, statuses: string[], stacks: number|null, matched: boolean }[] }}
 */
export function inspectScene(scene, names) {
    const visited = new Set();
    const seen = new Map();
    let stacks = 0;
    let matched = 0;
    for (const token of scene?.tokens ?? []) {
        const actor = token.actor;
        if (!actor) continue;
        const key = token.actorLink ? `actor:${actor.id}` : `token:${token.id}`;
        if (visited.has(key)) continue;
        visited.add(key);
        for (const effect of actor.effects ?? []) {
            const plain = toPlain(effect);
            const isMatch = effectMatches(plain, names);
            if (isMatch) {
                matched += 1;
                stacks += effectStacks(plain);
            }
            const label = `${plain.name}|${plain.ceId ?? ''}|${plain.statuses.join(',')}`;
            if (!seen.has(label) && seen.size < MAX_SEEN) {
                seen.set(label, {
                    name: plain.name ?? '',
                    ceId: plain.ceId ?? '',
                    statuses: plain.statuses,
                    stacks: plain.stacks,
                    matched: isMatch
                });
            }
        }
    }
    return { stacks, matched, seen: [...seen.values()] };
}

/** Сколько стаков состояния с такими названиями на сцене суммарно. */
export const countStacks = (scene, names) => inspectScene(scene, names).stacks;

const settingText = (key, fallback = '') => {
    const value = game.settings.get(MODULE_ID, key);
    return typeof value === 'string' ? value : fallback;
};

/**
 * Состояние источников на сцене, всегда по одной строке на источник (даже если он не работает):
 * [{ source, elementId, elementName, names, stacks, matched, target, applied, seen }].
 * elementId равен null, если Элемент для источника не найден (автоматика тогда ничего не делает).
 */
export function describeAutoSources(scene) {
    if (!scene) return [];
    const elements = elementsCollection.list();
    const { resources } = getSceneState(scene);
    const { applied } = getAutoState(scene);
    return STACK_SOURCES.map(source => {
        const resolved = resolveElementId(elements, {
            preferred: settingText(source.elementSetting),
            fallbackId: source.element,
            labels: source.elementLabels
        });
        const elementId = resolved && resolved in resources ? resolved : null;
        const names = parseNames(settingText(source.namesSetting));
        const found = inspectScene(scene, names);
        return {
            source,
            elementId,
            elementName: elements.find(element => element.id === elementId)?.name ?? '',
            names,
            stacks: found.stacks,
            matched: found.matched,
            target: stackBonus(found.stacks, source),
            applied: elementId ? (applied[elementId] ?? 0) : 0,
            seen: found.seen
        };
    });
}

/**
 * Приводит Ресурс сцены в соответствие со стаками: к Ресурсу Элемента прибавляется (или вычитается)
 * разница между тем, что положено сейчас, и тем, что уже было добавлено. Пишет только при изменении.
 * @returns {Promise<object|null>} план или null, если синхронизация не выполнялась
 */
export async function syncAutoResources(scene = canvas?.scene) {
    if (!scene || !game.user.isActiveGM) return null;

    const state = getSceneState(scene);
    const targets = {};
    for (const row of describeAutoSources(scene)) {
        if (!row.elementId) continue;
        targets[row.elementId] = (targets[row.elementId] ?? 0) + row.target;
    }
    const plan = planAutoSync({ resources: state.resources, applied: getAutoState(scene).applied, targets });
    if (!plan.changed) return plan;

    // Одна запись: Ресурс и «сколько уже добавлено» не могут разойтись.
    await scene.update({
        [sceneFlag(FLAGS.SCENE_STATE)]: { ...state, resources: plan.resources },
        [sceneFlag(FLAGS.AUTO_STATE)]: { applied: plan.applied }
    });
    console.log(`${MODULE_ID} | автоматика Ресурса на сцене «${scene.name}»:`, plan.deltas);
    return plan;
}

/**
 * Забывает, сколько автоматика уже добавила (для этих Элементов, по умолчанию для всех), и пересчитывает.
 * Нужно, когда Ресурс заменяется целиком («Новая Сцена», окно «Ресурс сцены»): после замены автоматика
 * заново добавляет свою долю поверх нового значения.
 */
export async function resetAutoApplied(scene, elementIds = null) {
    assertGM();
    const { applied } = getAutoState(scene);
    // Ключи не удаляются, а обнуляются: запись во флаги сливает объекты, а «0 добавлено» значит то же, что «не добавлено».
    const next = { ...applied };
    for (const id of elementIds ?? Object.keys(applied)) next[id] = 0;
    await scene.update({ [sceneFlag(FLAGS.AUTO_STATE)]: { applied: next } });
    return syncAutoResources(scene);
}

/**
 * Диагностика для консоли: что видит автоматика на сцене. Печатает таблицы и возвращает те же данные.
 *   game.modules.get('dh-resource-system').api.automation.debug()
 */
export function debugAutoSources(scene = canvas?.scene) {
    const rows = describeAutoSources(scene);
    for (const row of rows) {
        console.log(`${MODULE_ID} | ${row.source.id}: Элемент`, row.elementId ?? 'НЕ НАЙДЕН', '| названия', row.names,
            '| подошло эффектов', row.matched, '| стаков', row.stacks, '| положено +', row.target, '| добавлено +', row.applied);
        console.table(row.seen);
    }
    return rows;
}

/* ---------- подключение ---------- */

let queue = Promise.resolve();

/** Пересчёт для сцены, которую смотрит клиент, и для активной сцены. Запросы идут по очереди. */
function syncAll() {
    const scenes = new Set([canvas?.scene, game.scenes?.active].filter(Boolean));
    queue = queue.then(async () => {
        for (const scene of scenes) {
            try {
                await syncAutoResources(scene);
            } catch (error) {
                console.error(`${MODULE_ID} | не удалось пересчитать Ресурс по состояниям`, error);
            }
        }
    });
    return queue;
}

export const requestAutoSync = foundry.utils.debounce(() => syncAll(), 300);

/** Пересчёт при изменениях эффектов и токенов, при смене сцены и при запуске мира. */
export function registerAutoResource() {
    const hooks = ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect', 'createToken', 'deleteToken', 'canvasReady'];
    for (const hook of hooks) Hooks.on(hook, () => requestAutoSync());
    Hooks.on('updateScene', (scene, changed) => {
        if (changed?.active === true) requestAutoSync();
    });
    requestAutoSync();
}
