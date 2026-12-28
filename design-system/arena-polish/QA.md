# QA — Material polish

**Base:** original main commit d1d96e7b32ff616baf4ca7a683c482f4c433c7a1. The abandoned Neo Pop branch is not incorporated.

## Change log / self-improvement loop
1. Replaced flat game-table/card material treatments with deterministic light overlays and close contact grounding; kept all geometry and card artwork.
2. Removed blur/filter work from the localized discard halo and per-playable-card filter; shortened secondary motion, preserved direction in reduced motion.
3. Added isolated strategy/tactics/controller bots and varied choices without shipping bot logic to production.
4. Added seeded engine-projected fixtures for the 2-player duel, 6-player table and 6-player penalty with ≥13 hand cards. Added fixed camera browser capture + baseline geometry comparison.

## Actual results
| Check | Result |
|---|---|
| TypeScript | PASS |
| Production build | PASS |
| Engine regression suite | 29/29 (800 existing simulated games) |
| Offline bot playtest | 250/250 games (50 per player count from 2–6); 18,880 validated moves; card conservation checked after every main move; 489 UNO calls, 103 missed UNO opportunities, 21 catches, 457 roulette actions; mean virtual reaction 705 ms |
| Server-render fixtures | 3/3 PASS: duel, full table, penalty +8 / 13 cards |
| Material generation | 10 source maps and 2 runtime overlays, 28,392 raw PNG bytes, wrapped losslessly in SVG; budget 65,536 |
| Production HTTP | /, /room/TABLE6 and the original PNG texture URLs returned 200; served felt asset bytes matched local. Lossless SVG wrapper transport was verified byte-for-byte against the original PNGs; both final SVG URLs returned 200 and served bytes matched local. |
| Screenshot / frame profiling | BLOCKED: installed Python Playwright lacks Chromium binary. User approved browser runtime installation, but Playwright CDN returned HTTP 403. No screenshots or rendered performance result claimed. |
| Live PostgreSQL/multi-browser integration | Not run; no disposable DB configured. No live server logic changed. |

## Reproduce
```bash
python scripts/generate-arena-materials.py
npm run typecheck
node --import tsx tests/engine.test.ts
node --import tsx tests/arena/bot-playtest.ts
node --import tsx tests/arena/visual-fixture.tsx
npm run build
```

With a working Playwright browser and local original + polished app servers at ports 3100 and 3101:
```bash
BEFORE=http://localhost:3100 AFTER=http://localhost:3101 python tests/arena/capture.py
```
This uses a test-only API interceptor with deterministic data projected from the real engine. Captures 3 states at 360, 390, 768, 1024, 1440, 1920 px and phone landscape, checks seat/hand counts, texture load, no page-width overflow, and same header/table/pile/seat/action/hand geometry within 2px. Inspect the resulting PNGs for contrast, material realism, framing, occlusion, readable symbols and no distracting glow; manually record and correct one issue at a time. No claim of a completed visual inspection until those screenshots exist.
