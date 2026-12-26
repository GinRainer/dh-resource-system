/**
 * Домены карт системы Daggerheart (стандартные и homebrew) — источник Элементов.
 * Название, иконка и цвет берутся из домена, поэтому модуль их не хранит.
 * Цвет у homebrew-доменов приходит объектом foundry.utils.Color (поле ColorField), у системных строкой: наружу он
 * всегда отдаётся строкой, иначе ему нельзя было бы доверять (разбор цвета, CSS, подсказки).
 */

import { toCssColor } from '../logic/color.mjs';

/** id попадает в ключи флагов и настроек, поэтому точки и пробелы в нём недопустимы. */
const isSafeId = id => typeof id === 'string' && id !== '' && !/[.\s]/.test(id);

/** Название домена: ключ локализации системы или готовая строка у homebrew-доменов. */
function domainLabel(label, fallback) {
    if (!label) return fallback;
    return game.i18n.has(label) ? game.i18n.localize(label) : label;
}

/** Все домены мира, по алфавиту. */
export function listDomains() {
    const all = CONFIG.DH?.DOMAIN?.allDomains?.() ?? {};
    return Object.entries(all)
        .map(([key, domain]) => {
            const id = domain.id ?? key;
            return {
                id,
                label: domainLabel(domain.label, id),
                src: domain.src ?? '',
                color: toCssColor(domain.color, '#555555'),
                invertText: Boolean(domain.invertText)
            };
        })
        .filter(domain => isSafeId(domain.id))
        .sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang));
}

/** id всех доменов мира (системных и homebrew) без обращения к локализации: для формул и быстрых проверок. */
export function listDomainIds() {
    const all = CONFIG.DH?.DOMAIN?.allDomains?.() ?? {};
    return Object.entries(all)
        .map(([key, domain]) => domain?.id ?? key)
        .filter(isSafeId);
}
