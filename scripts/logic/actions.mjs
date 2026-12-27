/**
 * Чистая логика действий с Ресурсом: потратить и вернуть.
 * Возвращает план изменений, а запись в Foundry делает слой data/actions.mjs.
 */
import { addBackground, removeBackground } from './background.mjs';
import { detectNotices } from './notices.mjs';
import { elementBonus } from './element-bonus.mjs';

/**
 * Трата `amount` Ресурса персонажем за один раз (одна Активация умения).
 * Отказы: нет Элемента, неизвестный Элемент, Ресурса на сцене 0 (noResource) или меньше, чем берут (notEnough).
 * Сколько не покрыл оставшийся Фокус (power.free), столько нужно отметить Стресса (stressCost).
 * Фокус «в минус» не уходит: usedDelta не больше power.free.
 * Фон растёт на amount одним шагом: при перескоке капа он обнуляется без переноса остатка.
 * growth (свойство spendGrowth) срабатывает один раз за трату, а не за каждую единицу.
 * @param {{ scene: object, element: string|null, power: { free: number }, extraRollMode?: string,
 *           thresholds?: { id: string, threshold: number }[], growth?: number, amount?: number }} input
 */
export function planSpend({ scene, element, power, extraRollMode, thresholds = [], growth = 0, amount = 1, ripple = false}) {
    if (!element) return { ok: false, reason: 'noElement' };
    if (!(element in scene.resources)) return { ok: false, reason: 'unknownElement' };
    if (scene.resources[element] <= 0) return { ok: false, reason: 'noResource' };

    const count = Math.max(1, Math.trunc(Number(amount) || 1));
    if (scene.resources[element] < count) return { ok: false, reason: 'notEnough' };

    const grown = Math.max(0, Math.trunc(Number(growth) || 0));
    const withResource = {
        ...scene,
        resources: { ...scene.resources, [element]: scene.resources[element] - count + grown }
    };
  
    const covered = Math.min(count, Math.max(0, power.free));
    const lost = elementBonus(scene.resources[element]) - elementBonus(scene.resources[element] - count + grown);
    const burned = ripple ? Math.min(covered, Math.max(0, lost)) : 0;
    const usedDelta = covered - burned;
    const { state, raised, anomaly } = addBackground(withResource, count, { extraRollMode }); // эта строка
    const noticed = detectNotices(scene, state, thresholds);
    return {
        ok: true,
        scene: noticed.scene,
        amount: count,
        usedDelta,
        stressCost: count - covered,
        grown,
        raised,
        anomaly,
        notices: noticed.fired
    };
}

/**
 * Возврат 1 Ресурса на сцену. Фон откатывается, уже выпавшая Аномалия не отменяется.
 * С restorePower потраченная Фокус тоже уменьшается на 1 (но не ниже 0).
 * Если в данных остался перерасход (потрачено больше максимума: старые данные или упал максимум),
 * он убирается: потрачено сначала приводится к максимуму, и уже от него отнимается 1.
 * max — максимум Фокуса (без него перерасход не учитывается).
 */
export function planReturn({ scene, element, restorePower = false, used = 0, max = null }) {
    if (!element) return { ok: false, reason: 'noElement' };
    if (!(element in scene.resources)) return { ok: false, reason: 'unknownElement' };

    const withResource = { ...scene, resources: { ...scene.resources, [element]: scene.resources[element] + 1 } };
    let usedDelta = 0;
    if (restorePower && used > 0) {
        const ceiling = max === null || max === undefined ? used : Math.min(used, Math.max(0, max));
        usedDelta = Math.max(0, ceiling - 1) - used;
    }
    return { ok: true, scene: removeBackground(withResource, 1), usedDelta };
}
