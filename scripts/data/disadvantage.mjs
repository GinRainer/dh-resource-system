/**
 * Помеха на Броски Заклинаний, когда на сцене закончился Ресурс Элемента персонажа.
 *
 * Подключается к хуку системы daggerheart.preUseAction: он вызывается, когда игрок нажимает на действие (карту,
 * умение), до того как откроется окно броска. Если действие даёт бросок заклинания (config.roll.type === 'spellcast'),
 * а Ресурса Элемента персонажа на сцене 0, модуль ставит на бросок помеху (config.roll.advantage) и показывает
 * игроку уведомление по центру экрана: бросок будет совершён с помехой из-за нехватки Ресурса.
 * Окно броска открывается уже с помехой; её можно убрать только так, как систему позволяет менять преимущество
 * и помеху в окне (преимущество и помеха гасят друг друга). Расчёт: logic/disadvantage.mjs.
 *
 * Выключается мировой настройкой «Помеха на заклинания без Ресурса». Хук никогда не отменяет действие.
 */
import { MODULE_ID, SETTINGS } from '../constants.mjs';
import { planSpellDisadvantage } from '../logic/disadvantage.mjs';
import { getActorState } from './actor-state.mjs';
import { getActorSceneState } from './personal.mjs';
import { elementsCollection, noticesCollection } from './collections.mjs';
import { showNotice } from '../apps/notices.mjs';

/** Вид уведомления (для цвета плашки в CSS). */
export const DISADVANTAGE_NOTICE_KIND = 'spellDisadvantage';

/** Имя хука системы: «<id системы>.preUseAction». */
export const hookName = () => `${globalThis.CONFIG?.DH?.id ?? 'daggerheart'}.preUseAction`;

let registered = false;

/**
 * Обработчик хука preUseAction. Возвращает plan, если помеха поставлена (для тестов), иначе null.
 * Ошибки не пробрасываются: сбой модуля не должен мешать использовать карту.
 */
export function onPreUseAction(action, config) {
    try {
        const actor = config?.actor ?? action?.actor;
        const scene = canvas?.scene;
        if (!actor || !scene || !config?.roll) return null;

        const plan = planSpellDisadvantage({
            rollType: config.roll.type,
            element: getActorState(actor).element,
            resources: getActorSceneState(scene, actor)?.resources,
            advantage: config.roll.advantage,
            enabled: game.settings.get(MODULE_ID, SETTINGS.SPELL_DISADVANTAGE)
        });
        if (!plan.applies) return null;

        config.roll.advantage = plan.advantage;

        const i18n = game.i18n;
        const key = plan.cancelsAdvantage ? 'DHRES.Disadvantage.noticeCancels' : 'DHRES.Disadvantage.notice';
        showNotice({
            text: i18n.format(key, {
                name: actor.name,
                element: elementsCollection.get(plan.element)?.name ?? plan.element
            }),
            kind: DISADVANTAGE_NOTICE_KIND,
            duration: noticesCollection.get().duration
        });
        return plan;
    } catch (error) {
        console.error(`${MODULE_ID} | не удалось поставить помеху на бросок заклинания`, error);
        return null;
    }
}

/** Подключает хук (повторный вызов ничего не дублирует). Возвращает имя хука. */
export function registerSpellDisadvantage() {
    const name = hookName();
    if (!registered) {
        Hooks.on(name, onPreUseAction);
        registered = true;
    }
    return name;
}
