# Prism Rift motion — GSAP
Prism Rift artwork, layout, card art, color and seat placement stay unchanged.
GSAP core 3.15.1 is the only new direct dependency. One scoped timeline per
transient world effect; no new always-running JS animation loop. Scope with
gsap.context and matchMedia; revert when the component unmounts, tab hides,
or reduced-motion preference changes. Keep decorative direction flow in CSS,
leave focus, hover and input management to DOM/CSS.
- Confirmed play/draw: one arced card overlay, ~530ms; draw always face-down;
  never invent opponent cards or predict the server.
- Penalty: ~340ms environment impact, ~620ms active-color energy pulse.
- New hand: short stagger of at most 12 cards, never redraw on identical
  snapshots; hand swaps/rotations do not masquerade as deals.
- Round start: <1.15s, pointer-events none. Public gameId identifies even
  same-number rematches; old timers and event cursors cannot leak across them.
- Reduced-motion: static status, no travel/impact; hidden tabs ignore stale
  animation backlog. No visual rules or backend game logic changed.

QA: 4 event-cursor tests; 11 engine-derived SSR scenarios; production build
and TypeScript passed. Offline Playwright (real React, built CSS and real
engine-derived views; all requests intercepted, no database) passed 25 cases
across 360/390/768/1024/1364/1440/1920px widths and 844x390 landscape; tested
card/seat counts, artwork decode, overflow, scrolling, menu keyboard dismiss,
modal visibility, GSAP flight, repeat snapshots, same-number rematch, and
reduced motion. See tests/arena/motion-browser.py. Live networked multiplayer
and hardware frame-rate profiling are not covered by these fixture tests.
