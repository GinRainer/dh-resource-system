/**
 * Базовый Ресурс личных Элементов и кнопки «добрать Ресурс».
 *
 * База считается один раз за Сцену (кости не перебрасываются, Надежда берётся на старте) и записывается
 * в личный Ресурс сцены. Пишет и бросает кости только GM.
 */
import { MODULE_ID, FLAGS, SETTINGS } from '../constants.mjs';
import { DEFAULT_ELEMENTS } from '../defaults.mjs';
import { defaultElementKey } from '../logic/elements.mjs';
import { elementBase, baseDie, planBoost, tierDie, activeFoundations, BOOSTS } from '../logic/element-base.mjs';
import { assertGM } from './permissions.mjs';
import { elementsCollection } from './collections.mjs';
import { getActorState } from './actor-state.mjs';
import { personalCasters, personalKey, getActorSceneState, saveActorSceneState } from './personal.mjs';

const dice = actor => ({
    ice: tierDie(game.settings.get(MODULE_ID, SETTINGS.ICE_DIE), actor.system?.tier),
    fate: tierDie(game.settings.get(MODULE_ID, SETTINGS.FATE_DIE), actor.system?.tier)
});

export function elementKeyOf(actor) {
    const element = elementsCollection.get(getActorState(actor).element);
    return element ? { element, key: defaultElementKey(element, DEFAULT_ELEMENTS) } : {};
}

const entryOf = (scene, actor) => scene.getFlag(MODULE_ID, FLAGS.PERSONAL)?.[personalKey(actor)];

/** Страх GM; null, если прочитать не удалось. */
function currentFear() {
    try {
        const key = CONFIG.DH?.SETTINGS?.gameSettings?.Resources?.Fear ?? 'ResourcesFear';
        const fear = Number(game.settings.get(CONFIG.DH?.id ?? 'daggerheart', key));
        return Number.isFinite(fear) ? fear : null;
    } catch {
        return null;
    }
}

/** Ранг Окружения: старший среди токенов Окружения на сцене. */
const environmentTier = scene =>
    Math.max(0, ...Array.from(scene.tokens ?? [], t => (t.actor?.type === 'environment' ? Number(t.actor.system?.tier) || 0 : 0)));

/** Карты персонажа в простом виде. Эффекты читаются с самих карт: в хранилище система их подавляет. */
const cardsOf = actor =>
    Array.from(actor.items ?? [], item => ({
        id: item.id,
        inVault: item.type === 'domainCard' && Boolean(item.system?.inVault),
        keys: Array.from(item.effects ?? [])
            .filter(effect => !effect.disabled)
            .flatMap(effect => Array.from(effect.system?.changes ?? effect.changes ?? []))
            .filter(change => Number(change.value) > 0)
            .map(change => change.key)
    }));

const countdownKey = () => CONFIG.DH?.SETTINGS?.gameSettings?.Countdowns ?? 'Countdowns';
const countdownData = () => game.settings.get(CONFIG.DH.id, countdownKey()).toObject();
const saveCountdowns = data => game.settings.set(CONFIG.DH.id, countdownKey(), data);
const personalPath = key => `flags.${MODULE_ID}.${FLAGS.PERSONAL}.${key}`;

/** Запускает Отсчёт системы на amount; по его окончании Ресурс станет не меньше amount. */
async function startAccumulate(actor, scene, element, amount) {
    const id = foundry.utils.randomID();
    const data = countdownData();
    data.countdowns[id] = {
        type: 'encounter',
        name: game.i18n.format('DHRES.Boost.countdownName', { name: actor.name, amount }),
        progress: { current: amount, start: amount, type: game.settings.get(MODULE_ID, SETTINGS.AIR_COUNTDOWN) }
    };
    await saveCountdowns(data);
    const state = getActorSceneState(scene, actor);
    await scene.update({
        [personalPath(personalKey(actor))]: {
            element: element.id,
            value: state.resources[element.id] ?? 0,
            countdown: { id, amount, element: element.id }
        }
    });
}

