/**
 * Патч 0.21.0 → 0.22.0: убирает механику Горения и подключает полосу Магического Фона.
 * Запуск из корня модуля: node apply-0.22.0.mjs
 * Сначала проверяются все места правок; если хоть одно не найдено, ничего не меняется.
 */
import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';

const files = new Map();
const crlf = new Set();
const errors = [];

function load(path) {
    if (!files.has(path)) {
        const raw = readFileSync(path, 'utf-8');
        if (raw.includes('\r\n')) crlf.add(path);
        files.set(path, raw.replaceAll('\r\n', '\n'));
    }
    return files.get(path);
}
function replace(path, from, to = '') {
    const text = load(path);
    const found = text.split(from).length - 1;
    if (found !== 1) return errors.push(`${path}: ожидалось 1 совпадение, найдено ${found}: ${from.trim().slice(0, 70)}`);
    files.set(path, text.replace(from, () => to));
}
/** Вырезает кусок от start (включительно) до end (не включая) и ставит на его место insert. */
function cut(path, start, end, insert = '') {
    const text = load(path);
    const a = text.indexOf(start);
    const b = text.indexOf(end, a + start.length);
    if (a < 0 || b < 0) return errors.push(`${path}: не найден блок «${start.trim().slice(0, 60)}»`);
    files.set(path, text.slice(0, a) + insert + text.slice(b));
}
function json(path, edit) {
    const data = JSON.parse(load(path));
    edit(data);
    files.set(path, `${JSON.stringify(data, null, path.startsWith('lang') ? 4 : 2)}\n`);
}

/* ---------- Горение ---------- */
cut('scripts/defaults.mjs', '/** Названия Горения по умолчанию', 'export const DEFAULT_PRESETS');

cut('scripts/constants.mjs', '    /** Мировая: как называется состояние Горения', '    /** Мировая: бросок заклинания совершается');
replace('scripts/constants.mjs', `    /** Сцена: сколько Ресурса уже добавлено автоматикой источников (Горение и т.п.): { applied: { [elementId]: number } }. */
    AUTO_STATE: 'autoState',
`);
replace('scripts/constants.mjs', `/** Модуль DFreds Convenient Effects: его эффекты помечены флагами с этим id. */
export const CE_MODULE_ID = 'dfreds-convenient-effects';

`);

replace('scripts/settings.mjs', ', DEFAULT_BURNING_NAMES }', ' }');
replace('scripts/settings.mjs', "import { requestAutoSync } from './data/auto-resource.mjs';\n",
    "import { refreshBackgroundBar } from './apps/background-bar.mjs';\n");
cut('scripts/settings.mjs', '    /** Как называется состояние Горения', '    /** Клиентская настройка: у каждого пользователя своя. */',
    `    /** Полоса Магического Фона над трекером Страха. */
    register(SETTINGS.BACKGROUND_BAR, {
        name: 'DHRES.Settings.backgroundBar.name',
        hint: 'DHRES.Settings.backgroundBar.hint',
        scope: 'client',
        config: true,
        type: Boolean,
        default: true,
        onChange: () => refreshBackgroundBar()
    });

    register(SETTINGS.BACKGROUND_BAR_DETACHED, {
        name: 'DHRES.Settings.backgroundBarDetached.name',
        hint: 'DHRES.Settings.backgroundBarDetached.hint',
        scope: 'client',
        config: true,
        type: Boolean,
        default: false,
        onChange: () => refreshBackgroundBar()
    });

    register(SETTINGS.BACKGROUND_BAR_POSITION, { scope: 'client', config: false, type: Object, default: {} });

    register(SETTINGS.BACKGROUND_STATES, {
        name: 'DHRES.Settings.backgroundStates.name',
        hint: 'DHRES.Settings.backgroundStates.hint',
        config: true,
        type: String,
        default: '',
        onChange: () => refreshBackgroundBar()
    });

`);
replace('scripts/constants.mjs', "GM_WIDGET_POSITION: 'gmWidgetPosition'", `GM_WIDGET_POSITION: 'gmWidgetPosition',
    /** Клиентские: полоса Фона (показывать, отдельно от Страха, положение). */
    BACKGROUND_BAR: 'showBackgroundBar',
    BACKGROUND_BAR_DETACHED: 'backgroundBarDetached',
    BACKGROUND_BAR_POSITION: 'backgroundBarPosition',
    /** Мировая: свои тексты состояний Фона («0: …; 50: …»). */
    BACKGROUND_STATES: 'backgroundStates'`);

replace('scripts/main.mjs', "import { registerAutoResource } from './data/auto-resource.mjs';\n",
    "import { registerBackgroundBar, refreshBackgroundBar } from './apps/background-bar.mjs';\n");
replace('scripts/main.mjs', `    // Ресурс Огня из стаков Горения на сцене: пересчитывает клиент активного GM.
    safely('автоматика Ресурса', registerAutoResource);
`, `    // Полоса Магического Фона над трекером Страха.
    safely('полоса Фона', registerBackgroundBar);
`);
replace('scripts/main.mjs', '        refreshGmWidget();\n    }, 150);', '        refreshGmWidget();\n        refreshBackgroundBar();\n    }, 150);');

replace('scripts/apps/notices.mjs', 'function viewerSeesAll() {', 'export function viewerSeesAll() {');

replace('scripts/api.mjs', "import { syncAutoResources, describeAutoSources, resetAutoApplied, debugAutoSources } from './data/auto-resource.mjs';\n");
cut('scripts/api.mjs', '        /**\n         * Автоматический Ресурс', '        /**\n         * Виджет-панель GM');

