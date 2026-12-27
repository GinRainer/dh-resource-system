/**
 * Действия с Ресурсом: потратить, вернуть, бросить таблицу Аномалий, «Новая Сцена».
 *
 * spendResource и returnResource вызывает любой пользователь (кнопки панели GM, виджет игрока, макрос).
 * У GM действие применяется сразу, у игрока уходит запросом к GM через сокет (applySpend и applyReturn
 * выполняет клиент GM). Окно Стресса открывается у того, кто тратит Ресурс.
 */
import { MODULE_ID, SETTINGS } from '../constants.mjs';
import { anomalyPlan, resetSceneState } from '../logic/background.mjs';
import { planSpend, planReturn } from '../logic/actions.mjs';
import { assertGM } from './permissions.mjs';
import { getSceneState, saveSceneState, worldContext } from './scene-state.mjs';
import { getActorSceneState, saveActorSceneState, clearPersonal } from './personal.mjs';
import { getActorState, saveActorState, getPower, getSpendGrowth } from './actor-state.mjs';
import { anomalyTables, noticesCollection } from './collections.mjs';
import { thresholdNotices } from '../logic/notices.mjs';
import { announceNotices } from '../apps/notices.mjs';
import { confirmStress } from '../apps/stress-dialog.mjs';
import { requestGM, SOCKET_ACTIONS } from '../socket.mjs';
import { resetAutoApplied } from './auto-resource.mjs';
import { fillPersonalBases, cancelCountdowns } from './element-base.mjs';

/** Хук, по которому перерисовываются панель и виджет: GM подтвердил действие игрока. */
export const STATE_CHANGED_HOOK = 'dhres.stateChanged';

const extraRollMode = () => game.settings.get(MODULE_ID, SETTINGS.EXTRA_ROLL_MODE);

/** Сообщение об отказе. actor может быть пустым, если персонажа уже нет. */
export function notifyFailure(plan, actor) {
    const { i18n, notifications } = { i18n: game.i18n, notifications: ui.notifications };
    const name = actor?.name ?? '';
    switch (plan.reason) {
        case 'noElement':
            notifications.warn(i18n.format('DHRES.Fail.noElement', { name }));
            break;
        case 'unknownElement':
            notifications.warn(i18n.format('DHRES.Fail.unknownElement', { name }));
            break;
        case 'noResource':
            notifications.error(i18n.localize('DHRES.Fail.noResource'));
            break;
        case 'notEnough':
            notifications.warn(i18n.localize('DHRES.Fail.notEnough'));
            break;
        case 'stressNotConfirmed':
            notifications.warn(i18n.localize('DHRES.Fail.stateChanged'));
            break;
        case 'forbidden':
            notifications.error(i18n.format('DHRES.Fail.forbidden', { name }));
            break;
        case 'noGM':
            notifications.error(i18n.localize('DHRES.Notify.noGM'));
            break;
        case 'noResponse':
            notifications.error(i18n.localize('DHRES.Fail.noResponse'));
            break;
        case 'error':
            notifications.error(i18n.localize('DHRES.Fail.gmError'));
            break;
    }
}

/**
 * Бросок таблицы Аномалий по плану { tableLevel, rolls }.
 * Вывод броска (публичный или нет) определяется самой таблицей и настройками чата Foundry.
 */
export async function rollAnomaly({ tableLevel, rolls = 1 }) {
    const uuid = anomalyTables.get(tableLevel);
    if (!uuid) {
        ui.notifications.warn(game.i18n.format('DHRES.Anomaly.noTable', { level: tableLevel }));
        return [];
    }
    const table = await fromUuid(uuid);
    if (table?.documentName !== 'RollTable') {
        ui.notifications.warn(game.i18n.format('DHRES.Anomaly.missing', { level: tableLevel }));
        return [];
    }
    const results = [];
    for (let i = 0; i < rolls; i++) results.push(await table.draw());
    return results;
}

async function announceInstability(level) {
    await ChatMessage.create({
        content: `<p>${game.i18n.format('DHRES.Chat.instability', { level })}</p>`,
        whisper: game.users.filter(user => user.isGM).map(user => user.id)
    });
}

function planSpendFor(actor, scene, amount = 1) {
    return planSpend({
        ripple: getActorState(actor).element === 'water' && game.settings.get(MODULE_ID, SETTINGS.WATER_FOCUS),
        amount,
        scene: getActorSceneState(scene, actor),
        element: getActorState(actor).element,
        power: getPower(actor),
        growth: getSpendGrowth(actor),
        extraRollMode: extraRollMode(),
        thresholds: thresholdNotices(noticesCollection.get())
    });
}

/* ---------- применение (клиент GM) ---------- */

/**
 * Применяет трату Ресурса (amount): план строится заново по текущему состоянию.
 * stress — на сколько Стресса согласился игрок. Если нужно больше (состояние успело измениться), ничего не меняется.
 */
