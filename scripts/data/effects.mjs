/**
 * «Свойства» из эффектов персонажа: нагрузка Сосуда, модификатор показателя Сосуда, модификатор Фокуса,
 * флаг «видит весь Фон».
 * Читаются из активных эффектов (с карт в загрузке и наложенных на персонажа): отключённые и
 * подавленные эффекты не учитываются.
 */
import { MODULE_ID, EFFECT_KEYS, ROLL_DATA_KEY } from '../constants.mjs';
import { sumChanges } from '../logic/effects.mjs';
import { listDomains } from './domains.mjs';

/** Активные эффекты персонажа. Система Daggerheart даёт для этого getActiveEffects(). */
function activeEffects(actor) {
    if (!actor) return [];
    if (typeof actor.getActiveEffects === 'function') return Array.from(actor.getActiveEffects());
    const applicable = actor.allApplicableEffects ? Array.from(actor.allApplicableEffects()) : Array.from(actor.effects ?? []);
    return applicable.filter(effect => !effect.disabled && !effect.isSuppressed);
}

/** Изменения эффекта: в Daggerheart они лежат в system.changes, в базовом Foundry в changes. */
const changesOf = effect => effect?.system?.changes ?? effect?.changes ?? [];

/**
 * Значение изменения. Числа читаются как есть. Формулы («@dhres.cards.fire», «floor(@cast / 2)») считает сама
 * система Daggerheart тем же способом, что и для своих полей, поэтому в них работают @cast, @level и @dhres.
 * Если расчёт не удался, берётся значение как записано (оно будет прочитано как число или станет 0).
 */
function changeValue(actor, effect, change) {
    const raw = change?.value;
    if (Number.isFinite(Number(raw))) return raw;
    try {
        const evaluated = game.system.api?.documents?.DhActiveEffect?.getChangeValue?.(actor, change, effect);
        return evaluated ?? raw;
    } catch {
        return raw;
    }
}

/** Изменения эффекта: у свойств модуля значения-формулы считаются, остальные изменения не трогаются. */
function readChanges(actor, effect) {
    try {
        return Array.from(changesOf(effect)).map(change =>
            change?.key?.startsWith?.(`flags.${MODULE_ID}.`)
                ? { key: change.key, type: change.type, value: changeValue(actor, effect, change) }
                : change
        );
    } catch (error) {
        // Чтение формул не должно ломать расчёт Сосуда и Фокуса (а с ними виджет): берём изменения как записаны.
        console.error(`${MODULE_ID} | не удалось прочитать изменения эффекта`, error);
        return Array.from(changesOf(effect));
    }
}

export function readEffectFlags(actor) {
    const effects = activeEffects(actor).map(effect => ({
        stacks: effect?.system?.stacking?.value ?? 1,
        changes: readChanges(actor, effect)
    }));
    return {
        vesselLoad: sumChanges(effects, EFFECT_KEYS.VESSEL_LOAD, { perStack: true }),
        vesselBonus: sumChanges(effects, EFFECT_KEYS.VESSEL_BONUS),
        powerBonus: sumChanges(effects, EFFECT_KEYS.POWER_BONUS),
        seesBackground: sumChanges(effects, EFFECT_KEYS.SEES_BACKGROUND) > 0,
        spendGrowth: sumChanges(effects, EFFECT_KEYS.SPEND_GROWTH)
    };
}

/** Подсказки «@dhres.invest.<домен>» (Вклад) по одному на домен. Сбой здесь не должен ломать остальные подсказки. */
function domainCardEntries() {
    try {
        return listDomains().map(domain => ({
            value: `@${ROLL_DATA_KEY}.invest.${domain.id}`,
            label: `${game.i18n.localize('DHRES.Effects.rollCards.label')}: ${domain.label}`,
            hint: 'DHRES.Effects.rollCards.hint'
        }));
    } catch (error) {
        console.error(`${MODULE_ID} | не удалось собрать подсказки по доменам`, error);
        return [];
    }
}

/** Добавляет ключи «свойств» в подсказки списка изменений окна эффекта Daggerheart. */
export function registerEffectPaths() {
    const character = CONFIG.DH?.ACTOR?.activeEffectExtraPaths?.character;
    if (!Array.isArray(character)) return;
    const group = 'DHRES.Effects.group';
    const entries = [
        { value: EFFECT_KEYS.VESSEL_LOAD, label: 'DHRES.Effects.vesselLoad.label', hint: 'DHRES.Effects.vesselLoad.hint' },
        { value: EFFECT_KEYS.VESSEL_BONUS, label: 'DHRES.Effects.vesselBonus.label', hint: 'DHRES.Effects.vesselBonus.hint' },
        { value: EFFECT_KEYS.POWER_BONUS, label: 'DHRES.Effects.powerBonus.label', hint: 'DHRES.Effects.powerBonus.hint' },
        { value: EFFECT_KEYS.SEES_BACKGROUND, label: 'DHRES.Effects.seesBackground.label', hint: 'DHRES.Effects.seesBackground.hint' },
        { value: EFFECT_KEYS.SPEND_GROWTH, label: 'DHRES.Effects.spendGrowth.label', hint: 'DHRES.Effects.spendGrowth.hint' },
        { value: 'flags.dh-resource-system.foundation', label: 'DHRES.Effects.foundation.label', hint: 'DHRES.Effects.foundation.hint' },
        { value: 'flags.dh-resource-system.foundationAlways', label: 'DHRES.Effects.foundationAlways.label', hint: 'DHRES.Effects.foundationAlways.hint' },
        // Переменные формул (как @cast): Ресурс сцены Элемента персонажа и число карт каждого домена.
        { value: `@${ROLL_DATA_KEY}.resource`, label: 'DHRES.Effects.rollResource.label', hint: 'DHRES.Effects.rollResource.hint' },
        ...domainCardEntries()
    ];
    for (const entry of entries) {
        if (!character.some(existing => existing.value === entry.value)) character.push({ ...entry, group });
    }
}
