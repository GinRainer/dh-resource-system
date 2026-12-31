/**
 * Пресеты Фона (записи в мировых настройках) и Элементы.
 * Элементы — домены системы Daggerheart, отмеченные в «Доступных элементах»;
 * в настройках модуля хранятся только список включённых id и данные модуля (описание, Нейтральная Сцена,
 * источники, уникальная механика).
 */
import { MODULE_ID, SETTINGS } from '../constants.mjs';
import { DEFAULT_ELEMENTS } from '../defaults.mjs';
import { buildElements, normalizeEnabled, defaultElementKey } from '../logic/elements.mjs';
import { normalizeNotices } from '../logic/notices.mjs';
import { normalizeResourcePresets } from '../logic/resource-presets.mjs';
import { assertGM } from './permissions.mjs';
import { listDomains, listDomainIds } from './domains.mjs';

const ID_PATTERN = /^[a-z0-9_-]+$/;

export const read = key => foundry.utils.deepClone(game.settings.get(MODULE_ID, key));

/** Название и текст механики: заданные вручную, иначе из локализации. */
export function resolve(def) {
    const localize = key => (key ? game.i18n.localize(key) : '');
    return {
        ...def,
        displayName: def.name || localize(def.nameKey) || def.id,
        displayMechanic: def.mechanic || localize(def.mechanicKey)
    };
}

function collection(key) {
    return {
        list: () =>
            Object.values(read(key))
                .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
                .map(resolve),
        get: id => {
            const def = read(key)[id];
            return def ? resolve(def) : null;
        },
        async upsert(def) {
            assertGM();
            if (!ID_PATTERN.test(def?.id ?? '')) {
                throw new Error(`${MODULE_ID} | id должен состоять из латинских букв, цифр, «-» и «_»`);
            }
            const all = read(key);
            const order = def.order ?? all[def.id]?.order ?? Object.keys(all).length;
            all[def.id] = { ...all[def.id], ...def, order };
            await game.settings.set(MODULE_ID, key, all);
            return resolve(all[def.id]);
        },
        async remove(id) {
            assertGM();
            const all = read(key);
            delete all[id];
            await game.settings.set(MODULE_ID, key, all);
        }
    };
}

export const presetsCollection = collection(SETTINGS.PRESETS);

const enabledIds = () => normalizeEnabled(game.settings.get(MODULE_ID, SETTINGS.ENABLED_ELEMENTS));

export const elementsCollection = {
    /** Все домены мира с отметкой, включён ли домен как Элемент. */
    available() {
        const enabled = new Set(enabledIds());
        return listDomains().map(domain => ({ ...domain, enabled: enabled.has(domain.id) }));
    },

    /** Включённые Элементы: данные домена (название, иконка, цвет) и настройки модуля (старт, тексты). */
    list() {
        const stored = read(SETTINGS.ELEMENTS);
        return buildElements(listDomains(), enabledIds(), stored).map(element => {
            const defaults = DEFAULT_ELEMENTS[defaultElementKey(element, DEFAULT_ELEMENTS)] ?? {};
            const fallback = key => (key ? game.i18n.localize(key) : '');
            return {
                ...element,
                // Личный Ресурс у каждого заклинателя; свои домены вне списка по умолчанию остаются общими.
                personal: Boolean(defaults.personal),
                // Название механики: заданное GM, иначе из локализации по умолчанию.
                mechanicName: stored[element.id]?.mechanicName ?? '',
                // Нейтральная Сцена по умолчанию действует, пока GM не задал своё число (в том числе 0).
                startValue: stored[element.id]?.startValue === undefined ? (defaults.startValue ?? 0) : element.startValue,
                displayMechanicName: element.mechanicName || fallback(defaults.mechanicName),
                displayDescription: element.description || fallback(defaults.description),
                displaySources: element.sources || fallback(defaults.sources),
                displayMechanic: element.mechanic || fallback(defaults.mechanic)
            };
        });
    },

    /** Только id включённых Элементов: без копирования настроек и локализации (часто зовётся при чтении актёров). */
    ids() {
        const enabled = new Set(enabledIds());
        return listDomainIds().filter(id => enabled.has(id));
    },

    get: id => elementsCollection.list().find(element => element.id === id) ?? null,

    /** Задаёт, какие домены работают как Элементы. */
    async setEnabled(ids) {
        assertGM();
        await game.settings.set(MODULE_ID, SETTINGS.ENABLED_ELEMENTS, normalizeEnabled(ids));
        return elementsCollection.list();
    },

    /**
     * Сохраняет данные модуля для домена: startValue (Нейтральная Сцена), description, sources, mechanic
     * и presets (пресеты Ресурса: [{ id, name, mode: 'set' | 'add', value }]).
     * Название, иконка и цвет берутся из домена.
     */
    async upsert(def = {}) {
        assertGM();
        const { id } = def;
        if (!listDomains().some(domain => domain.id === id)) {
            throw new Error(`${MODULE_ID} | в мире нет домена «${id}»`);
        }
        const all = read(SETTINGS.ELEMENTS);
        const next = { ...all[id] };
        if (def.startValue !== undefined) next.startValue = Math.max(0, Math.trunc(Number(def.startValue) || 0));
        if (def.description !== undefined) next.description = String(def.description);
        if (def.sources !== undefined) next.sources = String(def.sources);
        if (def.mechanic !== undefined) next.mechanic = String(def.mechanic);
        if (def.mechanicName !== undefined) next.mechanicName = String(def.mechanicName);
        if (def.presets !== undefined) next.presets = normalizeResourcePresets(def.presets);
        all[id] = next;
        await game.settings.set(MODULE_ID, SETTINGS.ELEMENTS, all);
        return { id, ...next };
    }
};

/** Таблицы Аномалий по уровням Нестабильности 0–3: UUID RollTable. */
export const anomalyTables = {
    get: level => read(SETTINGS.ANOMALY_TABLES)[level] ?? '',
    async set(level, uuid) {
        assertGM();
        const tables = read(SETTINGS.ANOMALY_TABLES);
        tables[level] = uuid ?? '';
        await game.settings.set(MODULE_ID, SETTINGS.ANOMALY_TABLES, tables);
    }
};

/**
 * Уведомления о Магическом Фоне (по центру экрана): включены ли, пороги, кому показывать, тексты.
 * В настройках хранятся только изменённые значения, остальное достраивается по умолчанию.
 */
export const noticesCollection = {
    get: () => normalizeNotices(read(SETTINGS.NOTICES)),

    /** Меняет поля одного уведомления: enabled, threshold, audience, text. */
    async patch(id, fields) {
        assertGM();
        const config = noticesCollection.get();
        if (!(id in config.items)) throw new Error(`${MODULE_ID} | нет уведомления «${id}»`);
        config.items[id] = { ...config.items[id], ...fields };
        await game.settings.set(MODULE_ID, SETTINGS.NOTICES, normalizeNotices(config));
        return noticesCollection.get();
    },

    /** Сколько секунд уведомление остаётся на экране. */
    async setDuration(seconds) {
        assertGM();
        const config = noticesCollection.get();
        config.duration = seconds;
        await game.settings.set(MODULE_ID, SETTINGS.NOTICES, normalizeNotices(config));
        return noticesCollection.get();
    },

    /** Возвращает все уведомления к настройкам по умолчанию. */
    async reset() {
        assertGM();
        await game.settings.set(MODULE_ID, SETTINGS.NOTICES, {});
        return noticesCollection.get();
    }
};