export async function applySpend(actor, scene, { amount = 1, stress = 0 } = {}) {
    assertGM();
    const plan = planSpendFor(actor, scene, amount);
    if (!plan.ok) return plan;
    if (plan.stressCost > stress) return { ok: false, reason: 'stressNotConfirmed' };

    await saveActorSceneState(scene, actor, plan.scene);
    await saveActorState(actor, { used: getActorState(actor).used + plan.usedDelta });
    if (plan.stressCost > 0) await actor.modifyResource([{ key: 'stress', value: plan.stressCost }]);
    // Уведомления по центру экрана: отметки Фона и рост Нестабильности (показываются до броска Аномалии).
    announceNotices(scene, plan.notices);
    if (plan.raised) {
        await announceInstability(plan.anomaly.level);
        await rollAnomaly(plan.anomaly);
    }
    return plan;
}

/** Применяет возврат 1 Ресурса на сцену; с restorePower потраченная Фокус тоже уменьшается. */
export async function applyReturn(actor, scene, { restorePower = false } = {}) {
    assertGM();
    const actorState = getActorState(actor);
    const plan = planReturn({
        scene: getActorSceneState(scene, actor),
        element: actorState.element,
        restorePower,
        used: actorState.used,
        max: getPower(actor).max
    });
    if (!plan.ok) return plan;
    await saveActorSceneState(scene, actor, plan.scene);
    if (plan.usedDelta) await saveActorState(actor, { used: actorState.used + plan.usedDelta });
    return plan;
}

/* ---------- точки входа для всех пользователей ---------- */

/** Запрос игрока к GM: ждёт ответа и показывает причину, если действие не выполнено. */
async function askGM(actor, action, payload) {
    const result = await requestGM(action, payload);
    if (result.ok) Hooks.callAll(STATE_CHANGED_HOOK);
    else notifyFailure(result, actor);
    return result;
}

function missingScene() {
    ui.notifications.warn(game.i18n.localize('DHRES.Fail.noScene'));
    return { ok: false, reason: 'noScene' };
}

/**
 * Персонаж тратит Ресурс своего Элемента (по умолчанию 1). Когда Фокуса не осталось, открывается окно
 * списания Стресса. У игрока действие выполняет GM по запросу: функция ждёт ответа GM и при отказе или молчании
 * показывает причину.
 */
export async function spendResource(actor, scene = canvas.scene, amount = 1) {
    if (!scene) return missingScene();
    const plan = planSpendFor(actor, scene, amount);
    if (!plan.ok) {
        notifyFailure(plan, actor);
        return plan;
    }
    // Фокус исчерпан: Ресурс всё равно тратится, но нужно отметить Стресс за каждый дополнительный Ресурс.
    if (plan.stressCost > 0 && !(await confirmStress(actor, plan.stressCost))) {
        return { ok: false, reason: 'cancelled' };
    }
    const stress = plan.stressCost;
    if (game.user.isGM) return applySpend(actor, scene, { amount: plan.amount, stress });

    return askGM(actor, SOCKET_ACTIONS.SPEND, { actorId: actor.id, sceneId: scene.id, amount: plan.amount, stress });
}

/**
 * Возврат 1 Ресурса на сцену; с restorePower потраченная Фокус тоже уменьшается.
 * Параметр restoreVessel принимается как прежнее название restorePower (для старых макросов).
 */
export async function returnResource(actor, { restorePower, restoreVessel } = {}, scene = canvas.scene) {
    if (!scene) return missingScene();
    const restore = Boolean(restorePower ?? restoreVessel);
    const actorState = getActorState(actor);
    const plan = planReturn({
        scene: getActorSceneState(scene, actor),
        element: actorState.element,
        restorePower: restore,
        used: actorState.used,
        max: getPower(actor).max
    });
    if (!plan.ok) {
        notifyFailure(plan, actor);
        return plan;
    }
    if (game.user.isGM) return applyReturn(actor, scene, { restorePower: restore });

    return askGM(actor, SOCKET_ACTIONS.RETURN, { actorId: actor.id, sceneId: scene.id, restorePower: restore });
}

/** Ручной бросок таблицы Аномалий нужного уровня (например, уровня 0). */
export const rollAnomalyLevel = level => {
    assertGM();
    return rollAnomaly(anomalyPlan(level, extraRollMode()));
};

/**
 * Ручной бросок таблицы Аномалий по текущему уровню Нестабильности сцены (кнопка виджета-панели GM).
 * Уровень 0 тоже бросается: таблицу 0 автоматически никто не бросает, её вызывает GM.
 */
export function rollCurrentAnomaly(scene = canvas.scene) {
    assertGM();
    if (!scene) {
        ui.notifications.warn(game.i18n.localize('DHRES.Fail.noScene'));
        return [];
    }
    return rollAnomalyLevel(getSceneState(scene).instability);
}

/**
 * «Новая Сцена»: сброс выбранных частей состояния и потраченной Фокуса у персонажей.
 * Если сброшен Ресурс, автоматика источников (Горение) добавляет свою долю заново поверх стартового значения.
 */
export async function startNewScene(
    { background = true, instability = true, resources = true, power = true } = {},
    scene = canvas.scene
) {
    assertGM();
    const { startValues } = worldContext();
    const next = resetSceneState(getSceneState(scene), { background, instability, resources }, startValues);
    await saveSceneState(scene, next);
    if (resources) {
        await cancelCountdowns(scene);
        await clearPersonal(scene);
        await fillPersonalBases(scene);
        await resetAutoApplied(scene);
    }
    if (power) {
        for (const actor of game.actors) {
            if (getActorState(actor).used > 0) await saveActorState(actor, { used: 0 });
        }
    }
    return next;
}
