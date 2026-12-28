# 3D table reconstruction
The previous material-only iteration still looked like a flat oval. This redesign replaces the arena geometry and HUD, but not the landing, lobby or game rules.

## Direction comparison
1. **Tactile tournament table (selected):** layered 3D perspective projection with grounded objects, directional light, purple felt and brass rail. Cards are easy to read while maintaining spatial depth.
2. Neon arcade: bold emission, glowing HUD, broad saturated gradients. Rejected due to earlier feedback about the Neo Pop makeover and visual clutter.
3. Full WebGL photoreal room: modelled table/chairs and physically based shader, shadows and postprocessing. Deferred because it would require a larger renderer/asset pipeline, browser/GPU profiling and new dependency approval; many visual needs can be achieved with CSS projected planes.

UI/UX Pro Max was located at its upstream skill path and its actual scripts and datasets were read and run. See `research/` for raw outputs (product design-system run, style, accessibility, motion, stack). The generated recommendation selects 3D & Hyperrealism, but suggests green felt, external fonts and a showcase landing pattern. Those are not appropriate for this established game: the authoritative page override preserves purple, local system fonts and the original game-only flow.

## Ten-point realism adaptation
- Existing deterministic maps and material bake carried forward; use baked texture as appearance data, not claim runtime PBR.
- Actual CSS perspective and independently separated z geometry distinguish table layers, card stack layers and floor/base. Contact occlusion baked into material and shadows.
- Directional cool/warm ambient environment and subtle floor perspective/reflection-like highlights; no true volumetric fog, screen space reflections or filmic render.
- Cards settle quickly, no locomotion/feet. No expensive physics, debris, cloth or ragdolls for a card-only game.
- No third-party meshes needed, no paid or unlicensed assets; modeled CSS geometry is original. If real 3D assets are later requested, evaluate licence, geometry budget and renderer separately.
- Single art direction in this directory; inherited asset names match previous branch.
- Existing offline test bots retain separate strategy, tactics, legal move execution, imperfect choices and seeded virtual reaction windows. No live NPC feature added.
- Fixed-camera harness runs the real room UI with engine-derived test fixtures; checks 7 viewports and 8 scenarios with before/after captures when a browser is available. Test fixture interception is confined to QA, not application or production APIs.

## Verification on the implementation environment
- Engine: 29 tests passed, including 800 simulated games.
- Offline bots: 250 seeded matches, 18,880 moves, no invariant failures.
- Server-rendered UI fixtures: 8 pass (2–6 seats, stacked penalty/13 cards, roulette and result). Verifies layer count, direction, control labels, accessible playable-card states and hand counts.
- TypeScript and Next production build: pass. No package files, app route handlers, auth/database or engine changed.
- Browser: Playwright Python available; approved browser runtime download previously rejected with HTTP 403, local Chromium shim points at a missing executable, remote browser cannot reach this local server. Therefore screenshot capture, visual clipping, browser contrast, interaction/focus verification and performance measurements **not completed**. The harness is provided for reproducible verification; it does not claim a pass.
- No changes have been deployed. Only the new branch is intended for remote publication by the user's request.

Run `npm run typecheck`, `npm run build`, `node --import tsx tests/engine.test.ts`, `node --import tsx tests/arena/bot-playtest.ts`, and `node --import tsx tests/arena/visual-fixture.tsx`. With production server running locally, `AFTER=http://localhost:3101 python tests/arena/capture.py`; optional BEFORE for previous build and CHROMIUM_PATH for a compatible installed browser.

Source-token contrast spot checks (WCAG relative-luminance calculation, not a browser audit): text/panel 15.54:1, muted/tray 7.63:1, active/seat 9.95:1, penalty/white 7.04:1. Card-center colors against white: yellow 6.03:1, green 6.84:1, red 6.83:1, blue 8.44:1. Yellow corner print 9.52:1.
