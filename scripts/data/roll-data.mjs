/**
 * Переменная @dhres в данных формул Daggerheart: стоит рядом с @cast, @level и @prof и работает везде, где система
 * подставляет данные персонажа в формулы: значения изменений эффектов, формулы урона и стоимости, условия эффектов
 * («Сравнение данных»), размер использований.
 *
 *   @dhres.invest.<домен>     Вклад в домен (то же число, что cards)
 *   @dhres.cards.<домен>      карты домена у персонажа (набор и хранилище), например @dhres.cards.fire
 *   @dhres.loadout.<домен>    только карты домена в наборе (не в хранилище)
 *   @dhres.resource           Ресурс сцены у Элемента этого персонажа
 *   @dhres.resources.<Элемент> Ресурс сцены у Элемента (id домена): @dhres.resources.fire
 *
 * Значения считаются лениво, только когда формула к ним обращается: система запрашивает данные персонажа очень
 * часто (например, при каждой проверке условий каждого эффекта). Расчёт не обращается к эффектам персонажа,
 * поэтому не может зациклиться с проверкой условий эффектов.
 *
 * Важно про момент расчёта. Изменения эффектов, которые система применяет при подготовке данных персонажа,
 * считаются при подготовке (при любой правке персонажа и его карт). Число карт на них влияет сразу, а Ресурс сцены
 * не пересчитывается сам. Для Ресурса сцены используйте эффекты с условием на бросок («Тип действия»)
 * или формулы урона: они считаются в момент броска и видят актуальный Ресурс.
 */
import { MODULE_ID, FLAGS, ROLL_DATA_KEY } from '../constants.mjs';
import { countDomainCards, sceneResourceOf, sceneResourceMap } from '../logic/domain-cards.mjs';
import { listDomainIds } from './domains.mjs';
import { getActorSceneState } from './personal.mjs';

const PATCHED = Symbol.for(`${MODULE_ID}.rollData`);

/** Объект со свойствами-геттерами: значение считается при первом обращении формулы. */
function lazy(getters) {
    const data = {};
    for (const [key, get] of Object.entries(getters)) {
        Object.defineProperty(data, key, { enumerable: true, configurable: true, get });
    }
    return data;
}

/** Элемент персонажа без проверки по списку Элементов (дёшево и без обращения к эффектам). */
const elementOf = actor => {
    const element = actor?.getFlag?.(MODULE_ID, FLAGS.ACTOR_STATE)?.element;
    return typeof element === 'string' && element !== '' ? element : null;
};

/** Ресурс глазами персонажа: у личного Элемента это его собственное значение. */
const currentResources = actor => (canvas?.scene ? getActorSceneState(canvas.scene, actor)?.resources : null);

/** Данные @dhres для персонажа. */
export function buildDhresData(actor) {
    return lazy({
        invest: () => countDomainCards(actor?.items, listDomainIds()).all,
        cards: () => countDomainCards(actor?.items, listDomainIds()).all,
        loadout: () => countDomainCards(actor?.items, listDomainIds()).loadout,
        resource: () => sceneResourceOf(currentResources(actor), elementOf(actor)),
        resources: () => sceneResourceMap(currentResources(actor), listDomainIds())
    });
}

/**
 * Добавляет @dhres в getRollData актёров Daggerheart. Данные предметов, действий и бросков берутся из
 * данных персонажа, поэтому переменная доступна и в них. Повторный вызов ничего не оборачивает второй раз.
 * @returns {boolean} true, если переменная подключена
 */
export function registerRollData() {
    const proto = CONFIG.Actor?.documentClass?.prototype;
    if (!proto || typeof proto.getRollData !== 'function') return false;
    if (proto.getRollData[PATCHED]) return true;

    const original = proto.getRollData;
    const patched = function (...args) {
        const data = original.apply(this, args);
        if (data && typeof data === 'object') data[ROLL_DATA_KEY] = buildDhresData(this);
        return data;
    };
    patched[PATCHED] = true;
    proto.getRollData = patched;
    return true;
}
