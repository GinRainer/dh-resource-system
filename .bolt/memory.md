# Project memory

## Product intent & audience

- Foundry VTT game module (Russian/English bilingual) implementing custom "DHRES" resource system with 15 elemental resources.
- Core feature: elemental resources on scene; unique per-element mechanics that trigger automatically (e.g., Water/"Рябь" gives +1 Focus per 5 Water resource; Fire/"Пожар" adds +1 to Magic Damage rolls per 5 Fire resource via pre-roll hook).
- Audience: tabletop players/GMs using the module; settings let users toggle each rule (default on).

## Brand personality & voice

- In-game text and UI in Russian and English; Russian flavor names for mechanics ("Пожар"/"Blaze", "Рябь"/"Ripple").

## Visual design & UX direction

- Per-element "Название механики" field in editor; mechanic name shown on the Resource tab's mechanic card.
- Fallback label "Уникальная Механика" when custom element lacks a mechanic name.
- Settings UI includes on/off toggles for each elemental mechanic.

## Decisions, constraints & rationale

- Bonuses recalculate dynamically when scene resource values change; Fire damage bonus applied via system hook before damage roll (visible "Пожар" line in roll breakdown).
- Prefix helper `addPrefixes` builds paths from the document root when `prefix` is empty (keys must be prefixed `DHRES.`); dictators are objects like `{ DHRES: {...} }`.
- Test suite maintained alongside features; currently 259 tests passing.

## Open questions & assumptions

- Full list/behavior of the other 13 elements' unique mechanics not yet confirmed.
- Whether toggles should persist per-world or per-client is unconfirmed.