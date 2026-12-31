/**
 * Общее для окон GM: открыть окно (одно на клиент) и привязать поля с data-change к обработчику.
 */

/** Открывает окно GM с таким id. Игрокам окно недоступно. */
export function openGMWindow(id, WindowClass) {
    if (!game.user.isGM) {
        ui.notifications.warn(game.i18n.localize('DHRES.Notify.gmOnly'));
        return null;
    }
    const existing = foundry.applications.instances.get(id);
    return existing ? existing.render({ force: true }) : new WindowClass().render({ force: true });
}

/**
 * Привязывает к каждому полю с data-change обработчик onChange(field, { change, id, value }) и перерисовывает окно.
 * В quiet перечисляются изменения (например, «elementDescription»), которые не перерисовывают окно:
 * введённый текст уже виден в поле, а полная перерисовка сбрасывает правки других полей.
 */
export function bindChangeFields(app, onChange, quiet = []) {
    for (const field of app.element.querySelectorAll('[data-change]')) {
        field.addEventListener('change', async () => {
            const { change, id } = field.dataset;
            await onChange(field, { change, id, value: field.value });
            if (!quiet.includes(change)) app.render();
        });
    }
}
