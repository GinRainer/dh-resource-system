/**
 * Окно «Доступные элементы»: список всех доменов мира (системы и homebrew),
 * в котором GM отмечает домены, работающие как Элементы.
 * Название, иконка и цвет берутся из домена.
 */
import { MODULE_ID } from '../constants.mjs';
import { elementsCollection } from '../data/collections.mjs';

export const PICKER_ID = 'dhres-elements-picker';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class ElementsPicker extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: PICKER_ID,
        classes: ['dhres-panel', 'dhres-picker'],
        tag: 'form',
        window: { title: 'DHRES.Picker.title', icon: 'fa-solid fa-swatchbook', resizable: true },
        position: { width: 440, height: 560 },
        form: { handler: ElementsPicker.onSubmit, closeOnSubmit: true }
    };

    static PARTS = {
        body: { template: `modules/${MODULE_ID}/templates/elements-picker.hbs`, scrollable: [''] },
        footer: { template: `modules/${MODULE_ID}/templates/elements-picker-footer.hbs` }
    };

    async _prepareContext() {
        return { domains: elementsCollection.available() };
    }

    /** Сохраняет отмеченные домены. Читаем чекбоксы напрямую: id домена может содержать любые буквы. */
    static async onSubmit(event, form) {
        const ids = Array.from(form.querySelectorAll('input[data-domain]:checked'), box => box.dataset.domain);
        await elementsCollection.setEnabled(ids);
    }
}

/** Открывает окно «Доступные элементы» (одно на клиент). */
export function openElementsPicker() {
    if (!game.user.isGM) {
        ui.notifications.warn(game.i18n.localize('DHRES.Notify.gmOnly'));
        return null;
    }
    const existing = foundry.applications.instances.get(PICKER_ID);
    return existing ? existing.render({ force: true }) : new ElementsPicker().render({ force: true });
}
