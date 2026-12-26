/**
 * Сокет модуля. Игроки не могут менять флаги сцены и чужих персонажей, поэтому их действия
 * (потратить и вернуть Ресурс) идут запросом к активному GM, а применяет их клиент GM.
 * Окно Стресса игрок видит у себя: на запрос уходит уже полученное согласие.
 *
 * Каждый запрос подтверждается: GM всегда отвечает результатом (успех или причина отказа).
 * Если ответа нет за отведённое время, игрок получает сообщение (reason: 'noResponse'),
 * а не тишину. Обработчики передаются снаружи (registerSocket), чтобы модуль не зависел от data/actions.mjs.
 *
 * Кроме запросов к GM есть рассылка уведомлений о Фоне (notice): GM сообщает всем клиентам, что случилось,
 * а каждый клиент сам решает, показывать ли уведомление ему (настройки и аудитория читаются у получателя).
 */
import { MODULE_ID } from './constants.mjs';

const CHANNEL = `module.${MODULE_ID}`;

export const SOCKET_ACTIONS = Object.freeze({ SPEND: 'spend', RETURN: 'return', BOOST: 'boost', RESULT: 'result', NOTICE: 'notice' });

/** Сколько ждать ответа GM, мс. Меняется только в тестах. */
export const requestOptions = { timeout: 5000 };

let handlers = {};

/** Получатели рассылок: { notice(message) }. */
let listeners = {};

/** Запросы, ожидающие ответа GM: { [requestId]: { resolve, timer } }. */
const pending = new Map();

/**
 * Запрос клиенту GM. Возвращает промис результата { ok, reason? }:
 * noGM (нет активного GM), noResponse (GM не ответил), либо ответ GM.
 * Отправитель указывается в сообщении; GM проверяет, что он владелец персонажа.
 */
export function requestGM(action, payload = {}) {
    if (!game.users.activeGM) return Promise.resolve({ ok: false, reason: 'noGM' });

    const requestId = foundry.utils.randomID();
    return new Promise(resolve => {
        const timer = setTimeout(() => {
            pending.delete(requestId);
            console.warn(`${MODULE_ID} | GM не ответил на запрос «${action}» за ${requestOptions.timeout} мс`);
            resolve({ ok: false, reason: 'noResponse' });
        }, requestOptions.timeout);
        pending.set(requestId, { resolve, timer });
        console.log(`${MODULE_ID} | запрос «${action}» отправлен GM`);
        game.socket.emit(CHANNEL, { action, requestId, userId: game.user.id, ...payload });
    });
}

/** Рассылка всем подключённым клиентам (отправитель своё сообщение не получает: он обрабатывает его сам). */
export function broadcast(action, payload = {}) {
    game.socket.emit(CHANNEL, { action, userId: game.user.id, ...payload });
}

/** Ответ GM игроку: результат запроса. */
function reply(message, result) {
    game.socket.emit(CHANNEL, {
        action: SOCKET_ACTIONS.RESULT,
        to: message.userId,
        requestId: message.requestId,
        ok: result?.ok !== false,
        reason: result?.reason ?? null
    });
}

async function onMessage(message) {
    if (!message?.action) return;

    // Ответ GM: его получает только тот, кто посылал запрос.
    if (message.action === SOCKET_ACTIONS.RESULT) {
        if (message.to !== game.user.id) return;
        const entry = pending.get(message.requestId);
        if (!entry) return;
        clearTimeout(entry.timer);
        pending.delete(message.requestId);
        entry.resolve({ ok: Boolean(message.ok), reason: message.reason });
        return;
    }

    // Уведомление о Фоне: его получает каждый клиент.
    if (message.action === SOCKET_ACTIONS.NOTICE) {
        try {
            listeners.notice?.(message);
        } catch (error) {
            console.error(`${MODULE_ID} | ошибка при показе уведомления`, error);
        }
        return;
    }

    // Запросы выполняет один клиент: активный GM.
    if (!game.user.isActiveGM) return;
    const handler = handlers[message.action];
    if (!handler) return;

    const user = game.users.get(message.userId);
    const actor = game.actors.get(message.actorId);
    const scene = game.scenes.get(message.sceneId);
    console.log(`${MODULE_ID} | запрос «${message.action}» от ${user?.name ?? message.userId}`);

    // Запрос от пользователя, который не владеет персонажем, отклоняется, а не теряется молча.
    if (!user || !actor || !scene || !actor.testUserPermission(user, 'OWNER')) {
        return reply(message, { ok: false, reason: 'forbidden' });
    }

    try {
        reply(message, await handler(actor, scene, message));
    } catch (error) {
        console.error(`${MODULE_ID} | ошибка при выполнении запроса «${message.action}»`, error);
        reply(message, { ok: false, reason: 'error' });
    }
}

/**
 * Подключает сокет, обработчики запросов к GM { spend(actor, scene, msg), return(actor, scene, msg) }
 * и получателей рассылок { notice(msg) }.
 */
export function registerSocket(newHandlers, newListeners = {}) {
    handlers = newHandlers;
    listeners = newListeners;
    game.socket.on(CHANNEL, onMessage);
}
