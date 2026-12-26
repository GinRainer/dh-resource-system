/**
 * Добавляет вкладку в лист персонажа модуля Daggerheart Sleek UI. Не обращается к Foundry: класс листа
 * передаётся снаружи, поэтому логика проверяется обычными тестами.
 *
 * Лист Sleek UI не использует PARTS и TABS системы. Он ведёт свой список вкладок в this.tabs
 * ({ [id]: { id, label, icon, active } }), рисует кнопки по этому списку, а содержимое показывает только у
 * вкладок, которые перечислены в его шаблоне. Поэтому модуль:
 *   1. дописывает свою вкладку в this.tabs (кнопка появляется и в плавающем, и в обычном ряду вкладок);
 *   2. пока вкладка активна, готовит HTML её содержимого в _prepareContext (асинхронно, до отрисовки);
 *   3. после отрисовки (_onRender) вставляет это содержимое в .tab-content.
 * Клики по вкладкам, смену активной вкладки и перерисовку делает сам Sleek UI.
 */

/** Метка на классе: вкладка уже установлена (повторный вызов ничего не оборачивает второй раз). */
const INSTALLED = Symbol.for('dh-resource-system.sleekTab');

/**
 * @param {Function} Sheet класс листа Sleek UI
 * @param {object} config
 * @param {string} config.tabId id вкладки
 * @param {{ label: string, icon: string }} config.tab подпись и иконка кнопки
 * @param {(sheet: object) => Promise<string|null>} config.renderPane HTML содержимого вкладки
 * @param {string} [config.contentSelector='.tab-content'] контейнер содержимого вкладок
 * @param {string} [config.paneSelector] селектор вставленного содержимого (чтобы заменять, а не дублировать)
 * @returns {boolean} true, если вкладка есть в листе (добавлена сейчас или раньше)
 */
export function installSleekTab(
    Sheet,
    { tabId, tab, renderPane, contentSelector = '.tab-content', paneSelector = `[data-tab="${tabId}"]` }
) {
    const proto = Sheet?.prototype;
    if (!proto || typeof proto._prepareContext !== 'function' || typeof proto._onRender !== 'function') return false;
    if (Object.prototype.hasOwnProperty.call(proto, INSTALLED)) return true;
    Object.defineProperty(proto, INSTALLED, { value: true });

    const prepareContext = proto._prepareContext;
    proto._prepareContext = async function (options) {
        const context = await prepareContext.call(this, options);
        if (this.tabs && typeof this.tabs === 'object') {
            this.tabs[tabId] ??= { id: tabId, active: false, ...tab };
            if (context && context.tabs !== this.tabs) context.tabs = this.tabs;
            this._dhresPane = this.tabs[tabId].active ? await renderPane(this) : null;
        }
        return context;
    };

    const onRender = proto._onRender;
    proto._onRender = function (context, options) {
        const result = onRender.call(this, context, options);
        const host = this.element?.querySelector?.(contentSelector);
        if (host) {
            host.querySelectorAll(paneSelector).forEach(node => node.remove());
            if (this.tabs?.[tabId]?.active && this._dhresPane) {
                host.insertAdjacentHTML('beforeend', this._dhresPane);
                // Sleek UI возвращает прокрутку до вставки содержимого: после неё делаем это сами.
                if (this._savedScrollPosition !== undefined) host.scrollTop = this._savedScrollPosition;
            }
        }
        return result;
    };
    return true;
}
