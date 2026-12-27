/**
 * Чистая логика Элементов. Элемент — это домен карт системы Daggerheart, который GM отметил
 * в «Доступных элементах». Название, иконка и цвет берутся из домена, а модуль хранит
 * четыре поля Элемента: Описание, Нейтральную Сцену (startValue, стартовый Ресурс на сцене),
 * Распространённые Источники (sources) и Уникальную Механику (mechanic), а также пресеты Ресурса
 * (presets, см. resource-presets.mjs).
 */
import { normalizeResourcePresets } from './resource-presets.mjs';

const nonNegativeInt = value => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
};

const normName = text => String(text ?? '').trim().toLowerCase().replaceAll('ё', 'е');

/**
 * Какая запись по умолчанию относится к Элементу: сначала по id домена, затем по названию.
 * «Пространство (Врата)» и «Космос / Судьба» совпадают по любой из частей. Нет подходящей: null.
 * @param {{ id: string, name?: string }} element
 * @param {Record<string, { names?: string[] }>} defaults
 */
export function defaultElementKey(element, defaults = {}) {
    if (Object.hasOwn(defaults, element?.id ?? '')) return element.id;
    const parts = normName(element?.name).split(/[()/,]/).map(normName).filter(Boolean);
    const found = Object.entries(defaults).find(([, entry]) => entry.names?.some(name => parts.includes(normName(name))));
    return found?.[0] ?? null;
}

/** Список включённых id: только непустые строки, без повторов. */
export function normalizeEnabled(raw) {
    if (!Array.isArray(raw)) return [];
    return [...new Set(raw.filter(id => typeof id === 'string' && id !== ''))];
}

/**
 * Собирает Элементы из доменов.
 * Порядок такой же, как у списка доменов. Включённый id, которого нет среди доменов
 * (домен удалили), пропускается, а его настройки остаются в хранилище.
 * Записи старого формата (с name, icon и т.п.) читаются: берутся только известные поля.
 * @param {{ id: string, label: string, src?: string, color?: string, invertText?: boolean }[]} domains
 * @param {string[]} enabledIds
 * @param {Record<string, { startValue?: number, description?: string, sources?: string, mechanic?: string, presets?: object[] }>} stored
 */
export function buildElements(domains, enabledIds = [], stored = {}) {
    const enabled = new Set(normalizeEnabled(enabledIds));
    return domains
        .filter(domain => enabled.has(domain.id))
        .map(domain => {
            const own = stored?.[domain.id];
            return {
                id: domain.id,
                name: domain.label,
                src: domain.src ?? '',
                color: domain.color ?? '#555555',
                invertText: Boolean(domain.invertText),
                startValue: nonNegativeInt(own?.startValue),
                description: typeof own?.description === 'string' ? own.description : '',
                sources: typeof own?.sources === 'string' ? own.sources : '',
                mechanic: typeof own?.mechanic === 'string' ? own.mechanic : '',
                mechanicName: typeof own?.mechanicName === 'string' ? own.mechanicName : '',
                presets: normalizeResourcePresets(own?.presets)
            };
        });
}