/** Выдаёт Ресурс за дошедшие до 0 Отсчёты и забывает удалённые вручную. Только активный GM. */
async function finishCountdowns() {
    if (!game.user.isActiveGM) return;
    const data = countdownData();
    let changed = false;
    for (const scene of game.scenes) {
        for (const [key, entry] of Object.entries(scene.getFlag(MODULE_ID, FLAGS.PERSONAL) ?? {})) {
            const running = entry.countdown;
            if (!running) continue;
            const countdown = data.countdowns[running.id];
            if (countdown && countdown.progress.current > 0) continue;
            const update = { countdown: null };
            if (countdown) {
                if (running.element === entry.element) update.value = Math.max(Number(entry.value) || 0, running.amount);
                delete data.countdowns[running.id];
                changed = true;
                await ChatMessage.create({ content: `<p>${game.i18n.format('DHRES.Boost.countdownDone', { name: countdown.name })}</p>` });
            }
            await scene.update({ [personalPath(key)]: update });
        }
    }
    if (changed) await saveCountdowns(data);
}

/** Убирает незаконченные Отсчёты сцены (перед «Новой Сценой»). */
export async function cancelCountdowns(scene) {
    const ids = Object.values(scene.getFlag(MODULE_ID, FLAGS.PERSONAL) ?? {}).map(e => e.countdown?.id).filter(Boolean);
    if (!ids.length) return;
    const data = countdownData();
    for (const id of ids) delete data.countdowns[id];
    await saveCountdowns(data);
}

function readStats(actor, scene) {
    const entry = entryOf(scene, actor);
    const system = actor.system ?? {};
    const res = system.resources ?? {};
    return {
        level: system.levelData?.level?.current ?? system.level ?? system.tier ?? 1,
        proficiency: system.proficiency ?? 1,
        hope: res.hope?.value ?? 0,
        hp: res.hitPoints?.value ?? 0,
        hpMax: res.hitPoints?.max ?? 0,
        stressMax: res.stress?.max ?? 0,
        experiences: Object.values(system.experiences ?? {}).map(e => e?.value),
        environmentTier: environmentTier(scene),
        fleshCards: Array.from(actor.items ?? []).filter(
            i => i.type === 'domainCard' && !i.system?.inVault && i.system?.domain === getActorState(actor).element
        ).length,
        fear: currentFear(),
        uses: entry?.uses ?? 0,
        foundations: activeFoundations(cardsOf(actor)).filter(id => !(entry?.cards ?? []).includes(id)),
        usedCards: entry?.cards ?? [],
        running: Boolean(entry?.countdown && countdownData().countdowns[entry.countdown.id])
    };
}

async function rollDie(actor, formula, flavorKey) {
    const roll = await new Roll(formula).evaluate();
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: game.i18n.localize(flavorKey) });
    return roll.total;
}

/** Считает и записывает базу персонажа. Возвращает число или null, если у Элемента нет формулы. */
export async function writeBase(scene, actor) {
    assertGM();
    const { element, key } = elementKeyOf(actor);
    if (!element?.personal) return null;
    const stats = readStats(actor, scene);
    const die = baseDie(key, dice(actor));
    if (die) stats.roll = await rollDie(actor, die, 'DHRES.Boost.baseRoll');
    const value = elementBase(key, stats);
    if (value === null) return null;
    await scene.update({
        [`flags.${MODULE_ID}.${FLAGS.PERSONAL}.${personalKey(actor)}`]: { element: element.id, value, uses: 0, cards: [] }
    });
    return value;
}

let queue = Promise.resolve();

/** Записывает базу всем заклинателям, у которых на этой сцене её ещё нет. По очереди, чтобы не бросать кости дважды. */
export function fillPersonalBases(scene) {
    queue = queue.then(async () => {
        for (const { actor, element } of personalCasters(scene)) {
            if (entryOf(scene, actor)?.element === element.id) continue;
            try {
                await writeBase(scene, actor);
            } catch (error) {
                console.error(`${MODULE_ID} | не удалось посчитать базовый Ресурс: ${actor.name}`, error);
            }
        }
    });
    return queue;
}

/** Базы заполняются только на активной сцене: при подготовке других сцен кости не бросаются. */
export function registerBaseSync() {
    const sync = foundry.utils.debounce(() => {
        const scene = game.scenes.active;
        if (game.user.isActiveGM && scene) fillPersonalBases(scene);
    }, 400);
    // Отсчёты системы живут в мировой настройке: следим за её изменениями.
    const done = foundry.utils.debounce(() => {
        finishCountdowns().catch(error => console.error(`${MODULE_ID} | не удалось завершить накопление`, error));
    }, 300);
    Hooks.on('updateSetting', setting => setting.key?.endsWith(`.${countdownKey()}`) && done());
    done();
    Hooks.on('createToken', sync);
    Hooks.on('updateScene', (scene, changed) => changed?.active === true && sync());
    Hooks.on('updateActor', (actor, changed) => changed?.flags?.[MODULE_ID]?.[FLAGS.ACTOR_STATE] && sync());
    sync();
}

