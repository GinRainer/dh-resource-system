/**
 * Перегрузка Сосуда: когда существо получает Активацию (прожектор в трекере боя), а магических эффектов на нём
 * больше, чем выдерживает Сосуд, открывается окно: отметить Стресс = занято − максимум.
 *
 * Хук updateCombat приходит всем клиентам, поэтому окно открывает ровно один: игрок-владелец (сначала тот, кому
 * персонаж назначен), а если такого нет в сети — активный GM. Владелец сам может менять своего персонажа,
 * поэтому сокет не нужен.
 */
import { MODULE_ID, SETTINGS } from '../constants.mjs';
import { getVessel } from './actor-state.mjs';

/** Кому показывать окно: id пользователя или null. */
export function responsibleUserId(actor, users, activeGM) {
    const players = Array.from(users).filter(u => u.active && !u.isGM && actor.testUserPermission(u, 'OWNER'));
    const owner = players.find(u => u.character?.id === actor.id) ?? players[0];
    return owner?.id ?? activeGM?.id ?? null;
}

const open = new Set();

export async function checkOverload(actor) {
    if (!actor || open.has(actor.uuid) || !(getVessel(actor).overflow > 0)) return;
    open.add(actor.uuid);
    try {
        const { load, max, overflow } = getVessel(actor);
        const confirmed = await foundry.applications.api.DialogV2.confirm({
            window: { title: game.i18n.localize('DHRES.Overload.title'), icon: 'fa-solid fa-bolt' },
            content: `<p>${game.i18n.format('DHRES.Overload.text', {
                name: foundry.utils.escapeHTML(actor.name),
                load,
                max,
                cost: overflow
            })}</p>`,
            yes: { label: game.i18n.format('DHRES.Overload.mark', { cost: overflow }) },
            no: { label: game.i18n.localize('DHRES.Overload.skip') },
            rejectClose: false
        });
        if (!confirmed) return;
        // Пока окно было открыто, эффекты могли сняться: отмечаем по текущей перегрузке.
        const cost = getVessel(actor).overflow;
        if (cost > 0) await actor.modifyResource([{ key: 'stress', value: cost }]);
    } finally {
        open.delete(actor.uuid);
    }
}

function onUpdateCombat(combat, changed) {
    if (!('turn' in changed) || !game.settings.get(MODULE_ID, SETTINGS.OVERLOAD_STRESS)) return;
    const actor = combat.combatant?.actor;
    if (!actor || responsibleUserId(actor, game.users, game.users.activeGM) !== game.user.id) return;
    checkOverload(actor).catch(error => console.error(`${MODULE_ID} | перегрузка Сосуда`, error));
}

export const registerOverload = () => Hooks.on('updateCombat', onUpdateCombat);
