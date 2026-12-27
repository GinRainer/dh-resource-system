/**
 * Уведомления о Магическом Фоне по центру экрана: Фон дошёл до первой отметки (по умолчанию 50 %),
 * до второй (75 %) и Фон повысил Нестабильность.
 *
 * Срабатывание решает клиент GM, когда применяет изменение (data/actions.mjs, data/scene-state.mjs):
 * он показывает уведомление у себя и рассылает его остальным (socket.mjs). Каждый получатель сам читает
 * настройки (включено ли, текст, кому показывать) и решает, показывать ли уведомление ему.
 * Настройки редактируются в панели GM, раздел «Уведомления».
 *
 * Плашка стоит по центру по горизонтали и немного выше центра по вертикали: по центру экрана по умолчанию
 * стоит виджет Ресурса, и уведомление не должно закрывать его. Положение задаёт --dhres-notice-top в CSS.
 * Плашки не принимают клики и не мешают играть.
 */
import { DEFAULT_NOTICE_TEXT_KEYS } from '../defaults.mjs';
import { audienceIncludes, formatNotice } from '../logic/notices.mjs';
import { noticesCollection } from '../data/collections.mjs';
import { getMagic } from '../data/actor-state.mjs';
import { broadcast, SOCKET_ACTIONS } from '../socket.mjs';

const MAX_VISIBLE = 3;
const FADE_MS = 600;

let layer = null;

function ensureLayer() {
    if (layer?.isConnected) return layer;
    layer = document.createElement('div');
    layer.id = 'dhres-notices';
    layer.className = 'dhres-notices';
    document.body.appendChild(layer);
    return layer;
}

/** Показывает плашку у этого клиента. kind — id уведомления (для цвета), duration в секундах. */
export function showNotice({ text, kind = '', duration = 6 }) {
    if (!text) return null;
    const host = ensureLayer();
    while (host.children.length >= MAX_VISIBLE) host.firstElementChild.remove();

    const element = document.createElement('div');
    element.className = `dhres-notice${kind ? ` dhres-notice-${kind}` : ''}`;
    element.textContent = text;
    host.appendChild(element);

    const visibleMs = Math.max(1, duration) * 1000;
    setTimeout(() => element.classList.add('is-leaving'), visibleMs);
    setTimeout(() => element.remove(), visibleMs + FADE_MS);
    return element;
}

/** Текст уведомления: свой, а если поле пустое, то по умолчанию. */
export function noticeText(id, item, values = {}) {
    return formatNotice(item?.text || game.i18n.localize(DEFAULT_NOTICE_TEXT_KEYS[id] ?? ''), values);
}

/** Видит ли пользователь весь Фон: GM или владелец персонажа с флагом «видит весь Фон». */
export function viewerSeesAll() {
    if (game.user.isGM) return true;
    return game.actors.some(actor => actor.type === 'character' && actor.isOwner && getMagic(actor).seesAll);
}

/** Сообщение о срабатывании уведомления (его присылает GM): показывает, если уведомление включено и адресовано этому пользователю. */
export function receiveNotice(message) {
    if (!message?.id) return;
    // Уведомления относятся к сцене, которую смотрит клиент.
    if (message.sceneId && message.sceneId !== canvas.scene?.id) return;

    const config = noticesCollection.get();
    const item = config.items[message.id];
    if (!item?.enabled) return;
    if (!audienceIncludes(item.audience, { isGM: game.user.isGM, seesAll: viewerSeesAll() })) return;

    showNotice({ text: noticeText(message.id, item, message), kind: message.id, duration: config.duration });
}

/**
 * Сообщает о сработавших уведомлениях: показывает у себя и рассылает остальным.
 * Вызывается на клиенте GM после того, как состояние сцены сохранено.
 * @param {Scene} scene
 * @param {{ id: string, level: number, value: number, cap: number, percent: number }[]} fired
 */
export function announceNotices(scene, fired = []) {
    for (const entry of fired) {
        const message = { ...entry, sceneId: scene.id };
        receiveNotice(message);
        broadcast(SOCKET_ACTIONS.NOTICE, message);
    }
}

/** Показывает уведомление только GM (кнопка «Показать» в панели), независимо от «Кому показывать». */
export function previewNotice(id, state) {
    const config = noticesCollection.get();
    const item = config.items[id];
    if (!item) return null;
    const background = state?.background ?? { value: 0, cap: 30 };
    const values = {
        level: state?.instability ?? 0,
        value: background.value,
        cap: background.cap,
        percent: Math.round((background.value * 100) / background.cap)
    };
    return showNotice({ text: noticeText(id, item, values), kind: id, duration: config.duration });
}
