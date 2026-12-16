# Nuzzy — Architecture & Roadmap

Contributor reference for the implementation on `main`: layout, data model, persistence, game-pack integration, and longer-term direction. See [README.md](README.md) for the public overview.

[GitHub Issues](https://github.com/RileighLuvsCatz/Nuzzy/issues) is the active state tracker and source of acceptance criteria. The backlog links below are navigation, not a duplicate set of checkboxes. UI exploration on `codex/ui-overhaul` proceeds alongside issue-scoped fixes; only merged changes belong in the implemented-feature inventory.

## Current State

React 19, Vite 8, React Router 7, Tailwind CSS 4 through `@tailwindcss/vite`, TypeScript 5.9, and ESLint 9. See `package.json` for dependency ranges and scripts.

### Implemented behavior

- Landing page with project overview, rules, new-run action, active-run continuation, and saved-run recovery when no run is active.
- Multiple named local runs, navbar switching, active-run renaming, and legacy-save migration.
- Tracker uses an h1 run heading, h2 Progression heading, and h3 route/boss headings. Visible logging labels target unique control IDs; accessible names identify the route. Load Run is a disclosure of ordinary buttons: Enter/Space toggles it, Tab moves through saves, Escape closes it and restores trigger focus, and selection returns focus to the trigger. Navigation links mark the current page with `aria-current`.
- Progression-ordered routes and boss tables; encounters use route catch pools and require a nickname when logged.
- `Team` / `Boxed` / `Dead` statuses, inline tracker status changes, Team/Box transfers, and a six-member Team guard shared between logging and transfers.
- Tracker run analytics derived from saved encounters: total, current deaths, Dead/all death rate, and all most-common species ties. Empty runs explicitly have no rate or leading species. Includes Team, Boxed, and Dead records; changes/deletions and run switches update the summary without storing derived data.
- Box page with type badges and Team defensive/STAB analysis.
- Graveyard listing Dead encounters in the active run, including encounter location, editable death notes, and recorded or unknown death dates.
- Sprites fetched through PokéAPI, cached in memory/localStorage, and reused across encounter and boss entries.
- Selectable Emerald, Diamond, Pearl, Platinum, HeartGold, and SoulSilver packs. Emerald Seaglass is registered but disabled and incomplete.

Important boundaries: logging controls are hidden while a route has saved encounters and return after its last encounter is deleted; older multiple-encounter routes remain readable. Tracker exposes species/nickname editing with prefilled fields, trimmed nonempty names, and Cancel/Escape; saving preserves encounter ID, route, status, and other fields. Tracker encounter deletion uses a named inline confirmation with Cancel/Escape and persists removal by ID. Each Load Run entry offers Delete with a named confirmation warning that all its encounters will be removed. Cancel receives initial focus; Cancel or Escape restores Delete focus without writing. Closing the menu discards confirmations. Confirming calls `deleteRun` by ID, refreshes the list, and returns focus to Load Run. Storage write failures show an alert and allow retry. Graveyard supports death-note editing and shows recorded death dates or an explicit unknown date. Type analysis uses current PokéAPI species types and the Gen VI+ chart, regardless of game, and does not model moves, abilities, or items.

## Architecture

```mermaid
flowchart TD
    Root["main.tsx / StrictMode"] --> App["App.tsx / BrowserRouter"]
    App --> Landing["Landing /"]
    App --> NewRun["NewRun /new-run"]
    App --> Tracker["Tracker /tracker"]
    App --> Box["Box /box"]
    App --> Graveyard["Graveyard /graveyard"]
    App --> Navbar["NavBar on Tracker, Box, Graveyard"]
    Landing -->|"listRuns / loadActiveRun / setActiveRun"| Storage["run/storage.ts"]
    NewRun -->|"createRun / saveRun"| Storage
    Navbar -->|"listRuns / setActiveRun"| Storage
    Tracker -->|"loadActiveRun / saveRun"| Storage
    Box -->|"loadActiveRun / saveRun"| Storage
    Graveyard -->|"loadActiveRun"| Storage
    Storage --> LS["localStorage run library"]
    Tracker --> Mutations["run/encounters.ts / Team limit"]
    Box --> Mutations
    NewRun --> Registry["data/games/index.ts"]
    Storage -->|"legacy route-name mapping"| Registry
    Tracker --> Registry
    Box --> Registry
    Graveyard --> Registry
    Registry --> Packs["7 registered packs: routes, bosses, progression"]
    Tracker --> Sprites["PokemonSprite / pokemonSprites.ts"]
    Box --> Sprites
    Graveyard --> Sprites
    Box --> Types["pokemonTypes.ts"]
    Box --> Chart["typeChart.ts / Gen VI+ analysis"]
    Sprites --> API["PokéAPI + local caches"]
    Types --> API
```

### State and navigation

Tracker wraps every route and boss in a shared `ProgressionSection`. Its heading contains a native button with `aria-expanded`, a unique `aria-controls` target, a disclosure arrow, and a visible keyboard-focus outline. Enter/Space or a click toggles the content's `hidden` attribute. Route names and encounter counts, plus boss names and locations, remain visible. Hidden content stays mounted to retain species, nickname, status, and confirmation drafts during toggling, while leaving the tab order and accessibility tree. Toggling only changes component state and does not write run data.

All sections initially expand, keeping new routes and reference tables available without inferring completion from catches (the model stores no boss completion). Collapse earlier sections to shorten the page. Each section is keyed by run ID and progression occurrence, including repeated boss IDs; switching runs or remounting Tracker resets expansion and route drafts.

Keyboard verification for #7: in a local browser QA run, Enter collapsed Starter, Tab moved directly to Littleroot Town, Space reopened Starter and collapsed May's reference table, and Enter reopened May. Collapsed route headings/counts and boss headings/locations remained in the accessibility tree; hidden forms/tables were absent. Automated component tests additionally cover retained drafts, unique targets, independent toggles, logging/deletion after reopening, no storage writes, and run-switch/remount resets. Screenshot capture was unavailable.

Pages and Navbar subscribe to a stable active-run snapshot through `useActiveRun` and `useSyncExternalStore`. Writes notify subscribers in the same tab, and storage events refresh other tabs. Updates use `updateActiveRun`, which rejects a handler belonging to a run that is no longer active. Navbar switching calls `setActiveRun` then navigates to `/tracker`. Navbar also subscribes to `getRunsSnapshot`, a stable array snapshot keyed by primary and legacy storage text, so the open list follows inactive-run changes even when the active selection is unchanged or null. Menu refreshes use the existing subscription and never save or change selection; there is no polling. Saved-run rows are keyed by ID and name: a renamed or removed target discards its deletion confirmation, returning focus to Load Run if a removed control held focus. Unchanged rows and the active-run rename editor retain unrelated drafts. Both subscriptions clean up on unmount, including under StrictMode.

Run deletion updates the current page through the same subscription without redirecting. Deleting an inactive save preserves selection; deleting the active save selects the first remaining run in library order, or `null` for an empty library.

The Load Run menu offers **Rename active run** when a run is active. Its labeled form starts with the saved name, trims whitespace on submit, and rejects blank names with an inline error. It updates only `name` through the existing guarded persistence path and refreshes the menu list, so navbar and page headings follow immediately. Cancel, Escape, or closing the menu discards the draft; Save/Cancel/Escape return focus to the rename button. Keying the form by run ID clears drafts on run switches. Run identity, encounters, timestamps, and schema are unchanged.

`App.tsx` shows the navbar only on `/tracker`, `/box`, and `/graveyard`. It is deliberately absent on `/` and `/new-run`; the landing page provides its own saved-run picker when no run is active, activating the chosen save before navigating to `/tracker`. Hosting must route SPA deep links back to `index.html`.

## Folder Layout

```text
src/
├── components/
│   ├── NavBar.tsx             # Tabs and saved-run switcher
│   └── PokemonSprite.tsx      # Async sprite display / placeholder
├── pages/
│   ├── Landing.tsx            # Overview, rules, start/continue actions
│   ├── NewRun.tsx             # Run name and selectable game
│   ├── Tracker.tsx            # Progression, logging, status, bosses
│   ├── Box.tsx                # Team/Box transfers and type analysis
│   └── Graveyard.tsx          # Dead encounters in the active run
├── run/
│   ├── storage.ts             # Versioned library, parsing, migration, CRUD
│   └── encounters.ts          # Immutable additions/status changes; Team guard
├── lib/
│   ├── pokemonSprites.ts      # Species slug, sprite fetch and caching
│   ├── pokemonTypes.ts        # Species type fetch and caching
│   └── typeChart.ts           # Gen VI+ chart and pure analysis helpers
├── data/
│   ├── routes.ts              # Deprecated Seaglass route-name shim
│   └── games/
│       ├── index.ts           # Registry, pack lookup, picker options
│       ├── emerald/
│       ├── emerald-seaglass/
│       ├── diamond/
│       ├── pearl/
│       ├── platinum/
│       ├── heartgold/
│       └── soulsilver/        # Each directory has routes.json,
│                              # bosses.json, and progression.ts
├── types/
│   ├── index.ts               # Run, Encounter, Status; game type re-exports
│   └── game.ts                # Pack, route, boss, progression types
├── App.tsx                    # Router, navbar visibility, page shell
├── main.tsx                   # React root / StrictMode
└── index.css                  # Tailwind import
scripts/
├── encounters.test.mjs        # Team-limit regression tests
├── convert-game-packs.mjs     # Convert external xtradata text inputs
└── convert-emerald.mjs        # Older Emerald-only text converter
```

Use `getGamePack()` for game data; `src/data/routes.ts` is a deprecated shim, not the active registry. The converter source text files are not checked into this repository: `convert-game-packs.mjs` expects `xtradata/`, and the older Emerald script expects text files inside the Emerald directory. A fresh clone can build from the committed JSON/TypeScript packs without running either converter. Do not run converters as validators or assume their inputs are available.

## Data Model

The authoritative definitions are `src/types/index.ts` and `src/types/game.ts`.

### Persisted run types

```ts
type Status = "Team" | "Boxed" | "Dead";

interface Encounter {
  id: string;
  routeId: string; // stable RouteDef ID, not a display name
  pokemon: string;
  nickname: string;
  status: Status;
  deathNote?: string;
  diedAt?: string;
}

interface Run {
  id: string;
  name: string;
  gameId: string; // GAME_REGISTRY lookup key
  gameTitle?: string; // optional display-only override
  createdAt: string;
  encounters: Encounter[];
  schemaVersion: number; // created and normalized as 1
}
```

Death notes and recorded death dates are optional and backward compatible. There is currently no catch timestamp or status history. Timeline analytics require new backward-compatible data, not invented history for existing records (#22).

### Game pack types

```ts
interface RouteDef {
  id: string;
  name: string;
  catchPool?: string[];
  uncapturableReason?: string; // documented intentional absence of encounters
  notes?: string;
  subsection?: string;
}

interface BossPokemon {
  species: string;
  types: string[];
  moves: string[];
  item: string | null;
}

interface BossDef {
  id: string;
  name: string;
  location?: string;
  rematch?: boolean;
  team: BossPokemon[];
}

type ProgressionSegment =
  | { kind: "route"; routeId: string }
  | { kind: "boss"; bossId: string };

interface GamePack {
  routes: RouteDef[];
  bosses: BossDef[];
  progression: ProgressionSegment[];
}
```

The model has no per-game type ruleset yet (#17). Boss typings come from pack data; Box analysis types come separately from PokéAPI. Route notes/subsections and boss rematch flags are defined but not rendered as dedicated tracker features.

### Encounter mutation rules

`src/run/encounters.ts` exposes `TEAM_LIMIT`, `TEAM_FULL_MESSAGE`, `isTeamFull`, `addEncounter`, `deleteEncounter`, `editEncounter`, and `changeEncounterStatus`. `deleteEncounter` removes the matching encounter ID without changing other records; a missing ID returns the original run. Additions/promotions to Team are rejected when six or more members are already on Team. Boxed and Dead additions remain possible. Oversized legacy saves are not truncated, and moving members out of Team frees slots. These helpers guard UI mutations; `saveRun` itself does not enforce the Team limit.

`editEncounter` changes only trimmed species/nickname by encounter ID; invalid, missing-ID, or unchanged edits return the original run. Tracker edits use the existing guarded `useActiveRun` update and library subscription, so Box/Graveyard reflect saved corrections. The species picker includes the saved species even when absent from the current catch pool (including routes with no pool); all other options come from that route. Drafts are local until submit, discarded on Cancel/Escape or run switch, and kept with an alert after a failed storage write for retry. Opening focuses the species picker; save/cancel returns focus to Edit. The separate new-encounter logging form remains hidden for occupied routes. No schema changes or migration are needed.

Regression checks cover all statuses, duplicate names, ID isolation, other-save preservation, persistence after remount, shared view updates, legacy out-of-pool species, blank rejection, Cancel/Escape/focus, run switches with shared encounter IDs, and failed-save retry. Browser keyboard/layout and screen-reader checks remain manual QA: Tab to Edit, verify saved field values, change species/nickname, submit with Enter, cancel with Escape, and confirm focus returns and Box/Graveyard show the saved correction.

Tracker defaults a new log to Boxed when Team is full. Its status selector can move an existing Team encounter to Boxed or Dead; promotion back to Team is exposed on the Box page. The six-member fix is already merged (#27 via PR #29), not pending roadmap work.

## Persistence Contract

Run data is local to the browser/origin. Clearing browser storage removes it. Load Run → Export all runs downloads a versioned JSON backup; import and sync are not implemented. See [the backup format](docs/run-library-backup.md).

| Key | Purpose |
|---|---|
| `nuzzy_run_library` | Primary `RunLibrary`, schema 2 |
| `nuzzy_run` | Legacy single run, migrated only when the primary key is absent |
| `nuzzy:poke-sprites:v2` | Sprite lookup cache, separate from run data; reuses successful v1 entries |
| `nuzzy:poke-types:v1` | Species type cache, separate from run data |

```ts
interface RunLibrary {
  schemaVersion: 2;
  runs: Run[];
  activeRunId: string | null;
}
```

### Loading and migration

`getLibrary()` loads the v2 library. Only when the primary key is absent does it try a legacy single run, then an empty library. Successful legacy migration writes the library and removes the legacy key.

An existing primary value containing invalid JSON (including an empty string), a non-object root, an unsupported `schemaVersion`, or a non-array `runs` field is blocked, not treated as missing. `getUnreadableLibrary()` returns its exact text without normalization or migration; ordinary library access throws before a write or legacy migration can occur. The app-level `LibraryRecovery` gate subscribes to library changes and replaces all normal pages/navigation with an accessible recovery message. This protects direct page visits and responds to cross-tab storage events.

Recovery downloads the original text as `nuzzy-recovery-YYYY-MM-DD.txt`, separate from normalized backup export. Reset requires a second explicit confirmation, initially focuses Cancel, supports Cancel/Escape with focus return, and uses `resetUnreadableLibrary(expectedRaw)` to refuse stale confirmations. Failed download/reset attempts show alerts and allow retry. Confirmed reset writes only an empty schema-2 primary library; it retains the legacy key, sprite/type caches, and unrelated storage. The retained legacy save is not automatically migrated while that empty primary exists. Recovery does not repair data or implement import, and does not tighten existing per-run/encounter normalization inside a readable envelope.

Regression tests cover malformed/unsupported envelopes, legacy coexistence, all ordinary storage operations, exact raw download and cleanup, cancellation/focus, failed operations/retry, stale confirmation, every app route, and cross-tab recovery. Native browser download completion and screen-reader behavior require manual QA.

`parseRunRecord` normalizes each run to schema 1. Older records can receive defaults for IDs, name, game ID (`emerald`), and creation time; schema-version-1-or-newer records missing required identity fields are rejected. Legacy `game` supplies `gameTitle` when no title exists.

Encounter normalization preserves stable `routeId` values, or maps legacy `location`/`route` display names through the selected pack. It drops entries without a species or a resolvable route identifier, fills missing IDs, and falls back to the species for a blank nickname. The historical `Alive` value migrates to `Team`; unknown statuses also currently fall back to `Team`. This is permissive save normalization, not strict backup validation.

An absent or stale `activeRunId` makes `loadActiveRun()` return `null` even when runs exist. A load does not automatically persist every normalized library record; later saves do. Run-library writes use `localStorage.setItem` without a general quota/unavailable-storage recovery UI. NewRun catches creation/save failures and shows an inline `role="alert"`; the name and game stay editable, and Begin run or Enter in the name input retries the same save flow. Navigation to Tracker happens only after `saveRun` succeeds. Failed writes leave existing library bytes and the active selection unchanged; no memory-only fallback is used. Sprite/type cache writes are best-effort and separately catch storage failures.

### Storage API

| Function | Behavior |
|---|---|
| `getUnreadableLibrary()` | Return the exact unreadable primary text, or null for an absent/readable library; no migration. |
| `resetUnreadableLibrary(expectedRaw)` | Explicitly replace only the still-matching unreadable primary with an empty library, then notify subscribers. |
| `listRuns()` | Return library runs. |
| `serializeRunLibrary()` | Pretty-print the normalized schema-2 library as JSON, excluding caches. Uses existing legacy migration. |
| `loadActiveRun()` | Return the matching active run or `null`. |
| `setActiveRun(id)` | Activate an existing run; unknown IDs are ignored. |
| `saveRun(run)` | Upsert by ID, set active, persist the library. |
| `deleteRun(id)` | Remove by ID; deleting the active run selects the first remaining run or `null`. Available for each saved run in Load Run after a named confirmation (#11). |
| `createRun({ name, gameId, gameTitle? })` | Build a schema-1 run with trimmed name; caller must persist it. |

## Reference Data and Caching

`pokemonSprites.ts` normalizes trimmed names and curly apostrophes, with explicit PokéAPI aliases for the punctuation-sensitive names in current packs (Farfetch’d, Mr. Mime, Mime Jr., Nidoran♀/♂, Ho-Oh). Current packs do not contain explicitly named alternate forms. The slug helper is also used by type lookups.

Concurrent sprite requests are deduplicated. Successful URLs, HTTP 404s, and explicit `front_default: null` responses are cached in memory and `nuzzy:poke-sprites:v2`. Network errors, other HTTP errors (including rate limits), JSON errors and malformed sprite fields are not cached, allowing later lookups to recover. Existing v1 successes are reused; v1 nulls are ignored because they may represent temporary errors. Invalid cache shapes/entries and unavailable storage are tolerated; run-library storage is untouched. `PokemonSprite` shows a loading placeholder and `?` on failure. Remounting retries temporary failures; there is no background polling or automatic refresh of an already displayed placeholder. Confirmed missing results remain cached.

Sprite regression tests cover pack aliases, v1 recovery, v2 missing-result persistence, corrupt caches, fetch/JSON/HTTP failures, concurrent success/failure deduplication and memory caching when storage fails. The component suite verifies recovery after remount under StrictMode. Real-network availability and visual browser behavior are not covered by these mocked tests.

`pokemonTypes.ts` uses a separate type cache and fetch path. Empty results from failures are cached in memory; successful results are persisted. Box analysis does not clearly label unresolved team members (#18).

`typeChart.ts` calculates defensive multipliers plus super-effective STAB coverage from member types. It uses the Gen VI+ 18-type chart. It does not account for the older rules of the currently selectable games, actual movesets, abilities, or held items (#17).

## How to Add or Enable a Game Pack

1. Choose the exact game/version and document reliable data sources. Keep route/boss IDs stable once saved encounters depend on them.
2. Create `src/data/games/<game-id>/routes.json`, `bosses.json`, and `progression.ts` using the types above. Catch pools are needed for logging; areas without pools currently render a no-data message, not a form.
3. Import those files in `src/data/games/index.ts`, compose a pack with `satisfies GamePack`, define its ID, and add it to `GAME_REGISTRY`.
4. Add a `GAME_OPTIONS` entry. Keep `disabled: true` until data coverage and representative QA are complete; registry membership alone does not enable run creation.
5. Check unique route/boss IDs, valid progression references, repeated segments, empty catch pools, and boss data. Run `npm run validate:games` (also included in `npm test`) for repeatable structural checks across every registered pack. Missing catch pools are reported separately; documented `uncapturableReason` areas are listed independently. New repeats fail unless an exact, reasoned exception is added. See `docs/game-pack-validation.md`. Tracker still skips missing progression references at runtime, so run this check before merging data changes.
6. Spot-check early, middle, and late progression plus encounters, bosses, statuses, Box, and Graveyard; then enable the picker option.

Emerald Seaglass currently has only ten routes, one boss, and no route catch pools. It needs completion and verification, not just removal of `disabled: true` (#2). Platinum repeats the `b6` boss segment; verify whether the fights are distinct before changing it (#15).

## Roadmap and Active Issues

Keep acceptance criteria and completion state in [GitHub Issues](https://github.com/RileighLuvsCatz/Nuzzy/issues). The groups below preserve the longer-term roadmap without marking implemented pages as future work.

### Tracker and navigation

- [#3 — Edit a logged encounter](https://github.com/RileighLuvsCatz/Nuzzy/issues/3).
- [#4 — Delete a logged encounter](https://github.com/RileighLuvsCatz/Nuzzy/issues/4).
- [#5 — Warn before a second encounter on one route](https://github.com/RileighLuvsCatz/Nuzzy/issues/5), while allowing an explicit ruleset override.
- [#6 — Header totals](https://github.com/RileighLuvsCatz/Nuzzy/issues/6): Team, Boxed, Dead, and total.
- [#7 — Collapse/expand progression](https://github.com/RileighLuvsCatz/Nuzzy/issues/7) with keyboard-operable controls.
- [#8 — Accessibility](https://github.com/RileighLuvsCatz/Nuzzy/issues/8): headings, associated labels, menu expanded state, Escape, and focus return.

### Run management

New-run save regression coverage simulates quota and unavailable-storage errors with two existing saves. Both click and Enter paths retain the name/game, accessible retry feedback, saved encounters, active ID and cache bytes across repeated failures. Restoring writes then retrying creates exactly one trimmed, correctly selected run and opens its Tracker; the error is absent after success and remount. These component tests mock browser storage failures; they do not constitute a native browser or screen-reader audit.

- [#1 — Resume saved runs from Landing](https://github.com/RileighLuvsCatz/Nuzzy/issues/1) when no run is active; remove the hidden-navbar instruction.
- [#9 — Active run name in navbar](https://github.com/RileighLuvsCatz/Nuzzy/issues/9).
- [#10 — Rename a saved run](https://github.com/RileighLuvsCatz/Nuzzy/issues/10).
- [#11 — Delete a saved run](https://github.com/RileighLuvsCatz/Nuzzy/issues/11) with a named confirmation.
- [#12 — Saved-run picker in no-active-run states](https://github.com/RileighLuvsCatz/Nuzzy/issues/12).

### Data and reference reliability

- [#13 — Sprite forms and transient-error recovery](https://github.com/RileighLuvsCatz/Nuzzy/issues/13).
- [#14 — Repeatable game-pack validation](https://github.com/RileighLuvsCatz/Nuzzy/issues/14): `npm run validate:games`, integrated into `npm test`; see `docs/game-pack-validation.md`.
- [#15 — Verify Platinum's repeated `b6`](https://github.com/RileighLuvsCatz/Nuzzy/issues/15); distinguish fights or remove a confirmed duplicate.

### Death log and type analysis

- [#16 — Death notes and timestamps](https://github.com/RileighLuvsCatz/Nuzzy/issues/16), preserved through parsing/migration and displayed in the existing Graveyard.
- [#17 — Game-specific type rules](https://github.com/RileighLuvsCatz/Nuzzy/issues/17).
- [#18 — Incomplete coverage and retry](https://github.com/RileighLuvsCatz/Nuzzy/issues/18), rather than presenting unresolved typings as complete analysis.

### Backups and analytics

- [#19 — Versioned run-library export](https://github.com/RileighLuvsCatz/Nuzzy/issues/19): implemented through the Load Run menu, excluding sprite/type caches. [Format and behavior](docs/run-library-backup.md).
- [#20 — Validated import](https://github.com/RileighLuvsCatz/Nuzzy/issues/20), dependent on the export format, with preview and explicit collision/merge behavior.
- [#21 — Basic analytics](https://github.com/RileighLuvsCatz/Nuzzy/issues/21): encounter counts, current deaths/death rate, and most common species; handle zero encounters and ties.
- [#22 — Recorded events for timeline analytics](https://github.com/RileighLuvsCatz/Nuzzy/issues/22): timestamps/history for new events and explicit unknown history for older runs. Longest-streak claims cannot be derived reliably from the current model.

### Additional game packs

- [#2 — Complete and enable Emerald Seaglass](https://github.com/RileighLuvsCatz/Nuzzy/issues/2).
- [#23 — Radical Red](https://github.com/RileighLuvsCatz/Nuzzy/issues/23): choose a version, then split source research, route data, bosses/AI notes, and integration into reviewable tasks.
- [#24 — FireRed/LeafGreen](https://github.com/RileighLuvsCatz/Nuzzy/issues/24): scope shared and version-specific data before splitting per-game work.
- [#25 — Black/White and Black 2/White 2](https://github.com/RileighLuvsCatz/Nuzzy/issues/25): define supported versions/phases and sources before per-title implementation.

Diamond, Pearl, Platinum, HeartGold, and SoulSilver are already selectable; remaining data QA is not the same as adding those games for the first time.

### Long horizon

[#26 — Authenticated run sync](https://github.com/RileighLuvsCatz/Nuzzy/issues/26) follows backups: define ownership, durable storage, revision-based conflicts, local-run migration, offline behavior, and conflict-resolution UI before enabling it.

### UI workstream

`codex/ui-overhaul` is for presentation iteration while documented issues are fixed. Keep UI commits and behavior fixes separable, coordinate shared components to avoid conflicting edits, and preserve saved-run compatibility. A visual refresh does not by itself complete an accessibility, persistence, or data-correctness issue.

## Development and Verification

```bash
npm ci
npm run dev
npm test
npm run lint
npx tsc -b
npm run build
npm run preview
```

`npm test` currently runs five Node tests for encounter/Team-limit mutations, not a comprehensive UI, storage, type-chart, or game-pack suite. It imports TypeScript directly, so use a compatible Node release. `npx tsc -b` checks both project references; a bare `tsc --noEmit` at the root does not replace that check.

Baseline for this refresh, reviewed from main commit `f8e62b52f978d9f03a15ccf4d01d1a11ddcf3630` with Node 26.7.0 and npm 11.19.0:

- `npm test`: five passed.
- `npm run build`: passed, including TypeScript project checks.
- `npm run lint`: six existing `react-hooks/set-state-in-effect` errors in NavBar, PokemonSprite, Box (two), Graveyard, and Tracker.
- `npm audit`: reported 12 dependency vulnerabilities (one low, two moderate, nine high). This is a dependency-audit snapshot, not proof that all advisories are exploitable in the deployed app; investigate separately rather than silently changing the lockfile in a docs PR.
- Read-only structural review of all registered packs found no duplicate route/boss IDs or unresolved progression references, but confirmed Platinum's repeated `b6` and missing catch pools. This was not canonical gameplay-data verification or a replacement for #14.

No dependency upgrades, gameplay fixes, or UI implementation changes are part of this documentation refresh. Browser interaction QA remains necessary when tackling those issues.

### Run analytics verification

Issue #21 adds a summary on Tracker using `run/analytics.ts` and `components/RunAnalytics.tsx`. Species are grouped by saved species name (trimmed), across every status; all tied leaders are listed alphabetically. Death rate is displayed to at most one decimal percentage point, with no denominator reported as unavailable. The existing encounter totals remain available. No persisted fields or schema versions change, and no timestamps or streaks are inferred. Pure tests cover empty, tied, single-winner, all-alive, all-dead and fractional rates; the component suite covers summary updates, active-run switching, remounts and read-only rendering. Manual responsive and screen-reader QA remains to be performed.

### Tracker and run-picker keyboard QA (#8)

Checked on 2026-12-02 in the local in-app browser with a separate Emerald run named `Issue 8 keyboard QA`; existing saves were preserved.

1. Focus Load Run and press Enter. Its expanded state becomes true; Tab reaches the first saved-run button.
2. Press Escape from a saved-run button. The list disappears, expanded state becomes false, and focus returns to Load Run. No save is changed.
3. Press Space to reopen, then Tab and Enter to select a save. The list closes and Load Run retains focus. Repeat with an older save to verify Tracker changes to that run.
4. Tab through Tracker, Box, and Graveyard navigation to Starter's species select, then nickname and initial status. Native select keys work. The browser accessibility snapshot exposes `Pokémon for Starter`, `Nickname for Starter`, and `Initial status for Starter`, plus h1/h2/h3 headings.
5. Choose Torchic, type `Ember`, choose Boxed, Shift+Tab to nickname, and press Enter. A single Boxed encounter appears, the logging controls disappear, totals update, and focus moves to the Starter heading.

All five checks passed. Automated component tests additionally cover unique/associated labels across all Emerald route forms, picker dismissal without storage writes, empty-library Escape, outside-click dismissal, persisted selection, and the current-page navigation attribute. `node scripts/react-state.test.mjs` passes 24 cases; `npm test`, lint, production build (including TypeScript), and `git diff --check` pass. Existing non-failing Navbar act warnings remain in the component suite. This is targeted keyboard and accessibility-tree verification; a screen reader and a full accessibility audit were not run.

### Saved-run deletion QA

Open Load Run and tab to a saved run’s Delete button. Activate it with Enter or Space: the confirmation names the run, warns that encounters are removed, and initially focuses Cancel. Cancel or Escape must leave storage unchanged and return focus to Delete; Escape from the menu closes it and returns focus to Load Run. Closing/reopening the menu discards pending confirmations. Confirm deletion of an inactive save and verify the active run stays selected. Confirm deletion of an active save from Tracker, Box, or Graveyard: the first remaining library run should appear immediately; deleting the final save should offer Start a new run. Reload to verify persistence.

The component suite automates these state/focus outcomes, duplicate-name ID isolation, absent/stale active IDs, and failed-write retry. Native browser keyboard behavior and screen-reader announcements still need manual QA.


### Death details (#16)

Graveyard offers Add/Edit death note on each Dead encounter. The labeled textarea starts focused and prefilled. Save trims surrounding whitespace; blank removes the note. Cancel/Escape discards the draft and returns focus to the action, as does a successful save. Failed writes show an alert, keep the draft, and allow retry. Run/encounter keys discard drafts on run switches, even when encounter IDs are shared across runs. Updates use the existing guarded active-run API and subscriptions.

`editDeathNote` updates only the matching Dead encounter by ID, preserving its timestamp, identity, status, and all other records. `addEncounter` timestamps new Dead logs; `changeEncounterStatus` timestamps each transition into Dead (including a later death after a status correction). Moving away from Dead retains the note and date, and a later death retains the note while replacing the recorded date. This is the latest recorded death, not a history or inferred in-game time. Notes can be revised or removed afterward in Graveyard.

Storage normalization/migration and JSON export preserve nonblank string notes and parseable string dates. Malformed optional details are omitted without losing the encounter. Existing undated deaths show “Death date unknown”; loading or editing their notes never manufactures a date. Run/library schema versions remain 1/2 because fields are optional.

Automated checks cover timestamps, immutability, ID isolation, status guards, note removal, old/legacy saves, malformed optional fields, export, remount persistence, other-run preservation, labels, focus, Cancel/Escape, shared-ID switches, and failed-save retry. Manual QA: mark a Team/Boxed member Dead, open Graveyard, add a multiline note, reload, edit/clear it, cancel with Escape, and switch runs while editing. Check local date formatting, narrow-screen wrapping, keyboard focus, and screen-reader labels in a browser.


### Live saved-run menu QA (#55)

Automated component coverage simulates cross-tab library create/rename/delete/clear events with an unchanged or null active selection; checks newest-first ordering, empty state, same-tab external writes, selection of refreshed saves, stable snapshots, no refresh writes/loops, focus after target changes, unrelated rename drafts and deletion confirmations, and subscription cleanup under StrictMode. These are jsdom storage-event simulations; native two-tab and screen-reader QA remain manual.

Manual procedure: open two tabs on the same origin, with Load Run open in the first. In the second, create a save, rename an inactive save, and delete it; verify the first list updates without reopening and retains newest-first ordering. Repeat with no active run. Begin a deletion confirmation in the first tab, then rename or delete that target in the second: the stale prompt must disappear and focus return to Load Run if it held focus. Changes to a different save must retain the confirmation and any active-run rename draft. Clear browser storage in the second tab and verify the first shows No saved runs and No active run without recreating library data. Select a newly listed save and verify Tracker and selection persistence.
