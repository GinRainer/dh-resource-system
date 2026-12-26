import { MODULE_ID } from '../constants.mjs';

/** Пока изменения делает только GM. Игроки получат доступ через сокет (виджет игрока). */
export function assertGM() {
    if (!game.user.isGM) {
        ui.notifications.warn(game.i18n.localize('DHRES.Notify.gmOnly'));
        throw new Error(`${MODULE_ID} | действие доступно только GM`);
    }
}
