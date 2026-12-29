# Playable card navigator

On your confirmed turn, a compact Find playable action appears for overflowing
or layered hands. The count is the actual legal IDs provided by the server.
Each press focuses the next legal card in existing fan order, raising it above
the overlapping cards and revealing it in the hand viewport. Repeat to wrap.
When a playable card has focus, Left/Right cycle, Home/End jump to boundaries;
Enter/Space still use the original card action. Navigation never plays a card.

No filtering, rearrangement, new animation loop, API or rule changes. Disabled
while a move is pending, hidden when no legal card or when not in normal play.
The locator resets on turn change and handles missing IDs from hand updates.
Existing GSAP action and layered-fan motion stay intact. Reduced motion uses
static focus and instant scroll. Touch and keyboard use the same legal sequence.

Offline preview: after npm run build, run
`python tests/arena/export-interactive.py /tmp/navigator.html navigator`.
Select a scenario, set viewport, and use Find playable; replay changes hand size
using seeded engine fixture views. A captured play request is test-only.
