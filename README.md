# Nuzzy — Nuzlocke Tracker

A browser-based tracking tool for Pokémon Nuzlocke challenge runs, built with React, TypeScript, and Tailwind CSS. Run data is saved locally in your browser; there is no account or cloud sync.

## Current Status

Nuzzy is in active, early development. This overview describes features implemented on `main`, not everything proposed or being iterated on in feature branches. Implemented does not mean every game pack or interaction has completed QA.

### Implemented

- **Landing page** — Project overview, Nuzlocke basics, new-run action, a continue link when a run is active, and a saved-run picker when no run is active.
- **Run management** — Create and name multiple runs, persist them in a versioned localStorage library, and switch between them from the navbar on Tracker, Box, and Graveyard pages. The navbar displays the active run name, truncating long names to fit. Open **Load Run → Rename active run** to edit it; Save name trims surrounding whitespace and rejects blank names, while Cancel or Escape discards the draft. Renaming updates the saved-run list and page headings immediately. The open saved-run list stays current after changes in this or another tab. Renaming or removing a listed run cancels its pending deletion confirmation; unrelated editing drafts remain available. Each saved run has a Delete action with a named confirmation; deleting the active run selects the first remaining save, or shows the empty state when none remain.
- **New-run save feedback** — If browser storage rejects creation, an inline alert keeps the entered name and selected game available. Use Begin run again (or Enter in the name input) to retry; Tracker opens only after the run is saved.
- **Encounter editing** — Correct a saved species or nickname from its Tracker entry. The editor starts with saved values, trims names, rejects blank nicknames, and preserves the encounter ID, route, and status. Cancel/Escape discards the draft; save updates Box and Graveyard through the run library.
- **Encounter deletion** — Delete a mistaken log from its Tracker entry after a named confirmation. Route counts, Box, and Graveyard update from the saved run; Cancel or Escape keeps the encounter.
- **Logged route display** — Once a route has an encounter, its logging form (Pokémon dropdown, nickname input, initial status, and Log button) is hidden. Saved encounters keep their status, Edit, and Delete controls. Deleting the last encounter restores the form.
- **Progression tracker** — Routes and boss fights in game order, species selection from route catch pools, nicknames, per-route encounter counts, and inline status changes.
- **Collapsible progression** — Activate a route or boss heading with a click, Enter, or Space to hide/show its contents. Route names/counts and boss names/locations stay visible. All sections start expanded; drafts survive toggling. Expansion resets when switching runs or reopening Tracker.
- **Keyboard accessibility** — Tracker has run → progression → route/boss headings and associated, route-specific logging labels. Load Run exposes its expanded state, supports Escape with focus return, and keeps native Tab/Enter/Space navigation. The current navigation tab is announced as the current page.
- **Encounter totals** — Team, Boxed, Dead, and total counts above progression, updated immediately when encounters or the active run change.
- **Run analytics** — Tracker summarizes total encounters, current deaths, death rate (Dead / all saved encounters), and all tied most-common species. Empty runs show an unavailable rate and no most-common species. Counts include every status and update with the active save; no historical streaks are inferred.
- **Encounter statuses** — `Team`, `Boxed`, and `Dead`. New Team additions and promotions are limited to six Pokémon. Full-team logging defaults to Boxed; older oversized teams remain readable and can be corrected.
- **Boss reference** — Team tables with species, types, moves, and held items.
- **Box and Team** — Dedicated view with transfers between Team and Box, type badges, and a Team count.
- **Type analysis** — Team weaknesses, resistances, super-effective STAB coverage, and coverage gaps. This currently uses modern PokéAPI typings and a Gen VI+ chart for every game, not the selected game's rules; see [#17](https://github.com/RileighLuvsCatz/Nuzzy/issues/17). STAB coverage is based on species types, not recorded movesets.
- **Graveyard** — Fallen Pokémon from the active run, with nickname, species, encounter location, and editable death notes. New deaths record a date; older undated deaths stay explicitly unknown. Save trims notes, blank removes them, and Cancel/Escape discards the draft. Failed saves keep drafts for retry.
- **Sprites** — PokéAPI lookups with explicit pack-name aliases, memory/localStorage caching, in-flight request deduplication, and a placeholder when unavailable. Temporary lookup failures retry on later lookups (including remounts); confirmed missing sprites remain cached.
- **Run-library export** — Load Run → Export all runs downloads a versioned JSON backup of every saved run and the active-run ID, excluding sprite/type caches. See the [backup format](docs/run-library-backup.md). Import is not implemented yet.
- **Unreadable-library recovery** — Damaged JSON, unsupported library versions, and malformed library envelopes show a recovery screen on every page. Ordinary writes and legacy migration are blocked. Download the exact raw text, then explicitly confirm a reset to an empty library; Cancel/Escape preserves the data. Legacy saves and caches are retained.
- **Persistence migration** — Legacy single-run saves and older encounter shapes are normalized on load.

### Game packs

