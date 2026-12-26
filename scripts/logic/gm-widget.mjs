/**
 * Чистая логика виджета-панели GM: состояние Магического Фона, Нестабильность, Ресурс Элементов на сцене и
 * план кнопки «Совершить бросок таблицы Аномалий» по текущему уровню Нестабильности. Не зависит от Foundry,
 * поэтому проверяется обычными тестами (node --test).
 */
import { anomalyPlan } from './background.mjs';
import { groupByElement } from './scene-setup.mjs';

const count = value => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
};

/**
 * Что будет брошено кнопкой: таблица текущего уровня Нестабильности (в том числе уровня 0, который автоматически
 * не бросается, но GM может бросить вручную) и число бросков. Выше уровня 3 бросается таблица 3 уровня несколько раз.
 * @param {number} instability текущий уровень Нестабильности
 * @param {{ extraRollMode?: string, tableBound?: (tableLevel: number) => boolean }} [options]
 * @returns {{ level: number, tableLevel: number, rolls: number, hasTable: boolean }}
 */
export function currentAnomaly(instability, { extraRollMode, tableBound = () => true } = {}) {
    const plan = anomalyPlan(instability, extraRollMode);
    return { ...plan, hasTable: Boolean(tableBound(plan.tableLevel)) };
}

/**
 * Полоса Фона: значение, кап, процент и отметки уведомлений (позиции в процентах, достигнута ли отметка).
 * @param {{ value: number, cap: number }} background
 * @param {number[]} [marks] отметки уведомлений в процентах
 */
export function backgroundBar(background, marks = []) {
    const cap = Math.max(1, count(background?.cap));
    const value = Math.min(count(background?.value), cap);
    const percents = [...new Set((marks ?? []).map(Number).filter(n => Number.isFinite(n) && n >= 1 && n <= 99))].sort((a, b) => a - b);
    return {
        value,
        cap,
        percent: Math.round((value * 100) / cap),
        marks: percents.map(percent => ({ percent, reached: value * 100 >= percent * cap }))
    };
}

/**
 * Строки Ресурса Элементов на сцене. По умолчанию только Элементы, которые выбраны у игроков и противников
 * на сцене (у них при нуле Ресурса будет помеха на заклинания); с showAll все доступные Элементы.
 * `empty` — Ресурса нет (0): владельцам Элемента помеха на Броски Заклинаний.
 * @param {{ id: string, name: string, src?: string, color?: string, invertText?: boolean }[]} elements
 * @param {Record<string, number>} resources
 * @param {{ name: string, element: string|null }[]} participants
 * @param {boolean} [showAll]
 */
export function resourceRows(elements = [], resources = {}, participants = [], showAll = false) {
    const users = new Map(
        groupByElement(
            participants,
            (elements ?? []).map(element => element.id)
        ).map(group => [group.id, group.users])
    );
    return (elements ?? [])
        .filter(element => showAll || users.has(element.id))
        .map(element => {
            const resource = count(resources?.[element.id]);
            const names = users.get(element.id) ?? [];
            return {
                id: element.id,
                name: element.name,
                src: element.src ?? '',
                color: element.color ?? '#555555',
                invertText: Boolean(element.invertText),
                resource,
                empty: resource === 0,
                used: names.length > 0,
                users: names,
                usersText: names.join(', ')
            };
        });
}

/**
 * Данные виджета GM целиком.
 * @param {object} input
 * @param {{ background: object, instability: number, resources: Record<string, number> }} input.state состояние сцены
 * @param {object[]} input.elements доступные Элементы
 * @param {{ name: string, element: string|null }[]} [input.participants]
 * @param {boolean} [input.showAll]
 * @param {number[]} [input.marks] отметки уведомлений о Фоне, %
 * @param {string} [input.extraRollMode]
 * @param {(tableLevel: number) => boolean} [input.tableBound] привязана ли таблица Аномалий к уровню
 */
export function buildGmWidgetView({ state, elements = [], participants = [], showAll = false, marks = [], extraRollMode, tableBound } = {}) {
    const rows = resourceRows(elements, state?.resources, participants, showAll);
    const total = (elements ?? []).length;
    return {
        background: backgroundBar(state?.background, marks),
        instability: count(state?.instability),
        rows,
        hasRows: rows.length > 0,
        hiddenCount: showAll ? 0 : Math.max(0, total - rows.length),
        noElements: total === 0,
        anomaly: currentAnomaly(count(state?.instability), { extraRollMode, tableBound })
    };
}
