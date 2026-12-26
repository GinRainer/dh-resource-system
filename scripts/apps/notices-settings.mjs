/**
 * Окно «Уведомления о Фоне»: включены ли, отметка в процентах, кому показывать, текст, сколько секунд
 * плашка остаётся на экране. Сами плашки показывает apps/notices.mjs.
 * Открывается кнопкой в настройках модуля или из панели Ресурса.
 */
import { MODULE_ID } from '../constants.mjs';
import { noticesCollection } from '../data/collections.mjs';
import { getSceneState } from '../data/scene-state.mjs';
import { DEFAULT_NOTICE_TEXT_KEYS, NOTICE_LABEL_KEYS, NOTICE_AUDIENCE_KEYS } from '../defaults.mjs';
import { NOTICE_AUDIENCES } from '../logic/notices.mjs';
import { previewNotice } from './notices.mjs';
import { openGMWindow, bindChangeFields } from './gm-window.mjs';

export const NOTICES_SETTINGS_ID = 'dhres-notices-settings';

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

const toInt = value => Math.trunc(Number(value) || 0);

export class NoticesSettings extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: NOTICES_SETTINGS_ID,
        classes: ['dhres-panel'],
        tag: 'section',
        window: { title: 'DHRES.Windows.notices', icon: 'fa-solid fa-bell', resizable: true },
        position: { width: 600, height: 640 },
        actions: {
            previewNotice: NoticesSettings.onPreviewNotice,
            resetNotices: NoticesSettings.onResetNotices
        }
    };

    static PARTS = {
        body: { template: `modules/${MODULE_ID}/templates/notices-settings.hbs`, scrollable: [''] }
    };

    async _prepareContext() {
        const config = noticesCollection.get();
        const items = Object.entries(config.items).map(([id, item]) => ({
            id,
            label: game.i18n.localize(NOTICE_LABEL_KEYS[id]),
            enabled: item.enabled,
            hasThreshold: 'threshold' in item,
            threshold: item.threshold,
            text: item.text,
            defaultText: game.i18n.localize(DEFAULT_NOTICE_TEXT_KEYS[id]),
            audiences: Object.values(NOTICE_AUDIENCES).map(value => ({
                value,
                label: game.i18n.localize(NOTICE_AUDIENCE_KEYS[value]),
                selected: value === item.audience
            }))
        }));
        return { notices: { duration: config.duration, items } };
    }

    _onRender() {
        bindChangeFields(this, async (field, { change, id, value }) => {
            switch (change) {
                case 'noticeEnabled':
                    return noticesCollection.patch(id, { enabled: field.checked });
                case 'noticeThreshold':
                    return noticesCollection.patch(id, { threshold: toInt(value) });
                case 'noticeAudience':
                    return noticesCollection.patch(id, { audience: value });
                case 'noticeText':
                    return noticesCollection.patch(id, { text: value });
                case 'noticeDuration':
                    return noticesCollection.setDuration(toInt(value));
            }
        });
    }

    /** Показывает уведомление у GM, чтобы увидеть его текст и положение. */
    static onPreviewNotice(event, target) {
        previewNotice(target.dataset.id, canvas.scene ? getSceneState(canvas.scene) : null);
    }

    static async onResetNotices() {
        const confirmed = await DialogV2.confirm({
            window: { title: game.i18n.localize('DHRES.Panel.noticesReset') },
            content: `<p>${game.i18n.localize('DHRES.Panel.noticesResetConfirm')}</p>`
        });
        if (!confirmed) return;
        await noticesCollection.reset();
        this.render();
    }
}

export const openNoticesSettings = () => openGMWindow(NOTICES_SETTINGS_ID, NoticesSettings);
