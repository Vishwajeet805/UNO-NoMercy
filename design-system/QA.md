# QA report — Neo Pop Arena
## Executed checks
- Baseline `npm run typecheck`: PASS.
- Final `npm run typecheck`: PASS.
- Rules engine `node --import tsx tests/engine.test.ts`: 29/29 PASS (800 simulated matches).
- UI server-render smoke `node --import tsx tests/ui-render.test.tsx`: PASS across 2, 3, 4, 5, 6 players; checks opponent slots, real engine-projected hand, lobby and round result markup.
- Token contrast `python tests/contrast_tokens.py`: 10/10 PASS, including primary CTA 12.14:1, secondary CTA 4.92:1, green cards 4.88:1, red cards 4.94:1, error text 7.12:1, focus 9.15:1.
- Production build `npm run build`: PASS, all eight route entries compiled and generated.
- Production HTTP route smoke: home 200, room 200, not-found 404; confirmed new hero text in returned HTML.
- `git diff --check`: PASS.
- Playwright QA script Python syntax: PASS. Actual browser execution pending.

## Blocked checks — do not label as passed
- 360 / 390 / 768 / 1024 / 1440 / 1920 real browser viewport coverage, screenshots, interaction, clipping/overflow, layout shifts, keyboard focus, browser console and full WCAG audit require a Chromium runtime. Python Playwright is installed, but the browser executable is missing. Installing that runtime is awaiting approval; no overall browser PASS is claimed.
- Real API, PostgreSQL service and multi-browser gameplay integration require a disposable test DATABASE_URL and migrated schema. No test database configured; no production data accessed.
- `npm ci`: pre-existing lockfile mismatch (missing PostHog transitive dependencies). Install using existing manifest without rewriting lockfile succeeded; no app dependency versions deliberately changed.
- `npm test`: tsx IPC listener sandbox restriction on baseline; direct Node tsx-loader invocation of exactly the same engine test file passed.
- Before/after visual capture is not yet available; no mock screenshot is substituted.

## Reproduce
```sh
npm install
npm run typecheck
node --import tsx tests/engine.test.ts
node --import tsx tests/ui-render.test.tsx
python tests/contrast_tokens.py
npm run build
npm run start -- --port 3100
# In another terminal, after approved Playwright Chromium installation:
BASE=http://localhost:3100 SHOTS=/tmp/uno-ui python tests/e2e/responsive_ui.py
# With an isolated, migrated PostgreSQL test database only:
node --import tsx tests/service.test.ts
BASE=http://localhost:3100 SHOTS=/tmp/uno-real python tests/e2e/multi_browser.py
```

Browser responsive test fixtures are explicitly intercepted in test scope only. The real app remains API-backed. Full release readiness requires the pending browser and database tests.
