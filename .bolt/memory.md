# Project memory

## Product intent & audience

- Foundry VTT game module (Russian/English bilingual) implementing custom "DHRES" resource system with 15 elemental resources.
- Core feature: elemental resources on scene; unique per-element mechanics trigger automatically (e.g., Water/"Рябь" gives +1 Focus per 5 Water; Fire/"Пожар" adds +1 to Magic Damage rolls per 5 Fire via pre-roll hook).
- Audience: tabletop players/GMs; settings let users toggle each rule (default on).

## Brand personality & voice

- Bilingual RU/EN UI; Russian flavor names for mechanics ("Пожар"/"Blaze", "Рябь"/"Ripple").
- Terminology decision: user-facing word is «Запас» (EN: "Reserve"), replacing «Ресурс» across UI and docs; "Reserve" preferred over "Stock" in English.

## Visual design & UX direction

- Per-element "Название механики" field in editor; mechanic name shown on the Reserve tab's mechanic card; fallback label "Уникальная Механика" for custom elements without a name.
- Settings UI includes on/off toggles per elemental mechanic.
- Reserve-related labels now consistently use «Запас»: «Запас элементов на сцене», «Запас на сцене», «Запас сцены», character sheet tab «Запас», widget tooltips («Запас +1», «На сцене нет Запаса»), scene config, obstruction messages; English equivalents use "Reserve" (e.g., "Scene Reserve").

## Decisions, constraints & rationale

- Bonuses recalculate dynamically on scene resource changes; Fire damage bonus applied via system hook before damage roll (visible "Пожар" line in roll breakdown).
- Prefix helper `addPrefixes` builds paths from document root when `prefix` is empty (keys must be prefixed `DHRES.`); dictators are objects like `{ DHRES: {...} }`.
- Rename «Ресурс» → «Запас» applied only to labels/README; module title («Каркас Атрии - Ресурс»), panel/setting names («Панель Ресурса», «Виджет Ресурса») and technical keys (`@dhres.resources.fire` etc.) deliberately unchanged to avoid breaking macros and effects.
- Code optimizations: Water bonus reuses already-read character state instead of re-reading per Focus display; removed duplicate Element read when building the spend plan. Behavior unchanged.
- Test suite maintained alongside features; currently 227 tests passing (earlier count 259; suite has changed).

## Open questions & assumptions

- Full behavior of the other 13 elements' unique mechanics not yet confirmed.
- Whether mechanic toggles persist per-world or per-client is unconfirmed.
- Rename verified via tests only; in-browser check of the panel and «Запас» tab in a live Foundry world still recommended.