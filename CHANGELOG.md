# NEON PURGE — Changelog

## [Unreleased]

### Added
- The game now follows live operating-system reduced-motion changes until the player explicitly chooses a motion setting; an explicit ON or OFF choice remains authoritative.
- Settings and selection controls expose their current state with `aria-pressed`, including audio, graphics, FPS, difficulty, language and mobile controls; three-way target priority remains a descriptive state rather than a false binary toggle.
- **7-day daily-contract history strip:** the daily panel now paints the last seven UTC days as a labelled group, marking completed days and today, instead of showing only a streak integer. Built from the `completedDates` set that was already persisted, diffed by signature so it does not repaint every frame.
- **Localized artifact codex:** artifacts now render as DOM nodes with translated names and descriptions, an owned/locked state per card and an `X/N unlocked` progress line. Stored ids are allowlisted, deduplicated and cannot inject markup.
- Gameplay banners and achievement unlocks are mirrored into a polite live region, so transient on-screen feedback is announced to assistive technology instead of being visual-only.
- `npm run test:quest-dom` counts the DOM elements the quest renderer creates across 240 quest-state changes and fails above a budget of 12; `scripts/lint.js` rejects a static `aria-label` without a `data-aria-key` and a `data-aria-key` missing from either language table.
- Two Playwright specs assert the rendered result of the above in a real browser: the live region's computed accessibility state, the seven-cell streak strip, and Vietnamese accessible names, artifact copy and streak labels.

### Changed
- Vietnamese now covers the surfaces that previously ignored the language toggle: banners, quest titles and the `MAIN`/`SIDE`/`COMPLETE!` widget chrome, gameplay float text beyond the original eight phrases, artifact names and descriptions, the daily countdown, and 24 static accessible names.

### Fixed
- `showBanner()` painted its argument verbatim, so 11 hardcoded banners stayed English in a Vietnamese session. Banner text is translated before it reaches the DOM; call sites that already translate are unaffected.
- The quest widget rebuilt its entire subtree on every quest event (13 elements per call, measured 3121 element creations per 240 changes). It now diffs a per-card signature and writes only changed fields: 0 element creations for the same burst, with the DOM node count bounded by the card pool.
- `newGame()` emptied the enemy list without clearing the spatial grid, so `gridQuery()` could still return entities from the previous run while the loop was inside an ad interstitial that skips the rebuild. The grid is now cleared on reset and on the Adventure evacuation path.
- `newGame()` documented clearing the object pools but cleared three of five; `ebulletPool` and `ghostPool` carried objects across a run boundary. All five are now cleared.
- The automated suite aborted with a heap OOM instead of printing a report: `bootDesktop()` created ~100 JSDOM windows that nothing released. Each case's windows are now closed in a `finally`, and the remaining jsdom `vm`-context retention is covered by an explicit, documented heap ceiling.
- Fixed a latent test flake in which the random quest pool could occupy the same side slot as the combo-chain probe, duplicating its title and making the combo assertion ambiguous on roughly one run in five.

## [v1.2.1] — 2026-12-13

### Added
- The menu's daily contract panel now shows a localized countdown to the next UTC reset and refreshes on minute boundaries, UTC rollover, and tab return.
- The achievement gallery shows bounded, accessible progress bars for active-run milestones and daily objectives; achievement titles and progress labels are localized in English and Vietnamese.

### Fixed
- Malformed `np_shopOwned_v3`, `np_adv_badges`, and `np_artifacts` values now recover without boot errors. Shop levels are allowlisted/clamped, artifact IDs are deduplicated/whitelisted, Adventure badge counters are normalized and capped at 100 per map, and speed/dodge plus current HP are normalized after persistent bonuses.
- Failed daily-contract writes remain dirty for bounded retry/pagehide recovery. At UTC rollover, the newest validated completion dates from the in-memory and persisted histories are unioned before the 400-date cap, preserving streak history across concurrent-tab updates.

## [v1.2.0] — 2026-12-13

### Added
- **UTC daily contracts:** six deterministically rotated objectives reset at UTC midnight; progress is bounded, debounced, persisted across reloads, and reloaded from CrazyGames cloud data when available. A visible progress/streak panel reports the UTC date, target, completion and consecutive-day count.
- **Daily achievement milestones:** completing a contract unlocks DAILY DRIVER; 7- and 30-day consecutive UTC streaks unlock DEDICATED and DAILY LEGEND. Completed dates are validated, deduplicated, sorted and capped to 400 records.
- **Achievement gallery:** the menu now shows all 19 achievements with locked/earned status, accessible expand/collapse state, live unlock counts, English/Vietnamese copy and safe text-node rendering.

### Fixed
- Achievement saves now copy only known catalog IDs explicitly set to `true`; hostile, unknown and prototype-related storage keys cannot pre-unlock achievements. Unlocks reject unknown IDs and remain idempotent.
- Clear-data removes the daily contract key, cancels pending debounced writes, resets the in-memory streak/progress view, and refreshes the achievement gallery before reload; inconsistent stored completion markers normalize progress to the completed target.

## [v1.1.0] — 2026-12-13