| Game | Run creation |
|---|---|
| Pokémon Emerald | Selectable |
| Pokémon Diamond | Selectable |
| Pokémon Pearl | Selectable |
| Pokémon Platinum | Selectable |
| Pokémon HeartGold | Selectable |
| Pokémon SoulSilver | Selectable |
| Pokémon Emerald Seaglass | Registered but disabled; incomplete routes, catch pools, and boss progression ([#2](https://github.com/RileighLuvsCatz/Nuzzy/issues/2)) |

Selectable packs contain route, boss, and progression data; this is not a claim of complete or authoritative coverage. `npm run validate:games` checks all registered packs, including disabled ones, and also runs before the test suite. Duplicate/blank IDs, broken progression references, and unexplained repeated segments fail the check. Missing catch pools are reported separately; areas intentionally without encounters can supply a documented `uncapturableReason`. Platinum’s known repeated `b6` is an explicit warning pending [#15](https://github.com/RileighLuvsCatz/Nuzzy/issues/15); validation does not verify canonical gameplay data. See [the validation guide](docs/game-pack-validation.md).

### Known gaps

Route logging is limited to empty routes; older multiple-encounter saves remain readable. Backup import is also absent. Landing, Tracker, Box, and Graveyard offer a saved-run picker when no run is active. Type analysis can be incomplete after failed lookups. Sprite lookup failures show a placeholder; temporary errors retry when the sprite mounts again rather than polling in the background.

See [GitHub Issues](https://github.com/RileighLuvsCatz/Nuzzy/issues) for current status and acceptance criteria; the roadmap below is a direction, not a second task-status tracker.

## Development

```bash
npm ci
npm run dev

# Validate game packs, then run regression tests
npm test

# Check game-pack structure and report catch-pool gaps
npm run validate:games

# Lint
npm run lint

# Type-check both TypeScript projects
npx tsc -b

# Type-check and build for production
npm run build

# Serve the production build locally
npm run preview
```

The tests import TypeScript source directly with Node; use a Node release that supports this. The documentation refresh was checked with Node 26.7.0 and npm 11.19.0. Production hosting needs an SPA fallback to `index.html` for direct visits to `/new-run`, `/tracker`, `/box`, and `/graveyard`.

### Tech stack

React 19, Vite 8, React Router 7, Tailwind CSS 4 (Vite plugin), TypeScript 5.9, and ESLint 9. Dependency ranges and executable scripts are in [package.json](package.json).

## Roadmap

[GitHub Issues](https://github.com/RileighLuvsCatz/Nuzzy/issues) is the active state tracker. [nuzzyTodo.md](nuzzyTodo.md) explains the architecture, persistence contract, and issue-linked backlog.

### Near-term: reliability and UI iteration

- Make saved runs easy to resume and manage; show the active run clearly ([#1](https://github.com/RileighLuvsCatz/Nuzzy/issues/1), [#9–#12](nuzzyTodo.md#run-management)).
- Edit/delete encounters, warn on duplicate-route catches, add totals, collapse progression sections, and improve keyboard/accessibility behavior ([#3–#8](nuzzyTodo.md#tracker-and-navigation)).
- Harden sprites, validate game packs, and resolve Platinum's repeated boss segment ([#13–#15](nuzzyTodo.md#data-and-reference-reliability)).
- Make type analysis game-aware and explicit about missing data ([#17–#18](nuzzyTodo.md#death-log-and-type-analysis)).
- Iterate on presentation in `codex/ui-overhaul` alongside issue-scoped fixes. Branch work is not shipped until merged into `main`; preserve run persistence and behavior while changing the UI.

### Later: backups, insights, and game support

- Validated import of versioned run-library backups ([#19](https://github.com/RileighLuvsCatz/Nuzzy/issues/19), [#20](https://github.com/RileighLuvsCatz/Nuzzy/issues/20)).
- Basic run analytics, followed by recorded events for meaningful timeline metrics ([#21](https://github.com/RileighLuvsCatz/Nuzzy/issues/21), [#22](https://github.com/RileighLuvsCatz/Nuzzy/issues/22)).
- Complete and enable Emerald Seaglass ([#2](https://github.com/RileighLuvsCatz/Nuzzy/issues/2)).
- Add version-scoped Radical Red data and boss/AI references, FireRed/LeafGreen, and Black/White plus Black 2/White 2 packs ([#23–#25](nuzzyTodo.md#additional-game-packs)).
- Long horizon: authenticated durable run sync with offline support and conflict handling, after backups are established ([#26](https://github.com/RileighLuvsCatz/Nuzzy/issues/26)).

## What is a Nuzlocke?

A Nuzlocke is a self-imposed Pokémon challenge. Common rules include catching only the first encounter in each area, treating fainted Pokémon as permanently unavailable, and nicknaming catches. Optional rules vary by player. Nuzzy helps record the run; it does not enforce every ruleset or detect events in the game itself.

## Contributing

This is currently a personal project, but contributions are welcome. Start from an existing issue or discuss a new one, create an issue-scoped branch, run the available checks, and open a pull request. Keep presentation changes and behavior fixes reviewable, and verify that older saves still load when changing persistence.

## License

The repository does not currently include a `LICENSE` file. A license needs to be added before this documentation can point to licensing terms.

## Acknowledgments

- Pokémon and related properties belong to Nintendo, Game Freak, and The Pokémon Company.
- Emerald Seaglass ROM hack by the Seaglass development team.
- Radical Red ROM hack by Soupercell and the RR team.
- Nuzlocke challenge created by Nick Franco (Nuzlocke Comics).
- Project inspiration: [Nuzlocke.app](https://github.com/domtronn/nuzlocke.app).

Project: [RileighLuvsCatz/Nuzzy](https://github.com/RileighLuvsCatz/Nuzzy).

Nuzzy is a fan-made tool and is not affiliated with Nintendo, Game Freak, or The Pokémon Company.
