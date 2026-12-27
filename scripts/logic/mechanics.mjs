/**
 * Чистая логика вкладки механик и подсказки Элемента: превращает Элемент персонажа и показатели
 * магии в данные для шаблона. Не зависит от Foundry, поэтому проверяется обычными тестами (node --test).
 *
 * У Элемента четыре поля, которые заполняет GM:
 *   Описание Элемента (художественное пояснение), Нейтральная Сцена (стартовый Ресурс),
 *   Распространённые Источники (от чего Ресурс может браться), Уникальная Механика.
 */

/** Заглавная строка: есть буквы и ни одной строчной («РЕСУРС ОГНЯ»). */
const isCaption = text => /\p{L}/u.test(text) && text === text.toUpperCase();

/** Текст в абзацы: по строкам, без пустых. */
export function textParagraphs(text) {
    if (typeof text !== 'string') return [];
    return text
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(line => line !== '');
}

/**
 * Разбивает текст механики на строки для показа абзацами. Пустые строки отбрасываются.
 * Первая строка считается заголовком, если она набрана заглавными и за ней есть ещё текст
 * (так читаются тексты старого формата, где заголовок был частью текста).
 * @returns {{ text: string, title: boolean }[]}
 */
export function mechanicLines(text) {
    const lines = textParagraphs(text);
    return lines.map((line, index) => ({ text: line, title: index === 0 && lines.length > 1 && isCaption(line) }));
}

const signed = n => (n > 0 ? `+${n}` : n < 0 ? `${n}` : '');
const int = value => Math.trunc(Number(value) || 0);

/**
 * Показатели магии персонажа для вкладки: Сосуд (занято эффектами / показатель) и Фокус
 * (осталось / максимум). Принимает результат getMagic.
 */
export function buildMagicView(magic) {
    if (!magic?.vessel || !magic?.power) return null;
    const { vessel, power } = magic;
    return {
        vessel: {
            load: int(vessel.load),
            max: int(vessel.max),
            overflow: int(vessel.overflow),
            modifier: signed(int(vessel.modifier))
        },
        power: {
            free: int(power.free),
            max: int(power.max),
            used: int(power.used),
            modifier: signed(int(power.modifier))
        }
    };
}

/**
 * Данные вкладки для Элемента персонажа (hasElement = false, если Элемента нет).
 * @param {{ id: string, name: string, src?: string, color?: string, invertText?: boolean, startValue?: number,
 *           displayDescription?: string, description?: string, displaySources?: string, sources?: string,
 *           displayMechanic?: string, mechanic?: string, displayMechanicName?: string, mechanicName?: string } | null} element
 * @param {object|null} [magic] результат getMagic персонажа
 */
export function buildMechanicsView(element, magic = null) {
    if (!element) return { hasElement: false, hasText: false, hasMagic: false };
    const description = textParagraphs(element.displayDescription ?? element.description);
    const sources = textParagraphs(element.displaySources ?? element.sources);
    const mechanic = mechanicLines(element.displayMechanic ?? element.mechanic);
    const magicView = buildMagicView(magic);
    return {
        hasElement: true,
        id: element.id,
        name: element.name,
        src: element.src ?? '',
        color: element.color ?? '#555555',
        invertText: Boolean(element.invertText),
        neutral: Math.max(0, int(element.startValue)),
        mechanicName: element.displayMechanicName ?? element.mechanicName ?? '',
        description,
        sources,
        mechanic,
        hasDescription: description.length > 0,
        hasSources: sources.length > 0,
        hasMechanic: mechanic.length > 0,
        hasText: description.length + sources.length + mechanic.length > 0,
        hasMagic: Boolean(magicView),
        ...(magicView ?? {})
    };
}
