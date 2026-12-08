import { memo } from 'react';

/** Presentational only: direction comes from server state. */
export const DirectionRing = memo(function DirectionRing({ direction }: { direction: 1 | -1 }) {
  return (
    <svg className={`a-ring ${direction === 1 ? 'cw' : 'ccw'}`} viewBox="0 0 800 440" preserveAspectRatio="none" role="img" aria-label={direction === 1 ? 'Clockwise turn direction' : 'Counter-clockwise turn direction'}>
      <ellipse className="base" cx="400" cy="220" rx="370" ry="190" />
      <ellipse className="flow" cx="400" cy="220" rx="370" ry="190" pathLength="100" />
      <g transform={direction === 1 ? undefined : 'translate(800 0) scale(-1 1)'}>
        <path d="M388 12 L436 30 L388 48 Z" />
        <path d="M412 392 L364 410 L412 428 Z" />
      </g>
    </svg>
  );
});
