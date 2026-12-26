/** Окно списания Стресса: открывается, когда Сосуд исчерпан, а персонаж тратит ещё Ресурс. */
const { DialogV2 } = foundry.applications.api;

/**
 * @param {Actor} actor
 * @param {number} cost сколько Стресса нужно отметить
 * @returns {Promise<boolean>} true, если игрок согласился отметить Стресс
 */
export async function confirmStress(actor, cost) {
    const i18n = game.i18n;
    const stress = actor.system?.resources?.stress;
    const lines = [i18n.format('DHRES.Stress.intro', { name: actor.name, cost })];

    if (stress) {
        const next = Math.min(stress.value + cost, stress.max);
        lines.push(i18n.format('DHRES.Stress.current', { value: stress.value, max: stress.max, next }));
        if (stress.value + cost > stress.max) lines.push(i18n.localize('DHRES.Stress.overflow'));
    }

    const confirmed = await DialogV2.confirm({
        window: { title: i18n.localize('DHRES.Stress.title'), icon: 'fa-solid fa-bolt' },
        content: lines.map(line => `<p>${line}</p>`).join(''),
        yes: { label: i18n.localize('DHRES.Stress.mark') },
        no: { label: i18n.localize('DHRES.Stress.cancel') }
    });
    return Boolean(confirmed);
}
