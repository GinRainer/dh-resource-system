/**
 * Чистая логика виджета Ресурса.
 */

/**
 * Строки «Ресурс всех Элементов» для игрока с флагом «видит весь Фон»: только Элементы, у которых
 * на сцене Ресурс больше 0. Порядок как у списка Элементов; own отмечает Элемент самого персонажа.
 * @param {{ id: string, name: string, src?: string, color?: string, invertText?: boolean }[]} elements
 * @param {Record<string, number>} resources Ресурс по id Элемента
 * @param {string|null} ownId
 */
export function visibleResourceLines(elements, resources = {}, ownId = null) {
    return (elements ?? [])
        .map(element => ({
            src: element.src ?? '',
            color: element.color ?? '#555555',
            invertText: Boolean(element.invertText),
            name: element.name,
            resource: Math.max(0, Math.trunc(Number(resources?.[element.id]) || 0)),
            own: element.id === ownId
        }))
        .filter(line => line.resource > 0);
}
