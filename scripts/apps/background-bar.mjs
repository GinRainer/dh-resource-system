/**
 * Полоса Магического Фона. По умолчанию это строка внутри трекера Страха системы (над самим Страхом),
 * по желанию отдельная перетаскиваемая панель. Если трекер скрыт настройкой системы, полоса плавает сама.
 *
 * Трекер (#resources) при каждой перерисовке заменяет своё содержимое, поэтому полоса это один постоянный
 * элемент, который возвращается на место по хуку renderFearTracker.
 */
import { MODULE_ID, SETTINGS } from '../constants.mjs';
import { getSceneState } from '../data/scene-state.mjs';
import { viewerSeesAll } from './notices.mjs';
import { barMarkup, buildBarView, parseStates, DEFAULT_STATES } from '../logic/background-bar.mjs';
import { stepBackground } from '../data/gm-controls.mjs';

let node = null;

const setting = key => game.settings.get(MODULE_ID, key);

function states() {
    const own = parseStates(setting(SETTINGS.BACKGROUND_STATES));
    return own.length ? own : DEFAULT_STATES.map(({ from, key }) => ({ from, text: game.i18n.localize(key) }));
}

function ensureNode() {
    if (node) return node;
    node = document.createElement('section');
    node.id = 'dhres-background-bar';
    node.innerHTML = barMarkup();
    node.querySelector('.dhres-bg-split').addEventListener('click', () =>
        game.settings.set(MODULE_ID, SETTINGS.BACKGROUND_BAR_DETACHED, !setting(SETTINGS.BACKGROUND_BAR_DETACHED))
    );
    for (const button of node.querySelectorAll('.dhres-bg-step')) {
        button.addEventListener('click', () => stepBackground(Number(button.dataset.step)));
    }
    node.addEventListener('pointerdown', onDragStart);
    return node;
}

function onDragStart(event) {
    if (event.button !== 0 || !node.classList.contains('is-detached') || event.target.closest('button')) return;
    event.preventDefault();
    const rect = node.getBoundingClientRect();
    const dx = event.clientX - rect.left;
    const dy = event.clientY - rect.top;
    let position = null;
    const move = e => {
        position = clampPosition(e.clientX - dx, e.clientY - dy);
        applyPosition(position);
    };
    const end = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        if (position) game.settings.set(MODULE_ID, SETTINGS.BACKGROUND_BAR_POSITION, position);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
}

const clampPosition = (left, top) => ({
    left: Math.round(Math.max(0, Math.min(left, window.innerWidth - node.offsetWidth))),
    top: Math.round(Math.max(0, Math.min(top, window.innerHeight - node.offsetHeight)))
});

function applyPosition(position) {
    const custom = Number.isFinite(position?.left) && Number.isFinite(position?.top);
    Object.assign(node.style, custom
        ? { left: `${position.left}px`, top: `${position.top}px`, translate: 'none' }
        : { left: '', top: '', translate: '' });
}

/** Ставит полосу в трекер Страха или отдельно. Узел переносится, только если он не на месте. */
function place() {
    const tracker = document.getElementById('resources');
    const trackerShown = tracker && game.system.settings?.appearance?.displayFear !== 'hide';
    const detached = setting(SETTINGS.BACKGROUND_BAR_DETACHED) || !trackerShown;
    const host = detached ? document.body : tracker;
    node.classList.toggle('is-detached', detached);
    if (node.parentElement !== host) host.prepend(node);
    applyPosition(detached ? setting(SETTINGS.BACKGROUND_BAR_POSITION) : null);
}

export function refreshBackgroundBar() {
    if (!game.ready) return;
    const scene = canvas?.scene;
    if (!scene || !setting(SETTINGS.BACKGROUND_BAR)) {
        node?.remove();
        return;
    }
    ensureNode();
    const state = getSceneState(scene);
    const view = buildBarView(state, { states: states(), seesNumbers: viewerSeesAll() });
    const i18n = game.i18n;

    node.style.setProperty('--fill', `${view.percent}%`);
    node.style.setProperty('--breath', `${view.breath}s`);
    node.dataset.tone = view.tone;
    node.dataset.instability = Math.min(view.instability, 3);
    node.classList.toggle('is-stirring', view.percent > 0);
    node.classList.toggle('is-gm', game.user.isGM);
    for (const mark of node.querySelectorAll('.dhres-bg-mark')) {
        mark.classList.toggle('is-reached', view.percent >= Number(mark.dataset.at));
    }

    for (const band of node.querySelectorAll('.dhres-bg-runes')) {
        Array.from(band.children).forEach((el, i) => el.classList.toggle('is-lit', view.runes[i]));
    }
    node.querySelectorAll('.dhres-bg-cap').forEach((el, i) => el.classList.toggle('is-lit', view.caps[i]));
    node.querySelector('.dhres-bg-text').textContent = view.text;
    node.querySelector('.dhres-bg-numbers').textContent = view.numbers;

    const seal = node.querySelector('.dhres-bg-instability');
    seal.querySelector('strong').textContent = view.instability;
    seal.dataset.tooltip = i18n.format('DHRES.BackgroundBar.instability', { level: view.instability });
    node.setAttribute('aria-label', `${view.text}. ${seal.dataset.tooltip}`);
    place();
    const split = node.querySelector('.dhres-bg-split');
    const detached = node.classList.contains('is-detached');
    split.dataset.tooltip = i18n.localize(detached ? 'DHRES.BackgroundBar.attach' : 'DHRES.BackgroundBar.detach');
    split.querySelector('i').className = `fa-solid ${detached ? 'fa-link' : 'fa-link-slash'}`;
}

export function registerBackgroundBar() {
    Hooks.on('renderFearTracker', () => refreshBackgroundBar());
    Hooks.on('closeFearTracker', () => refreshBackgroundBar());
    refreshBackgroundBar();
}
