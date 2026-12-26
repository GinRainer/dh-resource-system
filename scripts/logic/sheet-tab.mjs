/**
 * Добавляет вкладку в лист ApplicationV2 (HandlebarsApplicationMixin), не заменяя сам лист.
 *
 * Лист описывает себя статикой: PARTS (части с шаблонами) и TABS (вкладки). Система Daggerheart сама
 * так делает для конфига сцены (дописывает вкладку в TABS). Если дописать часть и вкладку до того,
 * как открыт первый лист, лист нарисует их как свои. Данные для части кладёт обёртка над
 * _preparePartContext. Функция не обращается к Foundry: класс листа передаётся снаружи.
 */

/**
 * @param {Function} Sheet класс листа
 * @param {object} config
 * @param {string} config.partId id части и вкладки (в шаблоне это tabs.<partId>)
 * @param {string} config.template путь к шаблону части
 * @param {string} config.label ключ локализации названия вкладки
 * @param {(sheet: object, context: object) => void} config.prepare кладёт данные части в context
 * @param {string} [config.tabGroup='primary'] группа вкладок
 * @param {string[]} [config.scrollable=[]] селекторы, положение прокрутки которых сохраняется
 * @returns {boolean} true, если вкладка есть в листе (добавлена сейчас или раньше)
 */
export function installSheetTab(Sheet, { partId, template, label, prepare, tabGroup = 'primary', scrollable = [] }) {
    const tabs = Sheet?.TABS?.[tabGroup]?.tabs;
    if (!Sheet?.PARTS || !Array.isArray(tabs)) return false;
    if (partId in Sheet.PARTS) return true;

    Sheet.PARTS[partId] = { id: partId, template, scrollable };
    if (!tabs.some(tab => tab.id === partId)) tabs.push({ id: partId, label });

    const original = Sheet.prototype._preparePartContext;
    Sheet.prototype._preparePartContext = async function (id, context, options) {
        const result = typeof original === 'function' ? await original.call(this, id, context, options) : context;
        if (id === partId) prepare(this, result);
        return result;
    };
    return true;
}
