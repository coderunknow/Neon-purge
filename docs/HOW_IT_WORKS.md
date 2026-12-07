# How NEON PURGE Works

A contributor-friendly technical walkthrough of the codebase. The game is a
single-file HTML5 canvas app with **no build step and no dependencies** — open
`index.html` and you are looking at the whole game.

## File layout

| Path | What it is |
|---|---|
| `index.html` | The entire game: CSS, DOM, and ~7k lines of JS in one file |
| `Assets/*.m4a` | Three bundled BGM tracks (also used as the SFX-free offline fallback) |
| `tests/smoke.mjs` | Dependency-free structural checks (`node tests/smoke.mjs`) |
| `.github/workflows/ci.yml` | Runs the smoke checks on every push/PR |

## Navigating `index.html`

The file is organized top-down, and the sections carry landmark comments you
can search for:

1. **`<style>` block** — all CSS, including responsive/mobile layout and the
   `platform-crazygames` / `platform-itch` / `platform-local` variants.
2. **DOM** — menu/splash, HUD, panels (pause, shop, craft, stats, settings),
   canvases: `bg` (menu background), `game` (world + entities), `rainCanvas`
   (weather overlay), `minimap`, `statPreview`.
3. **Platform bootstrap** — `initPlatform()` classifies the host
   (CrazyGames / itch.io / local) and sets up the ad-flow guards.
4. **Game script (one large IIFE)** — search for section banners such as
   `SPATIAL HASH GRID`, `RAIN SYSTEM`, `AUDIO`, `COMPACT RUN SAVE`,
   `GAMEPLAY SAFETY / INPUT GUARD HELPERS`.

## Runtime architecture

- **Boot**: helpers are hoisted onto `window` early (`exposeHoistedGameFunctions`)
  because inline `onclick` handlers and the boot script need them before the
  main IIFE finishes evaluating.
- **Main loop** (`loop(now)`): computes `dt` in 60 Hz frame units (ms = `dt*16.67`),
  clamped to a 50 ms stall guard. Game logic runs every frame; only rendering is
  throttled by the FPS cap. When `document.hidden`, the loop backs off to 500 ms.
- **State machine**: `menu` → `playing` ⇄ `paused` / `levelup` → `dead`, plus
  panel overlays. `SceneManager` performs iris transitions and holds gameplay
  (`__npTransitionGameplayHold`) until the transition commits.
- **Core frame**: input → `update(dt)` (player, enemies, projectiles, turrets,
  boss skills, waves, quests) → collisions/damage → HUD → `render()`.

## Platform & ads layer

`window.__PLATFORM__` is `crazygames`, `itch`, or `local`. On CrazyGames the SDK
v3 script is used for ads and cloud data; ad flow is guarded by flags
(`__cgIsAdPlaying`, `__cgAdPending`, `__cgInputLocked`, `__cgResuming`) that gate
gameplay updates and input so nothing runs underneath an ad. All ad/reward code
degrades to no-ops on other platforms.

## Persistence

- **Profile** (`saveProfile`): gold, highscore, shop upgrades, achievements,
  badges — stored under `np_*` keys.
- **Run save** (`COMPACT RUN SAVE` section): a compact, validated snapshot of an
  in-progress run (`np_runSave_v5`) saved on pause/visibility change, restored on
  boot so a refresh mid-run does not lose the run. Snapshots are reconstructed
  through explicit serializers (`serializePlayerForSave`, etc.) rather than
  dumping runtime objects.
- **Storage adapter** (`__cgGetUserData` / `__cgSetUserData`): mirrors
  localStorage through the CrazyGames Data Module when available, with JSON
  corruption guards (`loadJSON` falls back on parse errors).

## Gameplay safety layer

Gold, score, highscore and player HP are stored behind `Object.defineProperty`
accessors with XOR shadow auditing and per-write/per-second rate limits
(`GAMEPLAY SAFETY / INPUT GUARD HELPERS` section). Writes are clamped, not
rejected, so legitimate large rewards are never silently destroyed — keep this
in mind when adding reward code, and prefer `addGold()` for gold income.

## Performance systems

- **Spatial hash grid** (`CELL=192`): O(1) collision candidate lookup; the grid
  is rebuilt each frame and queried with `gridQuery` / `gridForEach`.
- **Adaptive quality**: FPS sampling lowers particle caps and enables
  `lowQuality` mode when the frame rate stays under 30.
- **Caps**: `CAP_ENEMIES` / `CAP_GHOSTS` / `CAP_ORBS`, plus per-frame SFX limits.

## Audio

WebAudio synthesized SFX (`blip` / `noise`) through a compressor limiter; BGM is
an `<audio>` playlist over the bundled `Assets/*.m4a` tracks with
manual / repeat-one / playlist modes and autoplay-policy-friendly startup
(`tryStartMusic` after a user gesture).

## Localization

`LANG` dictionary with `en` / `vi`, looked up via `L(key)`; `TT()` translates
long-form gameplay strings. New UI text needs entries in both languages.

## Testing

`node tests/smoke.mjs` validates: inline script syntax, `Assets/` references,
DOM id wiring for every `getElementById` lookup, inline `window.*` handlers, and
banned leftovers. It is intentionally structural — gameplay still needs the
manual smoke check from the README (start a run, fight, pause/shop/craft, die,
restart, both desktop and mobile layouts).

## Systems contributors can improve first

- Enemy behavior tuning and weapon/skill balance
- UI readability and accessibility
- Mobile control responsiveness
- Performance under heavy enemy counts
- Test coverage beyond the structural smoke checks
