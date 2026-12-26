/**
 * Тип карты домена «Практика».
 *
 * В данных карты всегда лежит «Способность» плюс флаг модуля, а «Практика» подставляется только в памяти.
 * Поэтому без модуля такие карты остаются обычными Способностями, а не ломаются на неизвестном типе.
 */
import { MODULE_ID } from '../constants.mjs';

export const PRACTICE_TYPE = 'practice';
const CARD_TYPES = ['ability', 'spell', 'grimoire', PRACTICE_TYPE];

/** Переписывает данные создания или правки предмета перед сохранением. Чистая функция. */
export function storeAsAbility(data) {
    const source = typeof data?.toObject === 'function' ? data.toObject() : data;
    const type = source?.['system.type'] ?? source?.system?.type;
    if (!CARD_TYPES.includes(type)) return source;
    const practice = type === PRACTICE_TYPE;
    const copy = { ...source };
    if (practice && copy['system.type'] !== undefined) copy['system.type'] = 'ability';
    if (practice && copy.system?.type !== undefined) copy.system = { ...copy.system, type: 'ability' };
    copy.flags = { ...copy.flags, [MODULE_ID]: { ...copy.flags?.[MODULE_ID], practice } };
    return copy;
}

export function registerCardTypes() {
    const types = CONFIG.DH?.DOMAIN?.cardTypes;
    const model = CONFIG.Item?.dataModels?.domainCard?.prototype;
    if (!types || !model) return false;
    types[PRACTICE_TYPE] = { id: PRACTICE_TYPE, label: 'DHRES.CardType.practice', img: '' };

    const prepare = model.prepareBaseData;
    model.prepareBaseData = function () {
        prepare?.call(this);
        if (this.parent?.flags?.[MODULE_ID]?.practice) this.type = PRACTICE_TYPE;
    };

    // Перехват до сравнения с сохранёнными данными: иначе выбор «Способность» у Практики потерялся бы.
    const cls = CONFIG.Item.documentClass;
    for (const method of ['createDocuments', 'updateDocuments']) {
        const original = cls[method];
        cls[method] = function (data = [], operation) {
            return original.call(this, Array.from(data, storeAsAbility), operation);
        };
    }

    // Лист системы берёт значение списка из сохранённых данных: показываем действующий тип.
    Hooks.on('renderItemSheetV2', (app, element) => {
        if (app.document?.type !== 'domainCard' || app.document.system.type !== PRACTICE_TYPE) return;
        const select = element.querySelector('select[name="system.type"]');
        if (select) select.value = PRACTICE_TYPE;
    });
    return true;
}

/** Переводит карты, сохранённые версией 0.19.0 с типом practice, на новый способ хранения. */
export async function migratePracticeCards() {
    if (!game.user.isActiveGM) return;
    const stale = items =>
        Array.from(items)
            .filter(item => item.type === 'domainCard' && item._source.system.type === PRACTICE_TYPE)
            .map(item => ({ _id: item.id, 'system.type': PRACTICE_TYPE }));
    const world = stale(game.items);
    if (world.length) await CONFIG.Item.documentClass.updateDocuments(world);
    for (const actor of game.actors) {
        const owned = stale(actor.items);
        if (owned.length) await actor.updateEmbeddedDocuments('Item', owned);
    }
}
