# Layered fan — Prism Rift
- Front fan: 1–18 sorted cards. At 19, overflow cards form a raised rear
  fan, not a separate straight strip. At the maximum lobby setting (34
  playable cards) this is 18 front and 16 rear. The API's optional 40-card
  mercy setting can reach 39 cards, so a third short fan is supported.
- Spacing is responsive: the row spans the available hand viewport, with a
  minimum visible card pitch of 42 CSS px (44 px on phones). Native
  horizontal scrolling and arrows remain when the hand cannot physically fit.
  Small rear fans align within the visible leading window on narrow screens.
- Card faces, color grouping, focus behavior, stable card IDs, server
  validation and player privacy remain unchanged. Rear cards expose their
  corner labels and remain playable via pointer, touch and keyboard. Focus
  and playable hover temporarily raise the card.
- Incoming/removed/reordered cards reflow via scoped GSAP transforms on the
  surviving slot wrappers (240ms); existing GSAP deal animations keep
  working on the actual card child. No new library or ongoing animation loop.
  Reduced-motion preferences suppress the reflow animation.
- Mobile, tablet and short landscape can scroll if width is insufficient;
  wide desktops target all 18 cards in one fan without horizontal scrolling.
- The hand reserves real vertical space for additional rows so the arena
  status, card draw and turn controls never need to be covered by the rear fan.
