/**
 * Окно «Данные элементов»: у каждого Элемента четыре поля, которые заполняет GM
 * (Нейтральная Сцена, Описание Элемента, Распространённые Источники, Уникальная Механика)
 * и пресеты Ресурса («Рядом водоём»: +5 и т.п.), из которых GM собирает Ресурс сцены в окне «Ресурс сцены».
 * Какие домены работают как Элементы, выбирается в окне «Доступные элементы» (кнопка вверху).
 * Открывается кнопкой в настройках модуля или из панели Ресурса.
 */
import { MODULE_ID, SETTINGS } from '../constants.mjs';
import { elementsCollection } from '../data/collections.mjs';
import { openElementsPicker } from './elements-picker.mjs';
import { openGMWindow, bindChangeFields } from './gm-window.mjs';
import { PRESET_MODES, addPreset, updatePreset, removePreset } from '../logic/resource-presets.mjs';

export const ELEMENTS_EDITOR_ID = 'dhres-elements-editor';

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

const toInt = value => Math.trunc(Number(value) || 0);

export class ElementsEditor extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: ELEMENTS_EDITOR_ID,
        classes: ['dhres-panel'],
        tag: 'section',
        window: { title: 'DHRES.Windows.elements', icon: 'fa-solid fa-fire', resizable: true },
        position: { width: 600, height: 720 },
        actions: {
            pickElements: ElementsEditor.onPickElements,
            resetElements: ElementsEditor.onResetElements,
            addPreset: ElementsEditor.onAddPreset,
            removePreset: ElementsEditor.onRemovePreset
        }
    };

    static PARTS = {
        body: { template: `modules/${MODULE_ID}/templates/elements-editor.hbs`, scrollable: [''] }
    };

    async _prepareContext() {
        return {
            elements: elementsCollection.list().map(el => ({
                id: el.id,
                src: el.src,
                color: el.color,
                invertText: el.invertText,
                name: el.name,
                description: el.displayDescription,
                sources: el.displaySources,
                mechanic: el.displayMechanic,
                mechanicName: el.displayMechanicName,
                startValue: el.startValue ?? 0,
                presets: el.presets.map(preset => ({
                    elementId: el.id,
                    id: preset.id,
                    name: preset.name,
                    value: preset.value,
                    isAdd: preset.mode === PRESET_MODES.ADD
                }))
            }))
        };
    }

    _onRender() {
        bindChangeFields(
            this,
            async (field, { change, id, value }) => {
                switch (change) {
                    case 'elementStart':
                        return elementsCollection.upsert({ id, startValue: Math.max(0, toInt(value)) });
                    case 'elementDescription':
                        return elementsCollection.upsert({ id, description: value });
                    case 'elementSources':
                        return elementsCollection.upsert({ id, sources: value });
                    case 'elementMechanic':
                        return elementsCollection.upsert({ id, mechanic: value });
                    case 'elementMechanicName':
                        return elementsCollection.upsert({ id, mechanicName: value });
                    case 'presetName':
                    case 'presetMode':
                    case 'presetValue': {
                        const element = elementsCollection.get(id);
                        if (!element) return;
                        const patch =
                            change === 'presetName' ? { name: value } : change === 'presetMode' ? { mode: value } : { value: toInt(value) };
                        return elementsCollection.upsert({ id, presets: updatePreset(element.presets, field.dataset.preset, patch) });
                    }
                }
            },
            // Тексты не перерисовывают окно: правка одного поля не должна сбрасывать остальные.
            ['elementDescription', 'elementSources', 'elementMechanic', 'elementMechanicName']
        );
    }

    static onPickElements() {
        openElementsPicker();
    }

    /** Новый пресет Ресурса: по умолчанию «Прибавить» +1; название и значение GM правит тут же. */
    static async onAddPreset(event, target) {
        const { id } = target.dataset;
        const element = elementsCollection.get(id);
        if (!element) return;
        const preset = {
            id: foundry.utils.randomID(),
            name: game.i18n.localize('DHRES.Panel.presetNew'),
            mode: PRESET_MODES.ADD,
            value: 1
        };
        await elementsCollection.upsert({ id, presets: addPreset(element.presets, preset) });
        this.render();
    }

    static async onRemovePreset(event, target) {
        const { id, preset } = target.dataset;
        const element = elementsCollection.get(id);
        if (!element) return;
        await elementsCollection.upsert({ id, presets: removePreset(element.presets, preset) });
        this.render();
    }

    static async onResetElements() {
        const confirmed = await DialogV2.confirm({
            window: { title: game.i18n.localize('DHRES.Panel.resetElements') },
            content: `<p>${game.i18n.localize('DHRES.Panel.resetElementsConfirm')}</p>`
        });
        if (!confirmed) return;
        await game.settings.set(MODULE_ID, SETTINGS.ELEMENTS, {});
        this.render();
    }
}

export const openElementsEditor = () => openGMWindow(ELEMENTS_EDITOR_ID, ElementsEditor);
