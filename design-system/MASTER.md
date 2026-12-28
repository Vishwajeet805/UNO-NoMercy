# Neo Pop Arena — application design system

**Status:** implemented in the redesign branch working tree. Runtime source of truth: `src/app/globals.css`. The upstream-generated research under `neo-pop-arena-research/` is retained as evidence, not a competing runtime theme.

## Research and choice
UI/UX Pro Max upstream SKILL.md was read in full, and real search.py queries were executed using its product, style, color, typography, chart, icon, UX, landing, stack and design-system datasets. Outputs are in `research/`; its generated master and CSS/JSON tokens are in `neo-pop-arena-research/`.

| Direction | Character | Trade-off |
|---|---|---|
| Neo Pop Arena (selected) | Comic halftones, warm yellow action, navy arena, original geometric cards and illustrations | Energetic but requires restrained contrast and stable gameplay zones |
| Tournament Control | Utility-first, graphite surfaces, score-centric typography, compact data grid | Highly legible but less social/expressive |
| Analog Card Club | Warm paper tones, retro print, tactile tabletop atmosphere | Inviting, less suited to dark multiplayer sessions |

The selected reference uses bold comic accents and high-energy card colors. The research recommends bold gaming/brutalism, vibrant block-based layout, contrast, keyboard support, larger touch targets, and restrained motion. Its automatic purple palette was intentionally overridden by the approved yellow/navy motif. No external font requests or additional packages.

## Brand and tokens
Original italic NO MERCY wordmark with a bolt. Not official game artwork. Brand tone: assertive, friendly and succinct. Card faces use off-white geometric bands, color initials and labels, with distinct navy NM backs and deterministic illustrated avatars.

| Role | Value | Purpose |
|---|---|---|
| Background | #0B1018 | Dark application canvas |
| Surface | #151D2B | Panels, hand, dialogs |
| Raised | #202B3C | Hover, selectable targets |
| Border | #3E4B60 | Panel structure |
| Text | #F7F7F0 | Primary reading |
| Muted text | #B5C1D1 | Secondary information |
| Primary | #F9C846 | Main actions / active turn |
| Secondary / blue | #216FD2 | Join and blue cards |
| Red | #D62942 | Red cards and danger family |
| Green | #148156 | Green cards |
| Success | #44CB8D | Ready action |
| Error | #FF8290 | Error text |
| Focus | #7EDBFF | Visible keyboard ring |
| Destructive | #AD2036 | Leave/close button |

Theme: single dark theme (existing game is dark; a light switch would be new scope). System default sans for body, Impact/Arial Black/Arial Narrow/system for display, monospace for room codes. Headings 27–98px depending on context; body 14–19px; helper 12–13px; micro-labels 10–11px. Card labels scale with card size, supported by accessible names.
Spacing 4, 8, 12, 16, 24, 32, 48, 64px. Radius 8px controls, 14px panels. Elevation: firm 3–5px ink shadows; no glassmorphism. Main content max 1280px; arena max 1920px; 24px desktop gutters/14px mobile. Grid: four step columns, 2-column rules and lobby, collapse to 1 column at 767px; game uses a 1–5 seat orbit at desktop and top grid on mobile. 1024 laptop, 768 tablet, 390/360 compact controls, with height-aware layout.

## Components
- Primary, secondary, ghost, success, destructive buttons; disabled and busy states. Minimum 44px tap target for major controls.
- Inputs and native selects, associated labels, inline errors and status; visible focus and logical tab order.
- Native dialog top layer, focus trapping and focus restoration, Escape when dismissible. Forced decision dialogs intentionally cannot be dismissed.
- Panel, room code/share row, player seat, host/ready status, statistics table, room error and reconnect states.
- Card faces/backs, draw stack, discard, active color, directional ring, turn banner, current opponent label, hand scroll, history/log, picker, round result.
- SVG icon set at 16/20/24px, icon-only controls have accessible name. No decorative emoji added.
- Motion 150–350ms; short non-blocking game start acknowledgement; respects reduced motion, no perpetual decorative animation. Native spinner only during loading.
- Status indicated by text and shape in addition to color. Large visible focus ring, 44px touch targets, keyboard-operable controls and zoom enabled. Contrast reference is WCAG AA 4.5:1 for regular text, 3:1 large text and required UI boundaries; static token check is not a full rendered WCAG audit.

## Page application
- Home: private room create/join above fold at desktop; four-step onboarding and rule descriptions below, responsive form and lookup errors. No account login exists.
- Invite: room lookup, nickname, expired/closed/in-progress status and retry on connection failure.
- Lobby: share code/link, six seats, host/guest readiness, game settings, real room stats and history. Host authorization remains server-side.
- Game: actual server-derived hand, opponents, draw/discard, direction, penalty and turn state; hidden opponent hands; color/target/roulette choices, UNO/catch, menu, fullscreen, audio, host recovery, event log and round/match result.
- Error: branded not-found and error boundary, connection retry, room expiration/removal.
- No artificial dashboard, charts, accounts or new game modes.
