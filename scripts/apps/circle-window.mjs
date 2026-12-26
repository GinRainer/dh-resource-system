/**
 * Окно «Круги Сил». GM видит всех персонажей и меняет Круг, игрок видит своих и делает выбор.
 * У игрока открывается само, когда есть несделанный выбор.
 */
import { MODULE_ID } from '../constants.mjs';
import { CIRCLES_FLAG, CIRCLE_OPTIONS, MAX_CIRCLE, pendingCircles } from '../logic/circles.mjs';
import { getCircles, setCircle, chooseOption, resetChoice } from '../data/circles.mjs';

import { elementsCollection } from '../data/collections.mjs';
import { elementOf, mainClass, pickElement, syncElementDomain, levelOneCards, grantCard } from '../data/circle-grants.mjs';

export const CIRCLES_ID = 'dhres-circles';

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

const characters = () =>
    game.actors.filter(a => a.type === 'character' && a.isOwner).sort((a, b) => a.name.localeCompare(b.name));

/** Что ещё нужно сделать по 0-му Кругу: выбрать Элемент, взять или заменить карту. */
async function zeroStep(actor, state) {
    const choice = state.choices[0];
    const cls = mainClass(actor);
    const element = elementOf(actor);
    const step = { actorId: actor.id };
    if (game.user.isGM && element && cls && !cls.system.domains.includes(element)) step.addDomain = true;
    if (choice === 'domain' && !element) step.elements = elementsCollection.list().map(e => ({ id: e.id, name: e.name }));
    const swap = choice === 'domain' && element;
    if ((choice === 'card' || swap) && !state.cardTaken && cls) {
        step.cards = await levelOneCards(actor, swap ? [element] : Array.from(actor.system.domains));
        step.swap = Boolean(swap);
        step.noCards = !step.cards.length;
        if (swap) step.owned = actor.items.filter(i => i.type === 'domainCard').map(i => ({ id: i.id, name: i.name }));
    }
    return step;
}

const optionName = option => game.i18n.localize(`DHRES.Circles.options.${option}.name`);

export class CircleWindow extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: CIRCLES_ID,
        classes: ['dhres-panel'],
        tag: 'section',
        window: { title: 'DHRES.Circles.title', icon: 'fa-solid fa-circle-nodes', resizable: true },
        position: { width: 560, height: 600 },
        actions: { element: CircleWindow.onElement, card: CircleWindow.onCard, domain: CircleWindow.onDomain, rank: CircleWindow.onRank, choose: CircleWindow.onChoose, reset: CircleWindow.onReset }
    };

    static PARTS = { body: { template: `modules/${MODULE_ID}/templates/circles.hbs`, scrollable: [''] } };

    async _prepareContext() {
        const isGM = game.user.isGM;
        return {
            isGM,
            actors: await Promise.all(characters().map(async actor => {
                const state = getCircles(actor);
                const pending = pendingCircles(state);
                return {
                    zero: await zeroStep(actor, state),
                    id: actor.id,
                    name: actor.name,
                    rank: state.rank,
                    canRaise: isGM && state.rank < MAX_CIRCLE,
                    canLower: isGM && state.rank > 0,
                    circles: CIRCLE_OPTIONS.slice(0, state.rank + 1).map((options, circle) => ({
                        circle,
                        actorId: actor.id,
                        pending: pending.includes(circle),
                        chosen: state.choices[circle] ? optionName(state.choices[circle]) : '',
                        canReset: isGM && Boolean(state.choices[circle]),
                        options: options.map(option => ({
                            option,
                            name: optionName(option),
                            hint: game.i18n.localize(`DHRES.Circles.options.${option}.hint`)
                        }))
                    }))
                };
            }))
        };
    }

    static async onElement(event, target) {
        const select = target.parentElement.querySelector('[name="element"]');
        await pickElement(game.actors.get(target.dataset.id), select.value);
        this.render();
    }

    static async onCard(event, target) {
        const row = target.parentElement;
        await grantCard(game.actors.get(target.dataset.id), row.querySelector('[name="card"]').value,
            row.querySelector('[name="replace"]')?.value ?? '');
        this.render();
    }

    static async onDomain(event, target) {
        await syncElementDomain(game.actors.get(target.dataset.id));
        this.render();
    }

    static async onRank(event, target) {
        const actor = game.actors.get(target.dataset.id);
        await setCircle(actor, getCircles(actor).rank + Number(target.dataset.delta));
        this.render();
    }

    static async onChoose(event, target) {
        const { id, circle, option } = target.dataset;
        const confirmed = await DialogV2.confirm({
            window: { title: optionName(option) },
            content: `<p>${game.i18n.localize('DHRES.Circles.confirm')}</p>`
        });
        if (!confirmed) return;
        await chooseOption(game.actors.get(id), Number(circle), option);
        this.render();
    }

    static async onReset(event, target) {
        await resetChoice(game.actors.get(target.dataset.id), Number(target.dataset.circle));
        this.render();
    }
}

export function openCircles() {
    const app = foundry.applications.instances.get(CIRCLES_ID) ?? new CircleWindow();
    return app.render({ force: true });
}

/** Хуки: окно выбора у игрока, домен в классе, запрет повышения Уровня до выбора 0-го Круга. */
export function registerCircles() {
    const needsChoice = actor => {
        if (game.user.isGM || actor?.type !== 'character' || !actor.isOwner || !mainClass(actor)) return false;
        const state = getCircles(actor);
        return pendingCircles(state).length > 0
            || (state.choices[0] === 'card' && !state.cardTaken)
            || (state.choices[0] === 'domain' && !elementOf(actor));
    };
    const failed = error => console.error(`${MODULE_ID} | домен в классе`, error);

    Hooks.on('updateActor', (actor, changed, options, userId) => {
        const flags = changed?.flags?.[MODULE_ID];
        if (!flags) return;
        const elementChanged = flags.actorState && 'element' in flags.actorState;
        if (elementChanged && userId === game.user.id) syncElementDomain(actor).catch(failed);
        const app = foundry.applications.instances.get(CIRCLES_ID);
        if (flags[CIRCLES_FLAG] && needsChoice(actor)) openCircles();
        else app?.render();
    });
    Hooks.on('createItem', (item, options, userId) => {
        const actor = item.parent;
        if (item.type !== 'class' || actor?.type !== 'character' || userId !== game.user.id) return;
        syncElementDomain(actor).catch(failed);
        if (needsChoice(actor)) openCircles();
    });
    // Повышение начинается с level.changed, поэтому запрет работает для любого листа и визарда.
    Hooks.on('preUpdateActor', (actor, changed) => {
        const level = foundry.utils.getProperty(changed, 'system.levelData.level.changed');
        if (actor.type !== 'character' || !(level > 1) || getCircles(actor).choices[0]) return;
        ui.notifications.warn(game.i18n.format('DHRES.Circles.blockLevel', { name: actor.name }));
        openCircles();
        return false;
    });
    if (needsChoice(game.user.character)) openCircles();
}
