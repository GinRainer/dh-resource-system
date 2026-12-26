/**
 * Чистая логика уведомлений о Магическом Фоне: настройки, кому показывать, текст, и когда уведомление
 * срабатывает. Не зависит от Foundry, поэтому проверяется обычными тестами (node --test).
 *
 * Три уведомления: Фон дошёл до первой отметки (по умолчанию 50 %), до второй (75 %) и Фон
 * повысил Нестабильность. Показывается каждое один раз за «круг» Фона: возврат Ресурса и повторная трата
 * его не повторяют. Круг заканчивается, когда Фон обнуляется (рост Нестабильности, «Новая Сцена», ручной 0).
 * Какие уведомления уже показаны, хранится в состоянии сцены (notified).
 */

export const NOTICE_IDS = Object.freeze({
    MID: 'backgroundMid',
    HIGH: 'backgroundHigh',
    INSTABILITY: 'instability'
});

/** Кому показывать: всем; GM и тем, кто видит весь Фон; только GM. */
export const NOTICE_AUDIENCES = Object.freeze({ ALL: 'all', SEERS: 'seers', GM: 'gm' });

export const DEFAULT_NOTICE_DURATION = 6;

/** Настройки по умолчанию. Пустой text означает «взять текст по умолчанию из локализации». */
export const DEFAULT_NOTICES = Object.freeze({
    [NOTICE_IDS.MID]: { enabled: true, threshold: 50, audience: NOTICE_AUDIENCES.ALL, text: '' },
    [NOTICE_IDS.HIGH]: { enabled: true, threshold: 75, audience: NOTICE_AUDIENCES.ALL, text: '' },
    [NOTICE_IDS.INSTABILITY]: { enabled: true, audience: NOTICE_AUDIENCES.ALL, text: '' }
});

/** Уведомления, которые срабатывают по отметке Фона (у них есть порог в процентах). */
export const THRESHOLD_NOTICE_IDS = Object.freeze([NOTICE_IDS.MID, NOTICE_IDS.HIGH]);

const clampInt = (value, min, max, fallback) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.trunc(n)));
};

/** Приводит сохранённые настройки к полной корректной форме: { duration, items }. */
export function normalizeNotices(raw) {
    const items = {};
    for (const [id, defaults] of Object.entries(DEFAULT_NOTICES)) {
        const own = raw?.items?.[id] ?? {};
        const item = {
            enabled: typeof own.enabled === 'boolean' ? own.enabled : defaults.enabled,
            audience: Object.values(NOTICE_AUDIENCES).includes(own.audience) ? own.audience : defaults.audience,
            text: typeof own.text === 'string' ? own.text : ''
        };
        if (THRESHOLD_NOTICE_IDS.includes(id)) item.threshold = clampInt(own.threshold, 1, 99, defaults.threshold);
        items[id] = item;
    }
    return { duration: clampInt(raw?.duration, 1, 60, DEFAULT_NOTICE_DURATION), items };
}

/** Включённые уведомления по отметкам Фона: [{ id, threshold }]. */
export function thresholdNotices(config) {
    return THRESHOLD_NOTICE_IDS.filter(id => config?.items?.[id]?.enabled).map(id => ({
        id,
        threshold: config.items[id].threshold
    }));
}

/** Кому показывается уведомление с такой настройкой. */
export function audienceIncludes(audience, { isGM = false, seesAll = false } = {}) {
    if (audience === NOTICE_AUDIENCES.GM) return Boolean(isGM);
    if (audience === NOTICE_AUDIENCES.SEERS) return Boolean(isGM || seesAll);
    return true;
}

/** Подставляет {percent}, {value}, {cap}, {level} в текст. Неизвестные метки остаются как есть. */
export function formatNotice(text, values = {}) {
    return String(text ?? '').replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
}

/** Фон достиг отметки threshold процентов. Целочисленное сравнение, без округлений. */
export const reachesPercent = (background, threshold) => background.value * 100 >= threshold * background.cap;

/**
 * Какие уведомления срабатывают при переходе сцены из состояния before в after.
 *
 * - Нестабильность выросла: уведомление о ней, новый круг Фона (notified очищается).
 * - Фон обнулён (был больше 0): новый круг.
 * - Фон вырос и пересёк отметку, о которой ещё не сообщали: срабатывает самая высокая из пересечённых,
 *   все пересечённые считаются показанными.
 * - Фон упал: показанные не очищаются (возврат Ресурса и повторная трата не повторяют уведомление).
 *   С rearm (ручная правка Фона у GM) снова «взводятся» отметки выше нового значения.
 *
 * @param {object} before состояние сцены до изменения
 * @param {object} after состояние сцены после (в нём notified, как до изменения)
 * @param {{ id: string, threshold: number }[]} thresholds включённые уведомления по отметкам
 * @returns {{ scene: object, fired: { id: string, level: number, value: number, cap: number, percent: number }[] }}
 */
export function detectNotices(before, after, thresholds = [], { rearm = false } = {}) {
    let notified = [...(after.notified ?? before.notified ?? [])];
    const fired = [];
    const info = id => ({
        id,
        level: after.instability,
        value: after.background.value,
        cap: after.background.cap,
        percent: Math.round((after.background.value * 100) / after.background.cap)
    });

    if (after.instability > before.instability) {
        fired.push(info(NOTICE_IDS.INSTABILITY));
        notified = [];
    } else if (after.background.value === 0 && before.background.value > 0) {
        notified = [];
    } else if (after.background.value > before.background.value) {
        const crossed = thresholds.filter(
            t =>
                !notified.includes(t.id) &&
                reachesPercent(after.background, t.threshold) &&
                !reachesPercent(before.background, t.threshold)
        );
        if (crossed.length) {
            const top = crossed.reduce((best, t) => (t.threshold > best.threshold ? t : best));
            fired.push(info(top.id));
            notified = [...new Set([...notified, ...crossed.map(t => t.id)])];
        }
    } else if (rearm && after.background.value < before.background.value) {
        notified = notified.filter(id => {
            const t = thresholds.find(item => item.id === id);
            return t ? reachesPercent(after.background, t.threshold) : true;
        });
    }

    return { scene: { ...after, notified }, fired };
}
