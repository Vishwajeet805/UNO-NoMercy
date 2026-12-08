export type Side = 'left' | 'top' | 'right';
export type Seat = { x: number; y: number; side: Side };

/** Opponent seats in turn order, clockwise from the local player (bottom): left → top → right. */
export function seatLayout(n: number): Seat[] {
  return Array.from({ length: n }, (_, i) => {
    const deg = n === 1 ? 270 : n === 2 ? 200 + i * 140 : 180 + (i * 180) / (n - 1);
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    return {
      x: Math.round(50 + 41 * cos),
      y: Math.round(48 + 34 * Math.sin(rad)),
      side: cos < -0.7 ? 'left' : cos > 0.7 ? 'right' : 'top',
    };
  });
}

/** Rotation and drop for card i of n; total spread is capped for large hands. */
export function fan(i: number, n: number, spread = 28) {
  const t = n < 2 ? 0 : i / (n - 1) - 0.5;
  const arc = Math.min(spread, n * 6);
  return { rotate: +(t * arc).toFixed(2), drop: +(t * t * arc).toFixed(2) };
}