/* ---------- добор ---------- */

/** Кнопка добора для персонажа или null. */
export function boostFor(actor) {
    const { key } = elementKeyOf(actor);
    return BOOSTS[key] ? { key, ...BOOSTS[key] } : null;
}

function fail(reason) {
    ui.notifications.warn(game.i18n.localize(`DHRES.Boost.fail.${reason}`));
    return { ok: false, reason };
}

/** Выполняет добор (клиент GM): проверяет условия заново, списывает цену, прибавляет Ресурс. Фон не растёт. */
export async function applyBoost(actor, scene, { amount = 0 } = {}) {
    assertGM();
    const { element, key } = elementKeyOf(actor);
    if (!element) return { ok: false, reason: 'noElement' };
    const stats = readStats(actor, scene);
    // Сначала проверка условий, потом кость: при отказе бросать нечего.
    const check = planBoost(key, stats, { amount, roll: 1 });
    if (!check.ok) return check;
    const roll = BOOSTS[key].die ? await rollDie(actor, dice(actor)[BOOSTS[key].die], 'DHRES.Boost.extraRoll') : 0;
    const plan = planBoost(key, stats, { amount, roll });
    if (!plan.ok) return plan;
    if (BOOSTS[key].countdown) {
        await startAccumulate(actor, scene, element, Math.trunc(plan.gain));
        return plan;
    }

    const state = getActorSceneState(scene, actor);
    const resources = { ...state.resources, [element.id]: (state.resources[element.id] ?? 0) + plan.gain };
    if (plan.cost) {
        const change = { hope: ['hope', -1], stress: ['stress', 1], hp: ['hitPoints', 1] }[plan.cost];
        await actor.modifyResource([{ key: change[0], value: change[1] }]);
    }
    await saveActorSceneState(scene, actor, { ...state, resources });
    if (BOOSTS[key].limited) {
        await scene.update({ [`flags.${MODULE_ID}.${FLAGS.PERSONAL}.${personalKey(actor)}.uses`]: stats.uses + 1 });
    }
    if (key === 'earth') {
        await scene.update({ [`${personalPath(personalKey(actor))}.cards`]: [...stats.usedCards, ...stats.foundations] });
    }
    await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        content: `<p>${game.i18n.format('DHRES.Boost.chat', { element: element.name, gain: plan.gain })}</p>`
    });
    return plan;
}

async function askAmount(kind) {
    const target = game.user.targets?.first?.()?.actor;
    const initial = kind === 'tier' ? (Number(target?.system?.tier) || 1) : 4;
    const label = game.i18n.localize(`DHRES.Boost.ask.${kind}`);
    return foundry.applications.api.DialogV2.prompt({
        window: { title: label },
        content: `<label>${label} <input type="number" name="amount" min="1" step="1" value="${initial}" autofocus></label>`,
        ok: { callback: (event, button) => Number(button.form.elements.amount.value) },
        rejectClose: false
    });
}

/** Нажатие кнопки добора: спрашивает число, если нужно, и выполняет у GM или отправляет запрос GM. */
export async function useBoost(actor, askGM, scene = canvas.scene) {
    const boost = boostFor(actor);
    if (!boost || !scene) return;
    let amount = 0;
    if (boost.ask) {
        amount = await askAmount(boost.ask);
        if (!amount) return;
    }
    const result = game.user.isGM
        ? await applyBoost(actor, scene, { amount })
        : await askGM({ actorId: actor.id, sceneId: scene.id, amount });
    if (result?.ok === false) {
        // Нет связи с GM или прав: общий текст модуля, отказ по правилам: свой.
        const common = { noGM: 'DHRES.Notify.noGM', noResponse: 'DHRES.Fail.noResponse', error: 'DHRES.Fail.gmError' };
        if (common[result.reason]) ui.notifications.error(game.i18n.localize(common[result.reason]));
        else fail(result.reason);
    }
    return result;
}