### Added
- **Minified production artifact:** the pinned Terser build compresses only the production game-script body into `dist/index.html`, leaving modular sources and root `index.html` readable. The audited artifact is 23.4% smaller raw, with 28.4% gzip and 28.2% Brotli savings; CI runs the full jsdom suite against both source and distribution output.
- **Selectable ship classes:** four balanced/scout/vanguard/engineer profiles add explicit hull, speed, pickup-range and turret-efficiency trade-offs. The menu selection is localized and keyboard-accessible, persists for future runs, is recorded in the run archive, and travels with checkpoint saves so Continue restores the run's class without overwriting the next-run preference. Clear-data resets the choice to Balanced. Regression coverage exercises each profile, hostile settings, save/Continue, and clearing profile data.
- **Best-run sharing:** the archive's SHARE BEST RUN action formats the top record with score, kills, mode/map, difficulty, ship class and duration. It uses the Web Share API when available, falls back to clipboard, then to a selectable localized text area; cancel/failure states and the manual-copy control are accessible and localized in English and Vietnamese.
- **DPS window ring buffer:** replaces linear array shifts after the 1,000-hit cap with a bounded constant-time append/expiry ring that preserves oldest-to-newest summation, reuses its numeric records, and resets cleanly between runs. Regression coverage pins rollover order, object reuse and three-second expiry.
- **Repeatable lifecycle stress test:** `npm run test:stress` drives 50 deterministic fresh-run/checkpoint/return cycles across all four ship classes, validates the saved class and archive cap, and runs in both local CI and GitHub Actions.
- **Auto-fire target priority:** the Settings panel cycles auto-fire targeting through nearest, elite, and boss priorities. When the preferred class is absent, targeting falls back to the nearest live enemy in the same spatial-grid pass; the allowlisted mode is persisted. `O` toggles auto-fire and `V` cycles priority during combat, with key-repeat protection. English and Vietnamese controls/tutorial text are updated.
- **Defensive Adventure map selection:** map IDs are allowlisted and resolved through fixed selectors; the card, art, and detail modal are validated before changing state. Invalid IDs or incomplete markup return `false` without partial state changes.
- **Benchmark artifact integrity:** fresh benchmark reports retain per-run summaries and best-of-run values for every measured timing, memory, and frame-count metric. `npm run check:benchmarks` recomputes all schema-2 paired stats and rejects stale report paths, provenance, hashes, or metric results; the guard runs in local and GitHub CI.
- **Top-5 run archive (menu leaderboard)**: every completed run (death or Adventure victory) is reduced to a bounded, validated record in `np_run_archive_v1` — score, wave, kills, elapsed time, mode/map, difficulty, win flag and top damage cause. Sorted by score desc / wave desc / time asc, capped at five, displayed in a collapsible localized panel on the splash, and reported as `ARCHIVE RANK #n` on the death screen. Non-array blobs, non-finite scores, out-of-range fields and markup are discarded by one sanitizer; the key joins the CrazyGames data migration and the clear-all-data wipe. Rendering happens only on death/victory/menu/language change — zero per-frame DOM work. Guards: tests "the run archive is bounded, sorted, tamper-proof and persisted under one key", "death and victory archive runs, rank them and show the damage breakdown", "the leaderboard panel is localized and costs no per-frame DOM work", "static guards pin the archive wiring and localized HUD labels".
- **Instant keyboard retry**: `R` on a settled death screen starts a fresh run (the RETRY button remains for touch), guarded against ad playback, platform input locks, open confirm dialogs, the 1200 ms death wipe and hard-data-wipe reloads. `R` remains the Nova Burst skill during play. The death overlay states the shortcut in the active language. Guard: test "R retries only from a settled death screen" + a real-browser E2E spec.
- **Top-3 damage breakdown** (upgrade of the single `KILLED BY` row): the death screen now also lists the three largest damage causes with their share of the same `stats.dmgTaken` total, so the percentages cannot contradict the `DMG TAKEN` row. Guard: test "death and victory archive runs, rank them and show the damage breakdown".
- **Boot-time settings schema guard**: `__npSanitizeSettings()` normalizes the stored blob once before any consumer reads it (finite, in-range numbers; `fpsCap` from the four real presets; `gfx` an integer 0–3). A literal `null` no longer crashes boot with `Cannot read properties of null (reading 'lang')`, and hostile `vol`/`sfxVol`/`gfx`/`fpsCap` values can no longer reach `HTMLMediaElement.volume`, the GFX lookup tables or the render throttle. Unknown keys pass through; `difficulty`/`gameMode` keep their existing null-rejecting restore guard. Guard: test "a hostile settings blob cannot crash boot or install out-of-range values".
- **Session preferences (difficulty + game mode) persist across reloads**: `saveSettings()` now records `difficulty` and `gameMode` alongside the other settings, every difficulty button and `selectGameMode()` persist through it, and a boot-time restore applies both with a tamper guard (difficulty must be an in-range integer index, mode must be `classic`/`adventure`) and repaints the selection WITHOUT auto-opening the Adventure map panel. Guard: test "difficulty and game mode persist across reloads".
- **CONTINUE run summary**: the menu's CONTINUE button now states what it will resume — `CONTINUE · WAVE n · mm:ss` for Classic, `CONTINUE · <map title> · mm:ss` for Adventure — rendered through `TT()`/`L()` so it re-renders on a language switch, refreshed on backToMenu/die/applyLang, and cleared when death or a manual wipe removes the save. Guard: test "CONTINUE button shows the saved run summary".
- **Boss-bar HP percentage**: `refreshBossBar()` writes `DANGER <variant> · WAVE n · NN%` and mirrors the fill width from the same computed percentage, replacing the unconditional per-frame `bossFill.style.width` writes in both `updateBoss` branches (the HUD bars already had the same guard) and the spawn-time name write in `startBossWave`'s timer (label now lands with the actual spawn, covering scheduler/resume/QA spawn paths). A width-setter spy pins the write budget: 0 writes over steady frames, 1 per real change. Guards: tests "boss bar reports a live HP percentage" and "boss bar width writes are change-guarded".
- **Damage provenance on the death screen**: every `damagePlayer()`/`weatherDamage()` call site now names its cause (enemy, tank, bomber, laser, boss beam, enemy bullet, hazard, meteor, lightning, weather, twister). The table lives on `stats.dmgByCause` (fixed 12-key record, no per-hit allocation, rides the checkpoint save), and the death screen prints the largest contributor as `KILLED BY · <share>%`. The share is computed against `stats.dmgTaken` — the same counter the `DMG TAKEN` row prints — so the two rows cannot disagree.
- **Personal-best delta on the death screen**: `die()` snapshots `highScore` before the record test, so the subtitle states the distance to the previous best (`+234 VS BEST`, `-1800 VS BEST`) instead of only the new number. Hidden on a first-ever run, where the previous best is 0 and a delta would be noise.

