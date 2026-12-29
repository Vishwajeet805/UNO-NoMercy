/** Presentation only: a sorted hand remains one logical sequence of cards.
 * Every group of 18 occupies a fan one level above the preceding group. */
export const HAND_FAN_CAPACITY = 18;

export function planHand(count: number) {
  const layers = Math.max(1, Math.ceil(count / HAND_FAN_CAPACITY));
  const largestGaps = Math.max(0, Math.min(count, HAND_FAN_CAPACITY) - 1);
  const slots = Array.from({ length: count }, (_, index) => {
    const layer = Math.floor(index / HAND_FAN_CAPACITY);
    const indexInLayer = index % HAND_FAN_CAPACITY;
    const size = Math.min(HAND_FAN_CAPACITY, count - layer * HAND_FAN_CAPACITY);
    const centered = indexInLayer - (size - 1) / 2;
    // Keep the original short-hand curve, then spread the same angle across
    // longer rows so 18 cards never become an unreadable steep stack.
    const angle = centered * Math.min(4.4, 34 / Math.max(1, size - 1));
    return { layer, indexInLayer, gaps: size - 1, angle, sink: Math.abs(angle) * .65,
      z: (layers - layer) * HAND_FAN_CAPACITY + indexInLayer };
  });
  return { layers, largestGaps, slots };
}


/** Navigation follows the visible, sorted fan, never the network array order.
 * Missing or stale anchors restart at the appropriate boundary. */
export function nextPlayableCard(ids: readonly number[], anchor: number|null, step: 1|-1|'first'|'last'): number|null {
  if (!ids.length) return null;
  if (step === 'first') return ids[0];
  if (step === 'last') return ids[ids.length-1];
  const index=anchor===null?-1:ids.indexOf(anchor);
  if(index<0)return step===1?ids[0]:ids[ids.length-1];
  return ids[(index+step+ids.length)%ids.length];
}