replace('scripts/data/actions.mjs', "import { resetAutoApplied } from './auto-resource.mjs';\n");
replace('scripts/data/actions.mjs', '        await resetAutoApplied(scene);\n');
replace('scripts/data/actions.mjs', ' * Если сброшен Ресурс, автоматика источников (Горение) добавляет свою долю заново поверх стартового значения.\n');

replace('scripts/apps/scene-setup.mjs', "import { resetAutoApplied } from '../data/auto-resource.mjs';\n");
replace('scripts/apps/scene-setup.mjs', `            // Ресурс заменён целиком: автоматика источников (Горение) добавляет свою долю заново поверх выбранного.
            await resetAutoApplied(scene, rows.map(row => row.id));
`);

replace('scripts/apps/panel.mjs', "import { describeAutoSources } from '../data/auto-resource.mjs';\n");
replace('scripts/apps/panel.mjs', '            context.autoSources = this.#prepareAutoSources(scene);\n');
cut('scripts/apps/panel.mjs', '    /**\n     * Строки «Автоматика Ресурса»', '    #prepareActors(');
replace('templates/panel.hbs', '        {{#each autoSources}}<p class="dhres-muted">{{text}}</p>{{/each}}\n');

replace('tests/logic.test.mjs', 'assert.equal(view.mechanic.length, 4, lang);', 'assert.equal(view.mechanic.length, 2, lang);');

/* ---------- тексты ---------- */
const TEXT = {
    ru: {
        bar: {
            state: { calm: 'Фон спокоен', echo: 'Тихое эхо магии', waking: 'Магия пробуждается', thick: 'Магия сгущается', edge: 'Фон на грани срыва', tearing: 'Реальность трещит' },
            instability: 'Нестабильность: {level}', detach: 'Отделить от Страха', attach: 'Прикрепить к Страху'
        },
        settings: {
            backgroundBar: { name: 'Полоса Магического Фона', hint: 'Показывать полосу Фона с вязью рун и печатью Нестабильности.' },
            backgroundBarDetached: { name: 'Фон отдельно от Страха', hint: 'Выключено: Фон — строка над полосой Страха. Включено: отдельная панель, её можно перетаскивать.' },
            backgroundStates: { name: 'Тексты состояний Фона', hint: 'Свой набор вида «0: Тихо; 50: Гудит; 90: Трещит» (процент капа: текст). Пусто — тексты по умолчанию.' }
        }
    },
    en: {
        bar: {
            state: { calm: 'The Background is calm', echo: 'A faint echo of magic', waking: 'Magic is waking', thick: 'Magic is thickening', edge: 'On the verge of breaking', tearing: 'Reality is cracking' },
            instability: 'Instability: {level}', detach: 'Detach from Fear', attach: 'Attach to Fear'
        },
        settings: {
            backgroundBar: { name: 'Magic Background bar', hint: 'Show the Background bar with the rune weave and the Instability seal.' },
            backgroundBarDetached: { name: 'Background apart from Fear', hint: 'Off: the Background is a row above the Fear bar. On: a separate draggable panel.' },
            backgroundStates: { name: 'Background state texts', hint: 'Your own set like "0: Quiet; 50: Humming; 90: Cracking" (percent of the cap: text). Empty: default texts.' }
        }
    }
};
for (const [lang, text] of Object.entries(TEXT)) {
    json(`lang/${lang}.json`, ({ DHRES }) => {
        delete DHRES.Auto;
        delete DHRES.Settings.burningNames;
        delete DHRES.Settings.burningElement;
        for (const key of ['autoSource', 'autoNoElement', 'autoNoMatch', 'autoNoEffects']) delete DHRES.Panel[key];
        const fire = DHRES.Elements.fire;
        fire.mechanic = fire.mechanic.split('\n').filter(line => !/Горени|горящие|Burning|burning/.test(line)).join('\n');
        DHRES.BackgroundBar = text.bar;
        Object.assign(DHRES.Settings, text.settings);
    });
}

/* ---------- версия, стили, README ---------- */
json('module.json', data => {
    data.version = '0.22.0';
    data.description = data.description.replace(', Ресурс Огня из стаков Горения', ', полоса Фона над трекером Страха');
    data.styles.push('styles/background-bar.css');
});
json('package.json', data => { data.version = '0.22.0'; });
json('package-lock.json', data => { data.version = '0.22.0'; data.packages[''].version = '0.22.0'; });

cut('README.md', '## Ресурс Огня из Горения', '## Рост Ресурса при трате (прокачка карты)', `## Полоса Магического Фона

Строка над полосой Страха: текст состояния Фона, печать Нестабильности и вязь рун, которая загорается по мере заполнения. Цифры видят GM и персонажи с флагом «видит весь Фон». Кнопка-цепочка (при наведении) отделяет полосу от Страха и прикрепляет обратно. Если трекер Страха скрыт настройкой системы, полоса показывается отдельно.

`);
replace('README.md', '- Огонь: каждые 10 стаков Горения на сцене суммарно дают +5 Ресурса Огня (раздел «Ресурс Огня из Горения»).\n');

if (errors.length) {
    console.error(`Ничего не изменено. Не найдены места правок:\n- ${errors.join('\n- ')}`);
    process.exit(1);
}
for (const [path, text] of files) writeFileSync(path, crlf.has(path) ? text.replaceAll('\n', '\r\n') : text);
for (const path of ['scripts/data/auto-resource.mjs', 'scripts/logic/auto-resource.mjs']) if (existsSync(path)) rmSync(path);
console.log(`Готово: изменено файлов ${files.size}. Теперь npm test.`);
