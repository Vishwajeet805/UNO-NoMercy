# Art bible and QA — Prism Rift
## Direction
Three candidate directions considered: restrained physical casino tabletop (rejected: visually flat and separates players from action), neon arcade dashboard (rejected: too many panels), and Prism Rift (selected: original stylized three-dimensional crystal world with readable game controls placed in it). The latter uses a low virtual camera and perspective card stacks, contact shadows, environmental reflections and a dynamic directional energy circuit. Generated independent original artwork; no reference-game artwork, logos, character assets or UI copied.

## Materials and asset budget
| Asset | Dimensions | Bytes |
|---|---:|---:|
| prism-rift.webp | 1599×900 | 70904 |
| prism-rift-mobile.webp | 850×1510 | 74298 |
| prism-portraits.webp | 600×400 | 56770 |
Total 201972 bytes; only the matching background orientation is requested along with the portrait sprite. No extra packages or external runtime services. Existing card face artwork is retained. The art has baked material/lighting cues; CSS adds perspective, grounding, subtle card texture, edge depth, and dynamic active-color light. No actual PBR texture-channel shader, volumetric renderer, freely movable camera, mesh asset pipeline, ragdoll or locomotion simulation is introduced. Those are not required for a seated card game. Bots and game engine remain authoritative and unchanged; no fake visible opponent hands. Event-confirmed card flight and penalty effects are presentation-only.

## Research and QA
UI/UX Pro Max design-system generator executed with product name Prism Rift Arena, persisted master and page rules. Also ran style, interaction/motion, accessibility and Tailwind layout research; raw results are in research/. The gameplay override supersedes generic dashboard and marketing recommendations.
- TypeScript typecheck and Next.js production build: passed.
- Engine suite: 29 passed including 800 simulations; seeded bot run: 250 matches, 18,880 moves.
- Eleven server-rendered engine-derived visual fixtures: passed; covers 2–6 players, waiting, stacked penalty, large hand, color roulette, spectating and result. Seat counts, private opponent card backs, controls and arena structure asserted.
- Browser capture harness: checks 360, 390, 768, 1024, 1364×674, 1440, 1920, and short landscape 844×390; inspections include layout/overflow, hit targets, controls, and console. NOT executed successfully: Playwright Chromium binary unavailable in this environment; earlier approved browser installation failed with HTTP 403. Browser screenshots, pixel-level comparison, actual frame-rate/GPU profiling and live networked multiplayer remain unverified.
- Static review: tests/arena/export-preview.py exports actual SSR game markup and built CSS with embedded art for eleven scenarios and two viewport presets. Not a playable game or a browser screenshot. Run `npm run build` first, then `python tests/arena/export-preview.py /tmp/prism-arena-preview.html`.