### Fixed
- **Legacy weather-pin test shim:** append the test-only compatibility hook to the stripped game-script body instead of guessing at the last nested `})();`; modern `__npQA.setWeather` bundles skip it. This fixes minified-bundle test boot failures and keeps old frozen benchmark fixtures measurable. Regression tests cover both the semicolonless nested-IIFE failure shape and the modern setter.
- **Build asset-path validation:** fix quoted-asset extraction to stop at either quote style. Minification had collapsed music paths onto one line, exposing a false match that treated several filenames as one missing asset.
- **Submerged Mole auto-targeting:** Mole state uses `dive: true` with sibling `under: true`; the nearest and priority selectors incorrectly looked for `dive.under`. Both now use the actual runtime shape, with regression coverage for a submerged elite that remains in the test grid.
- **CodeRabbit review round (PR #14) — eight findings, all verified against the code and all fixed.** 1) A gold/ad revive returned the same run to play after its death had already been archived, so one run could occupy two top-five slots; both revive paths now withdraw the provisional row and a fresh run drops the reference. 2) A failed `localStorage.setItem` (quota) still published a rank and mutated the in-memory top five, so the run vanished after reload; the next array is now committed only after a successful write. 3) The cooldown cache key (`Math.round(t/100)/10`) disagreed with the displayed one-decimal text at values like 1150 ms, leaving stale text; both now derive from the same integer tenths. 4) `R` accepted Adventure victory (`state='dead'` but no death overlay) and discarded the results; retry now requires `#deathOverlay.show`. 5) Mobile cooldown labels and clip-path strings were still composed every frame — cached and quantised, with the label counter extended to mobile. 6) `BENCHMARK.md` documented unsupported `--step`/`--warmup`/`--dom-churn-seed` flags; the real command and harness-constant config are recorded. 7) The claim that all A/B deltas sit inside the A/A bounds was wrong (run 2 boot, run 1 combat p95, run 2 combat mean exceed them) — corrected to keep those as unresolved adverse signals. 8) The candidate canvas record was attributed to the baseline commit; provenance now names the measured candidate commit. Five new guards (tests 150–154) plus extended static wiring checks; suite 155/155.
- **A death during the 1200 ms entry wipe silently resurrected the run**: `die()` started its own wipe without discarding the pending `SceneManager.nextState='playing'` / `onCommit` from `startFreshRun()`, so `tickSceneTransition()` committed the stale transition ~1 s after the death screen appeared and set `state='playing'` with the player at 0 HP. `backToMenu()` already discarded those fields for exactly this reason; `die()` and `winAdventureMode()` now do the same (the victory path also cancels its pending wipe). Guards: tests "a death inside the entry transition stays dead through the wipe", "an Adventure victory discards a pending scene transition too", "R retries only from a settled death screen".
- **Vietnamese HUD leaked English `GOLD` / `LVL` / `RELOAD` / `SWING` / `CHARGE` / `NO MANA`, and never repainted on a language switch**: `updateHUD()` used English literals and its string cache had no locale key, so switching language mid-run left the old words on screen until the number changed. All six labels now go through `TT()`/`L()` and each cache includes the active locale (per skill, not one shared flag). Guards: test "HUD gold, level, weapon and skill labels follow the language and refresh live".
- **~10 short-lived strings per HUD frame**: `updateHUD()` composed `GOLD n`, `LVL n`, `scaleY(r)`, `1.2s` and five cooldown labels every frame only to compare them against the previous string. Numeric/state mirrors now compose a label only when the rendered value can change; the cooldown overlay ratio is quantised to 1/1000 (sub-pixel), keeping the exact change-guarded DOM-write contract. `__npHudFormatCount` makes this deterministic: 25 steady HUD refreshes and 30 live steady frames compose zero labels. Guards: test "steady HUD frames compose zero labels while changed values still repaint".
- **Vietnamese reroll cost label leaked raw 'GOLD'** (`updRerollBtn` built `TT('GOLD')+' '+cost` only for the gameMode adventure variant and used a literal `'GOLD '` otherwise). The label now always reads `TT('GOLD')+' '+cost` → `VÀNG n` in vi. Guard: test "reroll cost label and gameplay gold text translate in Vietnamese".
- **Vietnamese gameplay float text dropped standalone 'GOLD' words**: `trGameplayText` replaced the full phrases (`NOT ENOUGH GOLD`, `REROLLED · GOLD -n`, `GOLD +n`) but a bare `GOLD` token (boss-reward style text) stayed English; a `/GOLD/g → TT('GOLD')` pass now runs after the phrase replacements (phrase first, so `NOT ENOUGH GOLD` keeps its dedicated wording). Same guard as above, including the phrase-precedence assertion.
- **Adventure HUD wave label showed raw English map names in Vietnamese** (`MUTATED ZONE` / `ENDLESS SAHARA` were literals in `updateHUD`). Both branches now use `L('MAP_MUTATED_TITLE')`/`L('MAP_SAHARA_TITLE')` (vi: `VÙNG ĐỘT BIẾN` / `SA HARA VÔ TẬN`). Guard: test "adventure HUD wave label is translated per map".
- **DASH TRAINING quest counted every dash attempt**: `trackQuestEvent('dash',…)` fired before the direction and mana checks, so spamming dash with no direction/no mana/completed cooldown advanced the quest for free. The event now fires only on a paid dash. Guard: test "failed dash attempts do not count for the DASH TRAINING quest".
- **Cursor-trail churn**: `drawCursor` pushed a fresh `{x,y}` and shifted the array every painted frame (2 allocations/frame at 60 fps) while the trail is capped at 8 points. It is a preallocated 8-slot ring now, with one shared advance/read helper so the renderer and the test hook cannot disagree about the index; canvas ops are unchanged (the same 8 glow blits) and the menu/sky-phase counters move by the same known drift. Guard: test 85 (fails on an off-by-one in the read index).
- **CodeRabbit review round (PR #12) — five real defects, four of them introduced by the render micro-churn in this same PR.** 1) Border walls were filled at absolute canvas coordinates, but their cached gradient is anchored at the wall's own origin, so a border away from `(0,0)` sampled outside the gradient range and drew a flat end colour; the fill is translated again (the stroke stays absolute). 2) The border branch armed a teal `shadowBlur` and returned without clearing it, so the next obstacle's body fill — borders come first — inherited the glow. 3) The trail and slash passes set `lineCap/lineJoin='round'` where a removed `save()/restore()` used to discard them; the player hull polygon has no cap of its own, so its closed path stroked with round joins and the later `save()` captured the leaked value. 4) The plasma-targeting preview left `lineWidth=4*zoom` live, which the underground-mole outline inherited (it sets no width of its own). 5) **A refused boss spawn announced a boss that did not exist**: `spawnBoss` returns `null` at `CAP_ENEMIES`, but the 1400 ms warning callback still showed the boss bar and `DANGER` text, and the Adventure scheduler had already set its `*Spawned` flag — so the encounter was skipped for the rest of the run. Now `startBossWave` pre-checks the slot (counting dead enemies, which `spawnAt` reclaims) and returns WITHOUT flashing `DANGER`, shaking the screen or starting boss music; the deferred callback re-tests the spawn and re-arms the flag on refusal, so the encounter survives a list that filled during the warning. Four new guards (tests 82–84) replay the recorded context-write order and are proven by mutants (each fails when its fix is reverted); the boss guard also carries a positive control.
- **Damage provenance of saves written before the table existed**: a v3 checkpoint carries `dmgTaken` with no `dmgByCause`, and restoring it zero-filled every cause, so the `KILLED BY · N%` row divided a partial table by the full total (100 historical damage + 10 bullet damage read `bullet · 9 %`). Untracked damage is now booked as `unknown` during restore, ADDED to whatever bucket the save already carried (assigning over it lost recorded damage: `{bullet:20, unknown:30}` against `dmgTaken=100` totals 70 and oscillates between 30 and 50 across round-trips). The invariant is `sum(causes) === dmgTaken`, which is what the percentage divides by. Guard: test 84, including idempotence.
- **Per-frame query allocations**: every `gridQuery` call without an explicit output array allocated a fresh array — with one call per bullet substep plus the per-skill/per-hazard scans, a busy combat frame allocated ~90–133 short-lived arrays (measured 56,000 arrays per 420-frame seeded probe on the pre-change call path; 0 on the pooled path). Queries now draw from a documented 16-buffer rotating pool; a counter proves zero fallback allocations in live combat, and a depth contract is pinned by test.
- **Wall-query vector loops**: `ptInWall`, `circleVsWalls`, the enemy-bullet wall-block scan, `playerInWall` and the push-out scan walked all 39 walls per point/circle per entity per frame (~15k wall-rect checks per busy frame). A wall cell index — rebuilt only in `buildWalls()` under the existing `arenaVersion` stamp — answers each query in O(cells touched). A differential test sweeps random points/circles against a copy of the original linear algorithm and requires bit-for-bit identical results (it caught two real ordering/dedup bugs during development, both fixed before push).
- **O(n) kill lookups**: 17 call sites paid an O(n) `enemies.indexOf` scan per kill (O(kills × enemies) on a crowded frame). `killEnemy` now accepts the enemy object with a constant-time `enemyListVersion` membership stamp that is provably equivalent to the old scan; the index form still works and the dead/duplicate guards are pinned by tests.
- **Hot-path object churn**: movement afterimages (one allocation per moving frame), enemy bullets (one per shot) and DPS-window records (one per damage hit, plus a closure per `calcDPS`) were allocated fresh every time. All three are pooled/recycled now, with the same `__pooled` double-release guard the bullet pool already had; `rollDmg` returns a shared record whose immediate-destructure contract is enforced by a static guard over every call site.
- **Render micro-churn**: the zoom-independent `setLineDash` patterns and the blackhole-centre fallback (`||{x,y}` in update and render) no longer allocate per frame.
- **CodeRabbit review round (PR #11)**: kill loops that consume a query result while issuing further queries now pass dedicated buffers (sequential chain queries can wrap the shared pool onto the buffer being iterated — the 16-slot bound applies to all further queries, nested or sequential); `circleVsWalls` re-runs the exact ordered scan whenever a wall pushes the circle, because the push can reach cells the pre-push index never saw; the material-pity wrapper resolves both `killEnemy` argument forms so object-form kills keep advancing the pity counter; the pool tests now assert the wrap boundary observably instead of trusting a counter that cannot see it.

- **Enemy-cap bypass (correctness)**: `CAP_ENEMIES` was enforced at two of the four `spawnAt` call sites. The splitter death branch dropped two children per splitter with no cap test and the death-sweep summoner clones ran a bare loop, so six splitter generations took the live list to **434 enemies against a cap of 160** (reproduced on the pre-change bundle) — multiplying every subsequent O(n) scan (separation, grid rebuild, render). The cap now lives in `spawnAt` itself, which returns `null`; the splitter loop null-guards that result instead of dereferencing it (a `TypeError` raised from inside `killEnemy` on a crowded frame). The boss and miniboss spawns were the two remaining derefs: the miniboss declines, and the boss reclaims corpse slots with one in-place O(n) pass before retrying.
- **Per-call array literals**: `glowAlphaMul()`/`maxParticleMul()` built a fresh 4-element array on every call (0.170 bytes/call measured under `--expose-gc`); the score difficulty multiplier did the same on every kill. All are module constants now, with byte-identical values pinned by test.
- **`gridQuery` append path**: the innermost loop used `result.push(e)`. Direct index writes plus one `length` trim produce the identical contents in the identical order: 4M-append micro-benchmark, median of 7 GC-isolated runs repeated twice, 393.9/391.0 ms → 297.2/298.2 ms (−24 %).
- **Wall render pass**: `drawWallRect` was the hottest op site — 23 path + 39 style + 17 draw + 12 save/restore ops per frame at 51 visible walls. The per-call `save()/restore()` pair is gone (its `translate(0,0)` was a no-op; the cached gradient draws the same pixels at absolute coordinates), the wall style literals are module constants, and the loop is centralised in `drawWalls()`. **(Negative result, kept)**: replacing the eight night-eye glow passes in `drawEnemyShape` with `rgba()` stops was measured as a NET LOSS — a numeric `globalAlpha` write is cheaper than building and re-parsing a colour string per enemy per frame — so it was reverted.
- **Glow pass visibility gate**: the per-enemy glow was previously gated on `vis(e.x,e.y,0)`; a later refactor dropped that call as "redundant" because `vis(...,90)` guards the loop. The two balls are different — `90` is a SUPERSET — and the change cost +3.6 blits and 14 extra glow-cache canvases per measured pass. The canvas-ops gate caught it; the narrower test is restored and documented.
- **Rain batching resolution**: alpha bands 24 → 8 on a full-viewport layer: 238 → 223 ops per combat frame (9 fewer `stroke()` rasterisations; the remaining path ops are irreducible per-drop geometry, so no 3× claim is made). Bands are fixed width, so a drop's alpha is quantised, never dithered; maximum deviation 1.3 % of full opacity.
- **Separation loop**: inline squared comparison before `sqrt`, cached `e.r`, indexed neighbour loop. `e.x/e.y` stay live per iteration because each push moves the enemy and every later neighbour must see the moved position — the sequential semantics are unchanged.
- **Per-frame passive-boost work**: `updatePassiveBoosts` returns immediately when the player owns none of the six passive upgrades, and `ricochetChance` is memoised on `ricochetLevel` instead of being recomputed and clamped every frame.
- **Spatial grid was stale at the end of every `update()`**: the rebuild at the top of the enemy pass predates both the dead-enemy compaction and the spawn batch, so an enemy spawned in that frame was invisible to `gridQuery` (no damage, no separation, no chain lightning, no magnet) until the next frame, and the grid kept holding spliced corpses. `update()` now ends with a rebuild, which makes the end-of-frame state match `enemies` exactly. Found by a randomised soak asserting `checkGridIntegrity()` every frame; guard: test 79.
- **Negative player hp on death**: `damagePlayer()` and `weatherDamage()` subtract without clamping, so a lethal overkill (120 into 5 hp, a tank slam, a meteor tick) left a negative hull on the corpse for the death stats and the next run's revive maths. The floor now lives at the very top of `die()` — before its re-entrancy guard, so it is idempotent, and in one place so a future damage source cannot reintroduce the gap. Guard: test 78 (fails on a mutant that drops the floor).
- **`ricochetChance` memo staleness (correctness of the `ee08172` memo)**: memoising the derived chance on `ricochetLevel` is only equivalent to the old unconditional recompute if every writer of `ricochetChance` invalidates the stamp. `normalizePlayerAfterLoad()` (the `restoreRunSnapshot` normaliser) and the `newGame` wrapper both write the chance directly, so both now set `player._ricochetLvl=-1`. Without it, a restored run whose `ricochetLevel` matched the inherited stamp kept the previous run's chance forever. Regression test 77 fails on either mutation.
- **Redundant `save()`/`restore()` pairs**: the bullet-trail `screen` composite scope, the slash pass and the player-aura pass each paid a stack push/pop for a single property. Their enclosing composite state is fixed by the code immediately above them, so each is restored explicitly. The arrow pass lost its pair entirely (points are rotated arithmetically). `drawEnemyShape` deliberately KEEPS its pair: replacing it measured only 521.26 → 519.50 ops/frame (−0.34 %) and would leave `fillStyle`/`lineWidth`/`shadow*` live for later consumers — rejected and documented in place.
- **Offscreen-arrow pass**: each arrow cost a `save()/restore()` pair plus `translate`+`rotate` (5.7 state + 2.9 transform ops/frame at the 5-arrow cap). The 4-point polygon is now rotated arithmetically around the arrow origin, which needs no context state; geometry is pinned against an independently written rotated-context computation by test.
- **`__npPoolSizes` reported every pool except orbs**, so orb reuse on the collect path was unobservable. That gap is why the canvas pass's 6.7 % orb-reuse figure stood unchallenged: that pass never collects the drops it grants (orbs are evicted only at the 280-orb cap), so there is nothing to reuse. An adversarial test through the real kill and collect paths shows the pool growing on collection and staying bounded across a second drop cycle.

### Tests
- **Production artifact parity:** all 161 jsdom checks pass against both readable `index.html` and minified `dist/index.html`; the harness regression now includes a nested semicolonless IIFE that reproduces the prior minifier-shim syntax corruption.
- **Four flaky guards root-caused and repaired** (each was a test defect, not a product defect; all four reproduced before the fix and none has failed in 20+ consecutive full-suite runs since):
  1. *Bullet-trail history* compared a recycled bullet against the position of the bullet it replaced — a pooled object legitimately has no previous-frame position. Skipped by identity (`everSeen && !prevLive`) and by the brand-new condition (`life >= maxLife - 0.01`, which is exactly when the update loop clears the trail).
  2. *Offscreen arrows* placed its target at a fixed offset, which `spawnAt` clamps into the arena and the following camera can drift back on screen; it now picks a candidate the view cache agrees is off screen, using the same 20 px test the arrow pass applies, and validates the spawn was not clamped.
  3. *`gridQuery` index writes* assumed the query returned only its own six enemies while a live run keeps spawning; it now reads the subsequence of its own entities and additionally pins that a reused buffer returns the identical order.
  4. The `damagePlayer` source-shape guard matched the old one-argument signature.
- Ten new regression guards (128 total): the `ricochetChance` memo invalidation above (verified against mutants that drop the load-path or the `newGame` invalidation — one fails on each), plus: `spawnAt` refuses to exceed `CAP_ENEMIES` and a real splitter dying at the cap stays capped; `glowAlphaMul`/`maxParticleMul` match the documented table at **all four** GFX levels and both platform branches; `gridQuery` index writes keep contents, order and length exact for both the pooled and dedicated-`out` forms; XP orbs return to the pool on collection and on cap eviction; rain is emitted as one path per opacity band with every drop in exactly one band; boss and miniboss spawns survive a `null` `spawnAt`. Five of the six were verified against injected mutants of their own fix (the gridQuery guard is a behavioural-equivalence pin, so it passes against the `push()` mutant by design — stated rather than hidden).
- Nine earlier regression guards (116 at that point): wall-index parity vs the linear scan, query-pool depth + observable wrap boundary + dedicated-out immunity, live-combat wrap crossing, `killEnemy` object semantics (stale object, index form, double-kill), ghost/enemy-bullet pool reuse + double-release, DPS-window record recycling, the `rollDmg` destructure contract, the wall-index rebuild coherence, and the material-pity counter for both kill forms. Each fails against the frozen pre-change bundle (`3f6426c`).
- **SDK reduced-motion persistence**: apply a boolean CrazyGames motion setting after profile data loads, refresh the effective CSS/UI state, and mark it explicit so later saves retain the SDK choice. When the SDK has no saved boolean, preserve the local explicit choice or OS-derived default. Added SDK-reload and follow-up-save regressions.
- **Reduced-motion CSS precedence**: drive animation/transition clamping from the effective `body.reduced-motion` class so a saved explicit OFF choice is not overridden by the OS media query.
- **Benchmark methodology and archives**: distinguish legacy `setupSeconds` elapsed time from setup duration; document the 180,000 ms combo-probe timer floor, correct historical “prepared” metadata, mark callback samples that include adaptive-quality checks, and disclose the shared health override/HUD sensitivity. New replay commands use distinct output names and Playwright's installed Chromium.
- **Grid hot-path audit**: archived 15-pair fixed/live A/A and A/B evidence is now documented without a speedup claim; same-source live shifts and inconclusive A/B signals remain explicit.
- **Sahara dune wave sampling**: reuse row-independent wave values and screen/world x samples across dune rows; regression coverage verifies every emitted path coordinate and the reduced sine-call count. The benchmark now validates and records Sahara's map-pinned sandstorm at setup and capture boundaries. Fixed-step A/B callback CPU fell, but a same-source fixed A/A also showed order noise and the native-rAF primary did not establish a cadence gain; task-level primary-metric preregistration was missing, so no overall speedup is claimed.
- **Saved-quest restore safety**: run snapshots are untrusted; quest IDs, targets, titles, rewards, counters, and list sizes are rebuilt from the quest catalog and bounded before use. Quest UI now inserts text through `textContent`, so a crafted save cannot inject markup or break quest rendering with unknown material IDs. The hostile-snapshot regression fails against the pre-change bundle (a crafted `<img>` becomes a DOM node).
- **Reduced-motion default**: when no motion preference is saved, initialize from `prefers-reduced-motion` and keep that default implicit during unrelated settings saves, so it follows later OS preference changes on reload. Only using the motion toggle persists an explicit ON/OFF choice. Regression coverage checks boot defaults, unrelated-save/reload behavior, and toggled ON/OFF choices that remain authoritative when the OS preference changes.
- **Embedded lifecycle cleanup**: remove the `unload` listener, which host Permissions Policies can block and report as a console violation; `pagehide` still performs SDK cleanup. Boot regression verifies the permitted lifecycle hook remains and the blocked event is not registered.
- **Fixed-step benchmark precision**: grow the timestamp guard with the virtual clock's magnitude and reject origins requiring over-17 ms steps. The 12,000-frame regression now preserves exactly one render per step through origin `1e15` and asserts that unsupported origins fail clearly.
- **Minimap regression reliability**: replace the probabilistic same-count rebuild threshold with distinct deterministic wall layouts outside the generator's center-exclusion circle. The test still checks same `runId`, equal wall count, changed geometry/cache key, and arena-version increments, and restores the original PRNG even on failure.
- **Live Chromium callback timing**: capture the game-loop end timestamp before the benchmark's adaptive-quality snapshot; scene setup metadata now distinguishes available probe controls from later quest preparation/arming. Archived reports remain unchanged and their timing limitation is called out in `BENCHMARK.md`.
- **CI E2E engine mapping**: each Playwright project maps to its actual browser engine, and each fresh runner installs only that engine (six engine installs instead of eighteen). The iPad project now uses the available `iPad (gen 11)` device preset; the old `iPad Air` key was undefined, silently turning the supposed tablet project into a default desktop Chromium run.
- **DOM-churn benchmark reproducibility**: the counter was called deterministic but `measureDomChurn()` left gameplay on the platform PRNG, so identical code could measure different game paths and fail the tight gate. The probe now uses a fixed recorded seed; `npm run test:perf` compares two identical passes and the gate rejects mismatched repeat samples.
- **HUD cooldown/resonance churn**: cache the fixed skill-key labels, skip unchanged desktop cooldown child text/transforms, and update Plasma Storm's tint only when kill resonance changes. Regression coverage now instruments nested HUD nodes; the expanded deterministic probe moved from 14.03 to 2.03 DOM/style/text operations per combat frame. The paired headless Chromium fixed-loop callback result is documented with its A/A noise and no-live-cadence caveat in `BENCHMARK.md`.
- **Vietnamese session summary**: `LANG.vi` was declared twice in `src/03-storage-i18n-graphics.js`. The second block silently replaced the first, so `SCORE`, `KILLS` and `GOLD_EARNED` fell back to English in the game-over/session summary. The two blocks are merged; the effective values of every other key are unchanged (verified by comparing the resolved tables before and after).
- **Vietnamese shop**: owned items showed English `MAXED` and the hint `tap/click to upgrade`; the cost label concatenated a raw `GOLD` instead of translating it. Added the two strings to `VI_TEXT` and routed the label through `TT()`.
- **CI (Pages)**: `pages.yml` preflights GitHub Pages and treats a disabled setting as a notice plus skipped deploy, not a workflow failure; real API errors still fail explicitly.
- **CI (E2E timeout)**: the per-test ceiling is the config's 60 s again. A 30 s CI override expired before the bounded diagnostic waits could report.
- **E2E diagnostics**: the desktop and touch panel-open/close waits and the return-to-play waits are bounded (10 s) and report the game state, panel/pause classes, input-readiness and ad-lock flags when they fail (`tests/e2e/neon-purge.spec.js`). Other `expect` assertions are unchanged.

### Tests
- Three static guards in `test/neon-purge.js`: no object literal in `src/` shadows a key (AST check); `en` and `vi` tables cover identical key sets; every literal `L()`/`TT()` key resolves in its own table. Each guard was mutation-tested: it fails on the buggy source.
- Lint now checks only the living docs and `[Unreleased]` for test counts (released CHANGELOG sections are historical).

### Fixed (PR #9 review follow-ups)
Six findings from the CodeRabbit review of this PR. Five were real; each is fixed and
each fix has a check that was mutation-tested (the check goes red when the fix is
removed). One was already fixed on this branch before the review landed.

- **The canvas `state` budget was never enforced** (`scripts/canvas-ops.js`).
  `flatten()` stored the numeric save/restore count under `combat.state`, then overwrote
  that same key with the game-state *string* `"playing"`; the gate skipped every `.state`
  key because the value was not a number, so the documented 1.5× state budget was dead.
  The phase string moved to `combat.gameState` (still printed, as proof that the combat
  pass measured a real fight) and the count is enforced again. Proved with an injected
  regression: 20 extra `save()/restore()` pairs per combat frame now report
  `FAIL combat.state = 71.522 exceeds 47.28 (baseline 31.522, 1.5x headroom)`; without the
  patch the same code passed the gate. Both baseline records (`canvas-baseline.json`,
  `canvas-43246bf.json`) were re-recorded from `43246bf` so the gate compares numbers with
  numbers instead of silently skipping the bucket.
- **A missing `--seed` silently meant seed 1** (`scripts/bench.js`,
  `scripts/lib/measure.js`, `scripts/lib/harness.js`). `args.seed` defaults to `NaN`,
  `NaN` passed the harness's `typeof === 'number'` test, and the PRNG stub's
  `(NaN >>> 0) || 1` installed seed 1 — so every unseeded run was fully deterministic while
  its report recorded `seed: null`, which misidentifies the measured workload. Non-finite
  seeds now mean "do not seed" at all three layers. Consequence for the archive:
  `benchmarks/ab-43246bf-unseeded.json` was recorded under the old behaviour and must be
  read as a seeded run (noted in `BENCHMARK.md`).
- **The minimap could keep the previous arena baked** (`src/06-economy-shop-pools.js`,
  `src/08-view-input.js`). The bake key was `size|pad|scale|runId|walls.length`, but
  `restoreRunSnapshot()` regenerates the arena through `newGame()` and only *then* writes
  the saved `runId` back (`src/14-hud-loop-lifecycle.js:795-799`) — and the wall count comes
  out of a fixed generator — so Continue in the same page could hit an identical key and
  paint the old level's walls under a new arena. `buildWalls()` now bumps an
  `arenaVersion` that is part of the key.
- **A mid-frame zoom reset left the shared transform cache stale**
  (`src/08-view-input.js`, `src/12-boss-death.js`). Enemy culling refreshes that cache
  inside `update()`, so anything changing the camera afterwards in the same frame — `die()`
  ending a boss cutscene and resetting `zoom 1.5 → 1`, or `newGame()` — was drawn and culled
  with the previous frame's coefficients until the next frame. Both writers now re-mark the
  cache dirty; `__npViewCacheInfo()` exposes the flag and the cached bounds so this is
  testable rather than assumed.
- **The cached menu background survived a DPR change** (`src/01-viewport-layout.js`,
  `src/15-menu-meta-patches.js`). `resize()` assigns `bgcv.width = VW * DPR`, and assigning
  a canvas size clears its bitmap; the `mobileLowPerf` toggle changes DPR while `VW`/`VH`
  stay identical, so the size-only repaint condition kept blitting a transparent background.
  A DPR change now invalidates the sky cache from `resize()` (the single writer), and the
  render path also compares the *effective* `DPR` — not `window.devicePixelRatio`, which
  does not move when the toggle clamps it — as defence in depth.
- **Pooled bullets carrying a stale previous position into the trail check**
  (`test/neon-purge.js`, check 68b) was already fixed on this branch before the review
  landed: the history is a plain `Map` pruned against the live bullet list every frame, so an
  entry cannot outlive the bullet it was recorded for. The bot had diffed `047ef04`.

Also in this pass: `scripts/canvas-ops.js` records the measured run's **pool allocation
counters** (`allocations` in each record — fresh vs reused objects per pool), which is the
evidence the pooling claim rests on, and its per-canvas table columns no longer run
together (`padStart` was one character narrower than the widest bucket name).

### Tests
- Five checks (71–75) pinning the review findings above: an absent/NaN/null seed leaves the
  platform PRNG alone while a real seed stays deterministic; every canvas-op bucket survives
  flattening as a number (no key collisions) so the gate can enforce it; a snapshot restore
  that keeps the `runId` but rebuilds the arena invalidates the minimap bake; a DPR change at
  identical CSS size invalidates the menu background cache; a mid-frame `die()` zoom reset
  invalidates the shared transform cache. Each of these five checks was confirmed to fail
  when its own fix is removed.

### Benchmarks
- `scripts/bench.js --ab` runs baseline and candidate **interleaved** (A,B,A,B…), each repetition in a fresh child process, and reports **median** for every metric and **best-of-run** (minimum) for boot, menu mean, combat mean/p95/p99, cycle mean and heap growth. Combat frames over 16 ms, RSS, heap in use and DOM churn are median-only. Results JSON records the config, environment and target SHA-256; provenance is emitted only after the target bytes match the named commit's `index.html`, with separate baseline/candidate SHAs for A/B reports.
- Added `scripts/browser-bench.js` for fixed-step callback CPU and live native-rAF callback timing in Chromium, with opt-in `--headed` and `--combo-quest-probe` modes, and `scripts/browser-bench-stats.js` for paired reports. The checked-in Chromium reports are headless sandbox measurements—not desktop FPS evidence—and do not justify a performance target; `BENCHMARK.md` documents the desktop reproduction procedure.
- `trackQuestEvent()` now rebuilds the quest widget only when displayed progress or completion changes. The deterministic active-combo probe confirms the 0/3 quest remains unchanged throughout capture. The original 15-pair headless A/Bs vs `53eb6e1` with the earlier harness reported a fixed callback-mean reduction of −0.055 ms and a live callback-p99 reduction of −0.4 ms, while live rAF p95/p99 did not change. These are archived historical measurements, not the current audit-candidate comparison; see `BENCHMARK.md` for the frozen `f53d55d` baseline and its A/A noise controls. Do not interpret either callback result as an FPS or physical-desktop speedup.
- `applyLang()` refreshes quest reward labels only when the selected locale changes, preserving the no-op combo-frame path; the regression suite covers English/Vietnamese changes. The browser probe now arms at the capture boundary with a timer covering the live timeout or requested fixed sample, then verifies combo count, timer, and the same 0/3 quest card at both boundaries.
- The 15-pair locale-refresh follow-up vs exact parent `a397bba` showed no detectable fixed callback change (combat mean +0.0073 ms, 95% CI −0.0093…+0.0493, p=1.0000) and no rAF p95/p99 shift (33.3/33.4 ms medians in both arms). The historical hardened-harness replay vs frozen `53eb6e1` found no detectable fixed-mode change (combat callback mean −0.0680 ms, 95% CI −0.0923…+0.0007, p=0.3018); live callback p95 was −0.2 ms (95% CI −0.3…−0.1, unadjusted p=0.0225), but p99 was inconclusive and native rAF p95/p99 stayed at 33.3/33.4 ms. The archived live callback timing also includes the quality-snapshot work after the game callback (shared by both arms); see `BENCHMARK.md`. These headless SwiftShader results are workload-specific, not physical-device speedup claims; raw A/A and A/B reports are archived under `*-combo-quest-207ba36-working.json`.
- `benchmarks/baseline.json` was re-frozen before runtime edits from verified pre-change commit `5fe4511c34f1d845b790c37e71d28b79c08b54b7` (index.html SHA-256 `913059a9d9e1cb16bdca1e2e65a35e257f017101b0c6640f71f4a4331d7b1889`; 15 runs; exact config and environment are recorded in `BENCHMARK.md`). The older `e3d238a` source is absent from this checkout, so its record was not used as this task's baseline.

### Performance (canvas draw calls, measured with `npm run test:canvas`)
Six render hot-path changes, each verified against the frozen `43246bf` bundle by
exact draw-call counters (combat -31.1 %, menu -33.4 % per frame; see
`BENCHMARK.md`). None of them changes what is painted — the tests below assert the
outputs stay equal.
- **Border-wall gradients are cached** (`src/13-render.js`). Every framed wall
  rebuilt a `createLinearGradient` + three colour stops on every frame it was on
  screen: 4.006 gradient constructions per combat frame. The cache key is the
  screen edge plus the wall length quantised to half-pixels, and the gradient is
  painted in a translated space, so one `CanvasGradient` serves every frame at any
  position. Measured 4.006 → 0.006 constructions/frame (-99.9 %); the probe is
  `__npWallGradCacheSize()` and the cache is bounded (`WALL_GRAD_LIMIT = 24`) so a
  long run cannot grow it without limit.
- **The low-health vignette gradient is cached** (`src/13-render.js`): the stop
  alphas are quantised to 1/64, so the full-viewport radial gradient is rebuilt
  only when the pulse actually changes step, not every frame. Probe
  `__npLowHpGradInfo()`.
- **Weather particles are batched by bucket** (`src/02-math-grid-effects.js`):
  rain/snow/embers accumulate into one path per colour-and-alpha bucket instead of
  setting style + drawing per drop (~238 ops/frame under rain).
- **The minimap bakes its static layer** (`src/08-view-input.js`): walls, grid and
  boundary are painted into an offscreen canvas once per level and blitted, with
  moving entities drawn on top. Invalidation key is `size|pad|scale|runId|walls`;
  probe `__npMinimapBakeInfo()`.
- **`isOnScreen` delegates to `vis`** (`src/11-collision-update.js`): the function
  recomputed the same six-division culling test inline; it is now a call to the
  cached-transform version, which is arithmetically identical (test 67 compares
  both formulas over real movement frames and requires ≥500 probes).
- **Trail points are pooled** (`src/06-economy-shop-pools.js`): bullet trail
  records are recycled through a free list instead of allocating a new object every
  few frames; the pool is observable via `__npTrailPoolSize()` and end-of-run
  release returns records to it.
- **Menu starfield is bucketed by colour/alpha** (`src/15-menu-meta-patches.js`):
  160 stars used to cost one `fillStyle` + one `globalAlpha` + one `fillRect` each.
  They now accumulate into 30 pre-allocated buckets and fill as one path per
  non-empty bucket: menu `style` -80.8 %, menu `draw` -61.3 %. The cost, stated
  with the win: menu `path` ops rise (each star is one `rect()` call) — see
  `BENCHMARK.md` for the trade and why it is the cheaper class.
- **Hoisted invariants in `render()`** (`src/13-render.js`): pickup colour/icon
  literals and the decor palette became module constants, and the loop-invariant
  `hw/hh/right/bottom` in `drawGrid` are computed once. Also fixes a latent
  wrong fallback: a rare material's icon fell back to a common-material colour.

### Fixed (pool integrity, this pass)
- **A released object could enter a pool twice.** `freeBullet()` / `freeParticle()`
  pushed unconditionally, so a double release left the SAME object in the pool twice,
  and the next two `getBullet()` calls handed one bullet object to two live projectiles
  (shared position, damage, pierce count and trail array). Pool members now carry a
  `__pooled` marker; a repeated release is a no-op. `freeBullet(undefined)` — reachable
  from the malformed-bullet branch in the bullet loop, whose own guard is `if(!b||…)` —
  no longer throws inside the release.
- **`freeOrb()` was the only unbounded pool in the game** (uncapped push on every orb
  pickup). Capped at 512, same marker.
- **Whole-list drops leaked pooled objects.** `startUFOEvacuation()` and the Adventure
  checkpoint restore discarded their bullet lists without releasing them, so those
  bullets and their trail records went to the GC instead of back to the pools. Measured
  on an identical seeded workload (160 frames of fire, evacuation, 200 more frames,
  100 live bullets in both arms): fresh bullet allocations after the evacuation
  **71 → 32 (−55 %)**, pool reuse rate **29.0 % → 68.0 %**. Steady-state allocation
  counts BEFORE the evacuation were identical (68/139/269 fresh for
  bullets/particles/trails) — in ordinary play this changes nothing, which is stated so
  the number above is not read as a general win. `startRun()` deliberately empties the
  pools, so it was left alone; the restore path keeps particles alive, so only bullets
  are released there.
- New dev-only counters: `__npPoolSizes()`, `__npPoolAliasing()`,
  `__npPoolLiveOverlap()`, `__npPoolStats()`. The aliasing/overlap probes are the
  invariant that makes these bugs visible: no object may appear twice in a pool, and no
  object may be both live and pooled.

### Fixed (measurement reporting)
- **`scripts/bench.js` labelled negative metrics with the wrong sign.** `pct()` divided
  by the baseline, so heap growth `-2.95 MB → -3.91 MB` (less net allocation = better)
  printed as **"+32.7 % (worse)"**. It divides by `|baseline|` now and takes the verdict
  from the absolute delta, printing the delta for rows that can be negative. Every
  published table was re-checked; the earlier A/B records are unaffected in their raw
  numbers, only in the label the tool attached to them.
- A/B records now store **per-repetition values** (`perRun`), so a paired sign test can
  be run from the JSON long after the fact instead of trusting a median of medians.
- Canvas-op records store the **object-allocation counters** of the measured pass
  (`allocations`), captured with the probe enabled before the first frame — the first
  version read them only at the end and reported zeros.

### Fixed (pool integrity)
- **A double release could poison the object pools.** `freeBullet()` and
  `freeParticle()` pushed unconditionally, so releasing the same object twice left it
  in the pool twice — and the next two `getBullet()` calls handed ONE bullet object to
  two live projectiles, which then shared position, damage, pierce count and trail
  array. Each bullet carries a `__pooled` marker now; a repeated release is a no-op.
  `freeBullet(undefined)` (reachable from the malformed-bullet branch, whose own guard
  is `if(!b||…)`) no longer throws inside the release.
- **Whole-list resets dropped pooled objects on the floor.** `startUFOEvacuation()`
  (`bullets.length=0`) and the checkpoint restore (`bullets=[]`) discarded every live
  bullet without releasing it, so neither the bullets nor their trail records came
  back to the pools mid-run — the pools were refilled by allocation, which is what
  pooling exists to avoid. Both sites now go through `releaseBullets()` /
  `releaseParticles()`. `startRun()` deliberately empties the pools
  (`bulletPool.length=0;…`), so it was left alone.

### Costs
- The shipped single file grows **635,304 → 655,678 bytes** raw and
  **181,947 → 189,629 gzipped** (+3.2 % / +4.2 %) for the caches, buckets and probes
  above. **No boot improvement is claimed**: the 15-rep paired run puts it at
  +2.5 % on arm medians and −3.4 ms on the paired median with a CI of
  [−10.9, +30.9] ms, i.e. unresolvable on this machine — which is the expected reading
  for a file 3.2 % larger whose work happens after boot.

### Benchmarks / analysis tooling
- `scripts/ab-stats.js` (`npm run bench:stats`) turns an A/B record into a **paired**
  analysis: median paired difference, deterministic bootstrap 95 % CI, and an exact
  two-sided sign test. The published tables in `BENCHMARK.md` are its output, which is why
  the earlier unpaired arm-median deltas (−6.9 % / −12.6 % combat) were withdrawn: 15
  interleaved pairs support the menu claim (p = 0.001) but not the combat magnitude.
- `benchmarks/ab-43246bf-final.json` and `benchmarks/ab-0ad2406-pool.json` replace the
  5-rep records (both now carry per-rep values); the gate file
  `benchmarks/canvas-baseline.json` is re-recorded from `43246bf` with the seed stated in
  its config block.

### Tests
- Seven new regression checks (66–70): draw-call budgets for weather/minimap/menu,
  minimap bake invalidation, `isOnScreen`↔`vis` formula parity, bullet trail-point
  pooling, low-health vignette gradient caching. All five **fail on the pre-change
  bundle** (`node test/neon-purge.js /tmp/base43.html` → 81/86 with exactly these
  five red), so none of them were written to fit the new code.
- `npm run test:canvas` is now a gate (`node scripts/canvas-ops.js`), wired into
  `npm run ci` and `.github/workflows/ci.yml`, comparing against
  `benchmarks/canvas-baseline.json` recorded from `43246bf` with per-bucket slack.

### Benchmarks
- `scripts/bench.js --seed N` pins the PRNG for both arms, so the two sides of an
  A/B share one spawn stream (census verified identical: 4 enemies / 1 bullet /
  36 walls in both arms). Recorded in the result JSON's `config`.
- `scripts/canvas-ops.js --commit <sha> --seed N --update` records the exact commit
  a draw-call baseline came from; the gate refuses to attribute HEAD's numbers to
  another tree.
- GitHub Pages: with Pages disabled by owner decision, `pages.yml` used to fail its
  preflight on every green `main` — a permanently red check is one nobody reads. It
  is now a two-job workflow: `gate` validates CI and asks the API whether Pages is
  enabled, `deploy` runs only when it is, and the disabled case reports a skipped
  notice with a step summary. A non-404 API failure still fails the run.
  `scripts/lint.js` pins that shape (a re-introduced `::error` for the disabled
  case now fails lint).

### Performance
- World→screen projection (`w2sx`/`w2sy`) and the on-screen test (`vis`) no longer
  re-derive `cam`, `zoom`, `frameShake`, `VW` and `VH` on every call. Those values
  only change once per frame, so they are now computed once in `__npViewRefresh()`
  and cached; the per-call path is two multiplies and two adds. Together these two
  functions accounted for ~19% of sampled frame time because they run once per
  enemy, ghost, bullet, particle and HUD marker. Profiling after the change shows
  neither in the top frame-time consumers.
- The cache is invalidated once per frame in `loop()`, and again mid-frame if screen
  shake is regenerated in `render()`, so the transform is never stale. A new unit
  test reconstructs the original formula and asserts bit-identical output over 120
  live frames while the camera moves, and fails (delta ≈ 2816) if the cache is frozen.
  A second case drives a boss-death cutscene, which is the only runtime path that
  changes `zoom` (it lerps to 1.5); the transform stays bit-exact there too
  (measured delta 0 across the whole animation). Freezing `zoom` at 1 in the cache
  makes it fail with delta ≈ 1742, so the assertion genuinely covers the zoom term
  and not just camera panning.

  Evidence, stated honestly. The profiler result is large and reproducible: across
  three independent 2000-frame samples the combined self-time of `w2sx`, `w2sy` and
  `vis` fell from **16.5 / 17.5 / 19.9%** of frame time to **4.3 / 4.7 / 4.9%**
  (≈73% less work in those functions, and `w2sx`/`w2sy` no longer appear in the
  top consumers at all).

  The end-to-end wall-clock effect is smaller and, on a shared 2-core runner, not
  statistically significant. Using interleaved A/B against the frozen `7eb938c`
  baseline in fresh processes (`--no-dom-churn`, `--repeat 1`), 40 paired runs gave
  a median paired difference of **-0.016 ms/frame** with the candidate faster in
  **24/40 pairs (60%)** - but the 95% interval on that median is
  **[-0.050, +0.014] ms**, which straddles zero. An earlier 15-pair run measured
  -0.006 ms and a 9-pair pilot -0.025 ms; the effect is direction-consistent but
  its magnitude is within this machine's noise.

  What can be claimed without qualification: the per-call work is objectively gone
  (profiler), the output is bit-identical (test), and the candidate's per-run spread
  is consistently tighter (e.g. 0.317-0.454 ms vs 0.339-0.530 ms at 15 pairs). What
  cannot: a specific percentage end-to-end speedup. jsdom also stubs canvas drawing,
  so draw-call costs are invisible here - draw-bound functions were deliberately left
  alone rather than "optimised" blind.

### Tests
- New: cached world→screen transform is bit-identical to the reference formula
  (with an explicit guard that the camera actually moved, so the check cannot pass
  vacuously).
- New: cached viewport bounds match `vis()` across positions inside, on and
  beyond the edge at the live zoom, and the published bounds are centred on the
  camera with the right span. Also pins that `vis()` keeps its stricter
  `zoom > 0` guard while the transform keeps accepting any finite zoom — the
  unified cache had silently loosened the former, which would have made every
  entity count as on-screen when zoom was 0.
- New: hostile run snapshots (26 malformed inputs - wrong types, NaN/Infinity or
  negative hp, null entity arrays, unknown map/mode, future schema versions) are
  either rejected or restored coherently, and an accepted restore must satisfy the
  player invariants the game relies on (1 <= hp <= maxHp, maxHp >= 1, finite
  position). Sensitivity-checked: weakening the clamp in `restoreRunSnapshot`
  makes it fail with `maxHp=0` / `hp=-5`.
- New: starting a fresh run drops a pending boss-resume request, and the boss
  warning countdown is tracked so leaving the run cancels it. Both are
  sensitivity-checked (removing either fix fails the matching test).
- New (test 69): a bullet released twice must enter the pool once, and the
  whole-list reset must return bullets and trail records to the pools. It **fails on
  the immediately-preceding bundle** (`87/88`), proving the guard is what makes it
  pass, and it asserts `poolAliasing()` is 0 for all three pools.
- Check 68b (trail history) had to forget previous bullet positions when a bullet
  dies: with objects genuinely recycled inside one run, a stale entry from a dead
  bullet's earlier life produced 5 false trail mismatches. Harness artifact, documented
  at the assertion — the same object really was reused, which is what pooling is for.
- Check 69 was mutation-tested: against a build that has the probes but NOT the
  `__pooled` guard it fails with "three releases of one bullet must add exactly one pool
  entry, got 3", while all 86 other checks pass on that build.
- New: a boss defeat is recorded against the encounter that actually died, driven
  from a genuine Adventure run; reverting the tagging makes it fail with
  `tagged encounter 2 ... (got 1)` - the exact bug the fix addresses.
- One hundred four unit checks total at that historical point: 81 before the canvas draw-call budget and pool guards, 88 with
  the pool integrity suite, 93 with the five review follow-ups listed above, and 95
  after the saved-quest restore and reduced-motion regression checks. Quest restore
  normalization and the live browser-statistics analyzer add two checks; paired
  browser-timing precision and quest-UI dirty-update coverage add two more; the
  language-change quest-label regression adds one; the benchmark HP-guard regression
  adds one; SDK motion reload/save plus effective CSS precedence add two; and the
  Sahara dune path/hoisting regression adds one.

### Fixes
- The Adventure boss-spawn countdown (`startBossWave`'s 1.4s timer) is now
  registered with `clearBossTimeouts()`. It was untracked, and its guard only
  compares `runId` - which a restore preserves - so leaving during the boss
  warning and then choosing Continue could let the original timer and the resumed
  spawn both fire, producing two bosses.
- `newGame()` clears `__npResumeBoss`. Continuing an unfinished boss, pausing
  before the next gameplay update, and starting a fresh run left the request
  queued, so the new run's first update spawned a boss it had not earned.
  `restoreRunSnapshot()` re-arms it afterwards, so Continue still works.
- A boss defeat is recorded against the encounter the boss was created for
  (`advEncounter` on the entity) instead of being inferred from the
  `*Spawned` flags. The second Adventure boss can begin while the first is still
  alive, so killing the first after that point used to mark the second as
  defeated - and a later save/continue then re-armed the boss the player had
  already killed while skipping the unfinished one. Saves from older builds still
  fall back to the previous inference, so their behaviour is unchanged.

### Fixes
- `isValidSavedRunSnapshot` now also rejects a snapshot whose `player.maxHp` is
  missing, non-finite or non-positive. It previously range-checked only `hp`, so a
  corrupt record with `maxHp <= 0` still offered a "Continue" button and relied
  entirely on the restore clamp to survive; every damage and heal path clamps
  against `maxHp`, so healing one of those would have been a no-op and the HUD
  would have shown a nonsense maximum. Legitimate saves are unaffected (verified
  across runs of 0, 1, 30, 120 and 400 frames - all still accepted).

## [v1.0.0] — 2026-12-08

### Highlights
- First stable release: single-file HTML5 arena shooter, no build step, no dependencies for local play.
- Primary host: GitHub Pages (automated production build + deploy on merge to `main`).
- Ads disabled for v1.0.0; CrazyGames SDK integration retained but inert unless available.

### Fixes (reconciles PR #2 and PR #3)
- Removed the stale Cloudflare challenge beacon (`/cdn-cgi` iframe + captured token) from `index.html`.
- Removed never-bundled `.mp3` music fallback URLs; error recovery now skips to the next track instead of burning guaranteed 404s.
- Tamper guard now clamps (instead of silently rejecting/destroying) oversized gold and score writes; `addGold` only counts actually-granted gold into `stats.goldEarned`.
- `backToMenu` always force-saves an in-progress run (previously the 15s save throttle could drop a short run).
- Ad reward gold routes through the tamper-guarded `addGold` setter.
- HUD SHOP/CRAFT/STATS buttons bound once (`pointerup` only) — one tap opens a panel exactly once; re-tap while open is a no-op.
- Pause-panel SHOP remembers it was opened from pause, so BACK returns to the pause panel.
- Save schema v3: `gameMode`, `selectedAdventureMap`, and adventure progression flags (boss spawns, UFO, twisters) are persisted and restored; quest progress is preserved exactly across reload; incompatible/corrupt saves are rejected safely; storage quota failures do not crash.
- FPS measurement uses unclamped real elapsed time (honest under frame stalls).
- Boot/TDZ and lifecycle hardening already in `main` is retained and covered by tests.

### Fixes (audit round — PR #5)
- Death screen kept the red low-HP vignette: `updateHUD()` only runs while `state === 'playing'`, so nothing cleared it and the cached class state went stale. `die()` now clears both vignettes.
- `hideDeathOverlay()` bypassed the vignette class cache; all writes now go through `__npSetVignette()` / `__npSetSlowVignette()`.
- `@playwright/test` was never installed, so every E2E job failed instantly with `MODULE_NOT_FOUND`. Added and pinned to 1.65.2.
- `pages.yml` could publish an unverified commit: a `workflow_dispatch` skipped every CI check (the step only printed a message) and the local gate list omitted lint. Manual dispatch now requires a green CI run (including E2E) for the exact commit, and the deployed ref is `workflow_run.head_sha`.
- Both workflows used a non-existent `npm audit --audit=moderate` flag; they now call `npm run audit` (`--audit-level=moderate`).

### Performance (audit round — PR #5)
- Per-frame DOM work: **90.5 → 4.03 ops/frame (−95.5%)** — HUD writes are change-detected, HUD nodes are cached at boot, and panel/vignette/combo visibility is tracked instead of re-read.
- Combat frame mean **1.056 → 0.491 ms (−53.5%)**, p99 **5.418 → 2.750 ms (−49.2%)**, cycle mean **27.748 → 17.609 ms (−36.5%)**, heap growth **16.14 → 5.26 MB (−67.4%)** (3 isolated runs, median, vs `3f240fc`).
- Death screen no longer repaints the animated menu sky (~40 canvas ops + 28px `shadowBlur` per frame); dead-frame cost **0.90 → 0.46 ms**.

### Tests
- `tests/smoke.mjs`: dependency-free structural checks (9 checks).
- `test/neon-purge.js`: jsdom + Node suite running the real `index.html` (77 checks).
- `tests/e2e/neon-purge.spec.js`: Playwright E2E against the production build (Chromium, Firefox, WebKit; desktop, mobile, tablet viewports).

### Repo
- `index.zip` no longer tracked; comprehensive `.gitignore` (build artifacts never committed).
- `package.json` v1.0.0 with committed `package-lock.json` for reproducible `npm ci`.
- CI: `npm ci`, lint, smoke, unit tests, DOM-churn budget, benchmark gate, build, version consistency, `npm audit`, Playwright E2E (6 projects).
- Workflow guard: `scripts/lint.js` now parses both workflows as YAML and asserts the Pages deploy cannot publish a commit whose CI is red.
- Release packages are attached to GitHub Releases, never committed.

### Remaining
- Physical-device testing is NOT RUN for v1.0.0 (documented in docs/TESTING.md).
