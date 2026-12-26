/**
 * Окно «Таблицы Аномалий»: какая таблица мира (RollTable) выпадает на каждом уровне Нестабильности 0–3.
 * Открывается кнопкой в настройках модуля или из панели Ресурса.
 */
import { MODULE_ID } from '../constants.mjs';
import { anomalyTables } from '../data/collections.mjs';
import { openGMWindow, bindChangeFields } from './gm-window.mjs';

export const TABLES_WINDOW_ID = 'dhres-tables';
const LEVELS = [0, 1, 2, 3];

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class TablesWindow extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: TABLES_WINDOW_ID,
        classes: ['dhres-panel'],
        tag: 'section',
        window: { title: 'DHRES.Windows.tables', icon: 'fa-solid fa-dice', resizable: true },
        position: { width: 480, height: 420 }
    };

    static PARTS = {
        body: { template: `modules/${MODULE_ID}/templates/tables.hbs`, scrollable: [''] }
    };

    async _prepareContext() {
        const worldTables = game.tables.contents
            .map(table => ({ uuid: table.uuid, name: table.name }))
            .sort((a, b) => a.name.localeCompare(b.name));
        return {
            tables: LEVELS.map(level => {
                const saved = anomalyTables.get(level);
                return { level, options: worldTables.map(table => ({ ...table, selected: table.uuid === saved })) };
            })
        };
    }

    _onRender() {
        bindChangeFields(this, async (field, { change, id, value }) => {
            if (change === 'table') await anomalyTables.set(Number(id), value);
        });
    }
}

export const openTablesWindow = () => openGMWindow(TABLES_WINDOW_ID, TablesWindow);
