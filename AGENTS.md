# Agent notes

The Infinite Library: a 3D first-person exploration game (React 19, Three.js,
Tone.js, Vite). See [README.md](README.md) for gameplay and deploy docs.

## Commands

```bash
npm install
npm run dev           # Vite dev server
npm test              # unit tests (Vitest)
npm run test:coverage # unit tests + coverage thresholds (CI runs this)
npm run test:e2e      # Playwright (needs: npx playwright install chromium)
npm run verify        # deterministic-world sanity checks
npm run build         # production build in dist/
```

There is no linter or type checker configured; do not add one unasked.

## Layout

- Feature folders under `src/features/`: `game` (engine, room meshes,
  creatures), `world` (hex grid, room data, quest), `books` (seeded text),
  `audio` (Tone.js ambience), `ui` (React overlays).
- Import across features through each feature's `index.js`, not deep paths.
- Shared helpers live in `src/lib/`.

## Testing conventions

- Unit tests are colocated `*.test.js` / `*.test.jsx` files run by Vitest
  in the default Node environment. React component tests use
  `@testing-library/react` and opt into jsdom per file with a
  `// @vitest-environment jsdom` first line — do not switch the global
  test environment.
- Modules that touch the DOM or WebAudio at import time are tested with
  local stubs, not new dependencies:
  - `src/features/game/room-builder.test.js` installs a minimal
    `document.createElement('canvas')` stub, then imports the module
    dynamically.
  - `src/features/audio/ambience.test.js` mocks `tone` with `vi.mock` and
    fake timers.
- `src/features/game/engine.js` needs a real WebGL canvas: its pure logic
  is extracted into `movement.js` and `streaming.js` (unit-tested), and the
  remaining shell — with `src/App.jsx` and `src/main.jsx` — is covered by
  the Playwright e2e suite and excluded from coverage in `vite.config.js`.
- `npm run test:coverage` enforces the thresholds in `vite.config.js`;
  CI fails below them. Raise thresholds when coverage rises; never lower
  them to make a change pass.
- Local e2e runs are serial (`workers: 1` outside CI): SwiftShader renders
  WebGL on the CPU, and parallel pages starve each other into timeouts.

## Invariants

- The world is deterministic: every room, book, and quest path is a pure
  function of coordinates and seed. `npm run verify` checks door symmetry
  and quest completability — run it after touching `src/features/world/`
  or `src/features/books/`.
- Audio uses sine/triangle tones only (no noise generators), created lazily
  after the first user gesture.
- Player settings (volume, mute, brightness) persist via
  `src/lib/settings-store.js`; storage reads are validated and every
  access tolerates a missing or throwing `localStorage`.
- Per-room GPU resources (cloned materials, pattern textures, creature
  geometry) must be disposed when a room streams out; shared module-level
  geometries and materials must not be.
- Room builds and disposals are staggered through per-frame queues in
  `engine.js` (`buildQueue` / `disposeQueue`) to avoid frame hitches; only
  the gallery the player stands in ever builds synchronously, and the
  Crimson arrival pre-builds its room mid-lock. Do not add whole-room work
  back onto a single frame.
