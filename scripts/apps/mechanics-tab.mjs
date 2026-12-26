/**
 * Вкладка «Ресурс» в листе персонажа Daggerheart: Элемент персонажа, показатели Сосуда и Фокуса,
 * Нейтральная Сцена, Описание Элемента, Распространённые Источники и Уникальная Механика.
 * Тексты задаёт GM в панели Ресурса, в разделе «Элементы».
 *
 * Вкладка добавляется в лист системы до открытия первого листа (хук setup), см. logic/sheet-tab.mjs.
 * Видят её те, у кого открыт полный лист; при ограниченном доступе (LIMITED) лист показывает
 * только краткую часть, и вкладки там нет. В листе Daggerheart Sleek UI вкладка добавляется отдельно: apps/sleek-tab.mjs.
 */
import { MODULE_ID, MECHANICS_TAB_ID } from '../constants.mjs';
import { installSheetTab } from '../logic/sheet-tab.mjs';
import { buildMechanicsView } from '../logic/mechanics.mjs';
import { elementsCollection } from '../data/collections.mjs';
import { getActorState, getMagic } from '../data/actor-state.mjs';
import { listDomains } from '../data/domains.mjs';
import { countDomainCards } from '../logic/domain-cards.mjs';

export const MECHANICS_TEMPLATE = `modules/${MODULE_ID}/templates/mechanics-tab.hbs`;

/** Общее содержимое вкладки (подключается как partial в обёртки листа системы и Sleek UI). */
export const MECHANICS_CONTENT_TEMPLATE = `modules/${MODULE_ID}/templates/mechanics-content.hbs`;

/** Обёртка вкладки для листа Sleek UI. */
export const MECHANICS_SLEEK_TEMPLATE = `modules/${MODULE_ID}/templates/mechanics-sleek.hbs`;

/** Загружает общее содержимое вкладки, чтобы шаблоны-обёртки могли подключить его как partial. */
export function preloadMechanicsTemplates() {
    return foundry.applications.handlebars.loadTemplates([MECHANICS_CONTENT_TEMPLATE, MECHANICS_SLEEK_TEMPLATE]);
}

/**
 * Вклад по доменам персонажа: домены класса и мультикласса (даже без карт) и домены имеющихся карт.
 * Вклад считает карты и в наборе, и в хранилище.
 */
export function prepareInvest(actor) {
    const { all } = countDomainCards(actor?.items);
    const ids = new Set([...(actor?.system?.domains ?? []), ...Object.keys(all)]);
    const known = new Map(listDomains().map(domain => [domain.id, domain]));
    return Array.from(ids, id => ({ ...(known.get(id) ?? { id, label: id }), value: all[id] ?? 0 }));
}

/** Данные вкладки для персонажа. Элемент, которого нет среди доступных, считается не выбранным. */
export function prepareMechanics(actor) {
    const element = elementsCollection.get(getActorState(actor).element);
    return { ...buildMechanicsView(element, element ? getMagic(actor) : null), invest: prepareInvest(actor), isGM: game.user.isGM };
}

/** Дописывает вкладку в лист персонажа системы. Возвращает true, если вкладка на месте. */
export function registerMechanicsTab() {
    preloadMechanicsTemplates()?.catch?.(error => console.error(`${MODULE_ID} | не удалось загрузить шаблоны вкладки`, error));
    const Sheet = game.system.api?.applications?.sheets?.actors?.Character;
    const installed = installSheetTab(Sheet, {
        partId: MECHANICS_TAB_ID,
        template: MECHANICS_TEMPLATE,
        label: 'DHRES.Tab.mechanics',
        scrollable: ['.dhres-mechanics'],
        prepare: (sheet, context) => {
            context.dhresMechanics = prepareMechanics(sheet.document);
        }
    });
    if (installed) console.log(`${MODULE_ID} | вкладка «Ресурс» добавлена в лист персонажа`);
    else console.warn(`${MODULE_ID} | не удалось добавить вкладку в лист персонажа: класс листа системы не найден или устроен иначе`);
    return installed;
}

/**
 * Перерисовывает вкладку в открытых листах персонажей. Нужна, когда меняются настройки модуля
 * (текст механики, список доступных элементов): сам лист на настройки не реагирует.
 */
export function refreshMechanicsTabs() {
    for (const app of foundry.applications.instances.values()) {
        const document = app.document;
        if (!app.rendered || document?.documentName !== 'Actor' || document.type !== 'character') continue;
        app.render(app.parts?.[MECHANICS_TAB_ID] ? { parts: [MECHANICS_TAB_ID] } : {});
    }
}
