/**
 * Чистая логика стихийных бонусов от Ресурса сцены. Не зависит от Foundry, поэтому
 * проверяется обычными тестами (node --test).
 *
 * Правила:
 *   Вода: за каждые 5 Ресурса Воды на сцене персонажи, использующие Воду, получают +1 Фокус.
 *   Огонь: за каждые 5 Ресурса Огня на сцене персонажи, использующие Огонь, получают +1 к Броскам Урона.
 *
 * Бонусы считаются динамически в момент чтения (Фокус) или броска (урон): флаги не пишутся,
 * устаревание невозможно, а обновление при изменении Ресурса даёт обычная перерисовка виджета.
 */

/** Персонаж получает +1 за каждые `per` Ресурса своего Элемента на сцене. */
export const elementBonus = (resource, { per = 5 } = {}) => {
    const value = Math.trunc(Number(resource));
    if (!Number.isFinite(value) || value <= 0 || !(per > 0)) return 0;
    return Math.floor(value / per);
};

/**
 * Нужно ли правило этому персонажу и сколько оно даёт.
 * @param {object} input
 * @param {string|null|undefined} input.element id Элемента персонажа
 * @param {string} input.required id Элемента правила ('water' | 'fire')
 * @param {Record<string, number>} input.resources Ресурс сцены по Элементам
 * @param {number} [input.per] сколько Ресурса даёт +1 (по умолчанию 5)
 * @returns {{ applies: false, reason: string } | { applies: true, element: string, resource: number, bonus: number }}
 */
export function planElementBonus({ element, required, resources = {}, per = 5, enabled = true } = {}) {
    if (!enabled) return { applies: false, reason: 'disabled' };
    if (!element) return { applies: false, reason: 'noElement' };
    if (element !== required) return { applies: false, reason: 'notElement' };
    const resource = Math.trunc(Number(resources?.[required]));
    if (!Number.isFinite(resource) || resource <= 0) return { applies: false, reason: 'noResource' };
    const bonus = elementBonus(resource, { per });
    if (bonus <= 0) return { applies: false, reason: 'belowThreshold' };
    return { applies: true, element: required, resource, bonus };
}
