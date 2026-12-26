/**
 * Чекбокс «Занимает место в Сосуде» в окне настройки эффекта (вкладка «Изменения»).
 * Включённый чекбокс добавляет эффекту изменение flags.dh-resource-system.vesselLoad, тип «Добавить», значение 1;
 * выключенный убирает его. Значение можно поменять в списке изменений: чекбокс останется включённым.
 *
 * Окно эффекта в системе Daggerheart хранит изменения в system.changes и не сохраняет форму само при каждой
 * правке, поэтому чекбокс делает то же, что переключатели самой системы: собирает форму, правит список
 * изменений и сохраняет окно целиком (this.submit с updateData), так что несохранённые правки не теряются.
 * В окнах без system.changes (базовый лист Foundry) используется обычный массив changes.
 */
import { MODULE_ID, EFFECT_KEYS } from '../constants.mjs';
import { hasChange, setChange } from '../logic/effect-toggle.mjs';

const MARK = 'dhres-effect-toggle';

/** Где у эффекта лежат изменения: system.changes (Daggerheart) или changes (базовый Foundry). */
const usesSystemChanges = effect => Array.isArray(effect?.system?.changes);
const savedChanges = effect => Array.from((usesSystemChanges(effect) ? effect.system.changes : effect?.changes) ?? []);

/** Заготовка нового изменения с полями по умолчанию (phase и т.п.), если схема эффекта её даёт. */
function initialChange(effect) {
    try {
        return effect.system.schema.fields.changes.element.types.add.getInitialValue() ?? {};
    } catch {
        return {};
    }
}

async function onToggle(app, enabled) {
    const effect = app.document;
    const formData = new foundry.applications.ux.FormDataExtended(app.form);
    const submitData = app._processFormData(null, app.form, formData);
    const system = usesSystemChanges(effect);
    const current = Object.values((system ? submitData.system?.changes : submitData.changes) ?? {});
    const changes = setChange(current, EFFECT_KEYS.VESSEL_LOAD, enabled, { initial: initialChange(effect) });
    await app.submit({ updateData: system ? { system: { changes } } : { changes } });
}

function addToggle(app, html) {
    const effect = app.document;
    if (effect?.documentName !== 'ActiveEffect' || !app.form) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    const section = root?.querySelector('.tab[data-tab="changes"]');
    if (!section || section.querySelector(`.${MARK}`)) return;

    const label = document.createElement('label');
    label.className = `${MARK} form-group`;
    label.dataset.tooltip = game.i18n.localize('DHRES.EffectSheet.vesselLoadHint');

    const box = document.createElement('input');
    box.type = 'checkbox'; // без name: в данные формы не попадает
    box.checked = hasChange(savedChanges(effect), EFFECT_KEYS.VESSEL_LOAD);
    box.addEventListener('change', () => {
        box.disabled = true;
        onToggle(app, box.checked).catch(error => {
            console.error(`${MODULE_ID} | не удалось изменить свойство эффекта`, error);
            ui.notifications.error(error.message);
            box.disabled = false;
        });
    });

    const text = document.createElement('span');
    text.textContent = game.i18n.localize('DHRES.EffectSheet.vesselLoad');
    label.append(box, text);
    section.prepend(label);
}

/** Подключает чекбокс ко всем окнам эффекта (после каждой отрисовки, повтор безопасен). */
export function registerEffectSheetToggle() {
    for (const hook of ['renderActiveEffectConfig', 'renderDhActiveEffectConfig']) {
        Hooks.on(hook, (app, html) => {
            try {
                addToggle(app, html);
            } catch (error) {
                console.error(`${MODULE_ID} | не удалось добавить чекбокс в окно эффекта`, error);
            }
        });
    }
}
