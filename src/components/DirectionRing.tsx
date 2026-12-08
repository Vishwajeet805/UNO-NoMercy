import { memo } from 'react';

/** Presentational only: direction comes from authoritative server state. */
export const DirectionRing = memo(function DirectionRing({ direction, celebrating = false }: { direction: 1 | -1; celebrating?: boolean }) {
  const motionPathId = direction === 1 ? 'direction-ring-cw' : 'direction-ring-ccw';

  return (
    <svg
      className={`a-ring ${direction === 1 ? 'cw' : 'ccw'} ${celebrating ? 'is-celebrating' : ''}`}
      viewBox="0 0 800 440"
      preserveAspectRatio="none"
      role="img"
      aria-label={direction === 1 ? 'Clockwise turn direction' : 'Counter-clockwise turn direction'}
    >
      <defs>
        {/* Two half-arcs make a complete ellipse and give motion a clear direction. */}
        <path
          id="direction-ring-cw"
          d="M 400 30 A 370 190 0 0 1 400 410 A 370 190 0 0 1 400 30"
        />
        <path
          id="direction-ring-ccw"
          d="M 400 30 A 370 190 0 0 0 400 410 A 370 190 0 0 0 400 30"
        />
      </defs>

      <ellipse className="base" cx="400" cy="220" rx="370" ry="190" />
      <ellipse className="flow" cx="400" cy="220" rx="370" ry="190" pathLength="100" />

      {/* Arrowheads travel on the same oval, half a cycle apart. rotate=auto
          keeps each arrow tangent to the curve as it moves. */}
      <g className="moving-arrow">
        <path d="M 0 0 L -22 -12 L -22 12 Z">
          <animateMotion dur="14s" repeatCount="indefinite" rotate="auto">
            <mpath href={`#${motionPathId}`} />
          </animateMotion>
        </path>
      </g>
      <g className="moving-arrow">
        <path d="M 0 0 L -22 -12 L -22 12 Z">
          <animateMotion begin="-7s" dur="14s" repeatCount="indefinite" rotate="auto">
            <mpath href={`#${motionPathId}`} />
          </animateMotion>
        </path>
      </g>
    </svg>
  );
});
