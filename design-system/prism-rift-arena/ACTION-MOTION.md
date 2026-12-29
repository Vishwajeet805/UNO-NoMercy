# Prism Rift — action choreography
The current arena, card art and adaptive 18-card layered hand remain unchanged.
All new effects acknowledge server-confirmed actions, never predict moves.

- 7 / swap: two reciprocal face-down bundles take separate curved paths
  between the actual participants' visible hand anchors (500–570ms).
- 0 / rotation: one bundle per active player, along the server-recorded
  direction; eliminated seats are excluded. At most six bundles, three
  symbolic backs each.
- Stack: a short +increment pulse and ring near the discard; the actual
  penalty badge remains authoritative and briefly scales. Standard card
  flight continues for the played card. Do not count up a fake penalty.
- Penalty draw: up to five staggered face-down representatives from stock
  to the receiving hand, regardless of the exact penalty's size. The real
  hand and count update immediately. For a capped draw use actual drawn count.
- Public optional event motion metadata contains only participant IDs and
  counts; no private faces or card IDs. Older stored events are compatible.
  Only the most recent motion associated with the latest confirmed move
  animates; initial snapshots, duplicates and event gaps do not replay it.
- GSAP transforms/opacity only, shared scoped cleanup on preference change,
  hidden tab or unmount; resize cancels transient geometry. Pointer-events
  none, aria-hidden; no blocking turn actions or new dependencies.
