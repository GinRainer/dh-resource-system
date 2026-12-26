/**
 * DFreds Convenient Effects 9.3.1 не даёт «вечным» эффектам истекать при смене хода, но патч висит на базовом
 * ActiveEffect. Класс эффектов Daggerheart (DhActiveEffect) переопределяет isExpiryTrackable и обходит его.
 * Здесь та же проверка ставится на класс системы, и только для эффектов Convenient Effects:
 * без события окончания и без конечной длительности такой эффект не отслеживается.
 */
import { MODULE_ID } from '../constants.mjs';

const CE_ID = 'dfreds-convenient-effects';

export function patchConvenientEffectsExpiry() {
    if (!game.modules.get(CE_ID)?.active) return false;

    const proto = CONFIG.ActiveEffect.documentClass?.prototype;
    const original = proto && Object.getOwnPropertyDescriptor(proto, 'isExpiryTrackable');
    if (!original?.get || !original.configurable) return false;

    Object.defineProperty(proto, 'isExpiryTrackable', {
        ...original,
        get() {
            const result = original.get.call(this);
            if (!result || !this.flags?.[CE_ID]) return result;
            return Boolean(this.duration?.expiry) || Number.isFinite(this.duration?.value);
        }
    });
    console.log(`${MODULE_ID} | заплатка истечения эффектов Convenient Effects установлена`);
    return true;
}