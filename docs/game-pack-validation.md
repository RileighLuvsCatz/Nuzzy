# Game-pack validation

Run `npm run validate:games` from the repository root. `npm test` runs the same check before regression tests. It imports `GAME_REGISTRY` through the installed tsx loader, so it covers every registered pack, including disabled Emerald Seaglass, without needing converter input files or network access. Use `npm ci` first on a fresh clone.

The command exits 1 for duplicate or blank route/boss IDs, unresolved progression references, unknown progression kinds, unexplained repeated route/boss segments, contradictory catch-pool declarations, or stale repeat exceptions. IDs are unique within each pack and kind; a route and boss may share an ID. Diagnostics use one-based progression positions and include game/record IDs.

Missing or empty catch pools are a separate data-review report, not structural failures. To declare an intentionally uncapturable area, add a nonblank `uncapturableReason` to its route definition and omit/empty its catch pool. Such areas appear separately with their explanation. A reason together with a populated pool is an error. Do not mark an area uncapturable merely to hide incomplete data; this change classifies none of the existing gaps that way. This metadata is for validation; Tracker's existing no-catch-data rendering remains unchanged.

Repeated segments fail by default. `KNOWN_REPEATS` in `scripts/game-pack-validation.mjs` permits only an exact kind, ID, complete list of one-based positions, and nonblank reason per pack. Changing the occurrence count or positions fails validation until the exception is reviewed. Removing the repetition also fails until its stale exception is removed. This supports documented intentional revisits without globally ignoring duplicate segments.

The sole initial exception is Platinum `boss:b6` at positions 77 and 80. It remains a visible warning linking issue #15, **not a claim that the duplicate is intentional**. Resolving that issue requires reliable gameplay sources; remove or revise the exception alongside the verified data fix.

Current baseline: seven packs, zero structural errors, one known-repeat warning, and 20 missing catch pools (including ten in disabled Seaglass). Warnings and missing pools do not cause a nonzero exit. Passing validation does not prove story completeness, correct encounter availability, accurate boss teams, or readiness to enable a disabled pack. Continue source review and representative Tracker QA as described in `nuzzyTodo.md`.
