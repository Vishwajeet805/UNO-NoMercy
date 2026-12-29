# Prism Rift — turn cues and round finale

Keep the approved arena scenery, card art, seat positions, fan layout and game
contracts. Use existing gold, violet-black, red knockout and portrait tokens.

- A new confirmed active seat gets a short 320 ms portrait and turn-icon pulse.
  No pulse for duplicate, initial, reset, truncated-history or hidden snapshots.
- Results remain a native keyboard-contained dialog. Round/match outcome,
  winner, points, remaining cards, knockout status and optional match score
  come from the final public view. No fabricated ranking or score count-up.
- A fresh confirmed win enters with a 480 ms trophy reveal, lightly staggered
  standings, and a finite 12-spark accent for the winner only. Reconnecting to
  an already completed round shows static results. Shared scoped GSAP cleanup,
  reduced-motion preference, no new library or perpetual JS loop.
- Host retains rematch / next round / back-to-lobby, with disabled and pending
  feedback. Guests see host waiting state; both retain leave confirmation.
- At narrow or short viewports the dialog scrolls in its own bounded area;
  each row uses one flexible text column and explicit score/status.
- Offline test fixtures are from actual engine transitions, not production
  fake data; standalone preview is a replay tool, not a multiplayer room.

## Review workflow
After `npm run build`, run
`python tests/arena/export-interactive.py /tmp/prism-finale.html finale`.
The resulting self-contained HTML can be opened directly in a browser; choose
one of eight engine scenarios and replay the confirmed change, or inspect the
state before/after it. Switch viewports without a room or extra accounts. Host
and gameplay button clicks record test requests only, never call the server.
The same exporter also supports the previous `actions` preview mode.
