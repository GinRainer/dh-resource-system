/**
 * Бонус к Броскам Урона от Огня: за каждые 5 Ресурса Огня на сцене +1 к Броскам Урона персонажей,
 * использующих Огонь.
 *
 * Подключается к хуку системы daggerheart.preDamageAction: он вызывается перед шагом урона действия,
 * до того как DamageRoll.build соберёт и оценит бросок. В конфиге броска к этому моменту уже есть
 * damageOptions.tempModifiers — карта временных модификаторов диалога урона; модуль дописывает туда свой
 * модификатор с колбэком, который добавляет к броску слагаемое +N (так же, как огненные модификаторы системы).
 * Значение считается в момент броска, поэтому обновляется само при любом изменении Ресурса.
 * Расчёт: logic/element-bonus.mjs.
 *
 * Выключается мировой настройкой «Бонус урона от Огня». Хук никогда не отменяет действие.
 */
import { MODULE_ID, SETTINGS } from '../constants.mjs';
import { planElementBonus } from '../logic/element-bonus.mjs';
import { getActorState } from './actor-state.mjs';
import { getActorSceneState } from './personal.mjs';

/** Имя хука системы: «<id системы>.preDamageAction». */
export const hookName = () => `${globalThis.CONFIG?.DH?.id ?? 'daggerheart'}.preDamageAction`;

let registered = false;

/**
 * Сколько урона правило даёт этому персонажу сейчас (для тестов и панели GM).
 */
export function fireDamageBonus(actor) {
    try {
        const plan = planElementBonus({
            element: getActorState(actor).element,
            required: 'fire',
            resources: getActorSceneState(canvas?.scene, actor)?.resources,
            enabled: game.settings.get(MODULE_ID, SETTINGS.FIRE_DAMAGE)
        });
        return plan.applies ? plan.bonus : 0;
    } catch (error) {
        console.error(`${MODULE_ID} | не удалось посчитать бонус урона от Огня`, error);
        return 0;
    }
}

/**
 * Обработчик хука preDamageAction. Дописывает модификатор в config.damageOptions.tempModifiers
 * и возвращает план, если бонус есть (для тестов), иначе null. Ошибки не пробрасываются:
 * сбой модуля не должен мешать броску урона.
 */
export function onPreDamageAction(action, config) {
    try {
        const actor = config?.actor ?? action?.actor;
        const scene = canvas?.scene;
        if (!actor || !scene || !config?.damageOptions) return null;

        const plan = planElementBonus({
            element: getActorState(actor).element,
            required: 'fire',
            resources: getActorSceneState(scene, actor)?.resources,
            enabled: game.settings.get(MODULE_ID, SETTINGS.FIRE_DAMAGE)
        });
        if (!plan.applies) return null;

        const bonus = plan.bonus;
        config.damageOptions.tempModifiers ??= {};
        config.damageOptions.tempModifiers.dhresFire = {
            label: `${MODULE_ID}.fire`,
            enabled: true,
            value: bonus,
            callback: part => {
                part?.roll?.terms?.push(
                    new globalThis.foundry.dice.terms.OperatorTerm({ operator: '+' }),
                    ...globalThis.Roll.parse(`${bonus}`)
                );
            }
        };
        return plan;
    } catch (error) {
        console.error(`${MODULE_ID} | не удалось добавить бонус урона от Огня`, error);
        return null;
    }
}

/** Подключает хук (повторный вызов ничего не дублирует). Возвращает имя хука. */
export function registerFireDamageBonus() {
    const name = hookName();
    if (!registered) {
        Hooks.on(name, onPreDamageAction);
        registered = true;
    }
    return name;
}
