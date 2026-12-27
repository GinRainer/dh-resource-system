import { MODULE_ID } from './constants.mjs';
import { registerSettings } from './settings.mjs';
import { buildApi } from './api.mjs';
import { PANEL_ID } from './apps/panel.mjs';
import { ensureWidget, refreshWidget } from './apps/widget.mjs';
import { ensureGmWidget, refreshGmWidget } from './apps/gm-widget.mjs';
import { registerSocket, SOCKET_ACTIONS } from './socket.mjs';
import { applySpend, applyReturn, STATE_CHANGED_HOOK } from './data/actions.mjs';
import { registerEffectPaths } from './data/effects.mjs';
import { registerMechanicsTab } from './apps/mechanics-tab.mjs';
import { registerSleekTab } from './apps/sleek-tab.mjs';
import { receiveNotice } from './apps/notices.mjs';
import { registerEffectSheetToggle } from './apps/effect-sheet.mjs';
import { registerSceneActivationPrompt } from './apps/scene-setup.mjs';
import { registerRollData } from './data/roll-data.mjs';
import { registerBackgroundBar, refreshBackgroundBar } from './apps/background-bar.mjs';
import { registerSpellDisadvantage } from './data/disadvantage.mjs';
import { registerFireDamageBonus } from './data/element-bonus.mjs';
import { applyBoost, registerBaseSync } from './data/element-base.mjs';
import { registerOverload } from './data/overload.mjs';
import { registerCircles, openCircles } from './apps/circle-window.mjs';
import { registerCardTypes, migratePracticeCards } from './data/card-types.mjs';

/** Запускает необязательную часть модуля: если она упала, остальное (в том числе виджет) продолжает работать. */
function safely(label, fn) {
    try {
        return fn();
    } catch (error) {
        console.error(`${MODULE_ID} | ${label}: сбой, остальной модуль работает`, error);
        return undefined;
    }
}

Hooks.once('init', () => {
    registerSettings();
    // Тип карты «Практика»: до создания предметов мира, иначе такие карты не пройдут проверку поля type.
    if (game.system.id === 'daggerheart') safely('тип карты «Практика»', registerCardTypes);
    game.modules.get(MODULE_ID).api = { ...buildApi(), openCircles };

    // Открытая панель GM и виджет игрока обновляются, когда меняются сцена, персонажи, предметы или эффекты.
    const refresh = foundry.utils.debounce(() => {
        foundry.applications.instances.get(PANEL_ID)?.render();
        refreshWidget();
        refreshGmWidget();
        refreshBackgroundBar();
    }, 150);
    const hooks = [
        'updateScene',
        'canvasReady',
        'controlToken',
        'createActor',
        'updateActor',
        'deleteActor',
        'createToken',
        'deleteToken',
        'updateItem',
        'createActiveEffect',
        'updateActiveEffect',
        'deleteActiveEffect',
        STATE_CHANGED_HOOK
    ];
    for (const hook of hooks) Hooks.on(hook, refresh);
});

// Вкладку «Ресурс» нужно дописать в лист персонажа системы до того, как откроется первый лист.
import { patchConvenientEffectsExpiry } from './fixes/ce-expiry.mjs';

Hooks.once('setup', () => {
    if (game.system.id === 'daggerheart') {
        registerMechanicsTab();
        patchConvenientEffectsExpiry();
        // Переменная @dhres в формулах Daggerheart (как @cast и @level).
        safely('переменная @dhres', registerRollData);
    }
});

Hooks.once('ready', async () => {
    if (game.system.id !== 'daggerheart') {
        ui.notifications.warn(game.i18n.localize('DHRES.Notify.wrongSystem'));
    }

    if (game.system.id === 'daggerheart') {
        migratePracticeCards().catch(error => console.error(`${MODULE_ID} | перенос карт «Практика»`, error));
    }

    safely('подсказки ключей эффектов', registerEffectPaths);
    registerEffectSheetToggle();
    registerSceneActivationPrompt();
    // Полоса Магического Фона над трекером Страха.
    safely('полоса Фона', registerBackgroundBar);
    // Помеха на Броски Заклинаний, когда на сцене закончился Ресурс Элемента персонажа (хук daggerheart.preUseAction).
    if (game.system.id === 'daggerheart') safely('помеха на заклинания', registerSpellDisadvantage);
    // Бонус к Броскам Урона от Ресурса Огня на сцене (хук daggerheart.preDamageAction).
    if (game.system.id === 'daggerheart') safely('бонус урона от Огня', registerFireDamageBonus);

    // Стресс за перегрузку Сосуда при передаче Активации.
    if (game.system.id === 'daggerheart') safely('перегрузка Сосуда', registerOverload);

    if (game.system.id === 'daggerheart') safely('Круги Сил', registerCircles);

    // Базовый Ресурс личных Элементов на активной сцене.
    safely('базовый Ресурс', registerBaseSync);

    // Запросы игроков выполняет активный GM и всегда отвечает результатом.
    // Уведомления о Фоне рассылает GM, а показывает каждый клиент у себя (receiveNotice).
    registerSocket(
        {
            [SOCKET_ACTIONS.SPEND]: (actor, scene, message) =>
                applySpend(actor, scene, { amount: Number(message.amount) || 1, stress: Number(message.stress) || 0 }),
            [SOCKET_ACTIONS.RETURN]: (actor, scene, message) =>
                applyReturn(actor, scene, { restorePower: Boolean(message.restorePower) }),
            [SOCKET_ACTIONS.BOOST]: (actor, scene, message) =>
                applyBoost(actor, scene, { amount: Number(message.amount) || 0 })
        },
        { notice: receiveNotice }
    );

    // Лист персонажа Daggerheart Sleek UI собран отдельно от листа системы: вкладку «Ресурс» дописываем и в него.
    registerSleekTab().catch(error => console.error(`${MODULE_ID} | не удалось добавить вкладку в Sleek UI`, error));

    // Повторная перерисовка нужна, если сцена или токены стали доступны, пока шла первая.
    await ensureWidget().render({ force: true });
    refreshWidget();
    // Виджет-панель GM (Фон, Ресурс Элементов, бросок таблицы Аномалий).
    if (game.user.isGM) await ensureGmWidget().render({ force: true });
    console.log(`${MODULE_ID} | готов`);
});
