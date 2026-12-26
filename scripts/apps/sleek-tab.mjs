/**
 * Вкладка «Ресурс» в листе персонажа модуля Daggerheart Sleek UI (id модуля daggerheart-sleek-ui).
 *
 * Sleek UI заменяет лист системы своим классом SleekCharacterSheet со своими вкладками, поэтому вкладка,
 * добавленная в лист системы (apps/mechanics-tab.mjs), в нём не появляется. Здесь вкладка дописывается в лист
 * Sleek UI без правки самого модуля, см. logic/sleek-tab.mjs. Работает с плавающим рядом вкладок и с обычным.
 *
 * Лист Sleek UI регистрируется в его хуке ready, поэтому класс ищется после него (с несколькими повторами).
 */
import { MODULE_ID, MECHANICS_TAB_ID, SLEEK_MODULE_ID } from '../constants.mjs';
import { installSleekTab } from '../logic/sleek-tab.mjs';
import { MECHANICS_SLEEK_TEMPLATE, preloadMechanicsTemplates, prepareMechanics } from './mechanics-tab.mjs';

const SHEET_CLASS_NAME = 'SleekCharacterSheet';
const RETRY_DELAYS_MS = [0, 250, 1000, 3000];

/** Класс листа персонажа Sleek UI среди зарегистрированных листов, либо null. */
export function findSleekCharacterSheet() {
    const registered = Object.values(CONFIG.Actor?.sheetClasses?.character ?? {});
    return registered.find(entry => entry?.cls?.name === SHEET_CLASS_NAME)?.cls ?? null;
}

function installOn(Sheet) {
    const label = game.i18n.localize('DHRES.Tab.mechanics');
    // Обычный ряд вкладок Sleek UI берёт подпись по ключу DAGGERHEART.GENERAL.Tabs.<id>: добавляем свой ключ.
    try {
        foundry.utils.setProperty(game.i18n.translations, `DAGGERHEART.GENERAL.Tabs.${MECHANICS_TAB_ID}`, label);
    } catch (error) {
        console.warn(`${MODULE_ID} | не удалось добавить подпись вкладки для Sleek UI`, error);
    }

    return installSleekTab(Sheet, {
        tabId: MECHANICS_TAB_ID,
        tab: { label, icon: 'fa-solid fa-hat-wizard' },
        renderPane: async sheet => {
            await preloadMechanicsTemplates();
            return foundry.applications.handlebars.renderTemplate(MECHANICS_SLEEK_TEMPLATE, {
                dhresMechanics: prepareMechanics(sheet.document)
            });
        }
    });
}

/** Дописывает вкладку в лист Sleek UI, если этот модуль включён. Возвращает промис с результатом (true, если вкладка на месте). */
export async function registerSleekTab() {
    if (!game.modules.get(SLEEK_MODULE_ID)?.active) return false;

    for (const delay of RETRY_DELAYS_MS) {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
        const Sheet = findSleekCharacterSheet();
        if (!Sheet) continue;
        const installed = installOn(Sheet);
        if (installed) console.log(`${MODULE_ID} | вкладка «Ресурс» добавлена в лист Daggerheart Sleek UI`);
        else console.warn(`${MODULE_ID} | лист Daggerheart Sleek UI устроен иначе: вкладка не добавлена`);
        return installed;
    }
    console.warn(`${MODULE_ID} | Daggerheart Sleek UI включён, но его лист персонажа не найден: вкладка не добавлена`);
    return false;
}
