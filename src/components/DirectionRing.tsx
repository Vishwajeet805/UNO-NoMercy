import { memo } from 'react';

/** Presentational only: direction comes from authoritative server state. */
export const DirectionRing = memo(function DirectionRing({ direction, celebrating = false, staticOnly = false }: { direction: 1 | -1; celebrating?: boolean; staticOnly?: boolean }) {
  const motionPathId = direction === 1 ? 'direction-ring-cw' : 'direction-ring-ccw';

  return (
    <svg
      className={`a-ring ${direction === 1 ? 'cw' : 'ccw'} ${celebrating ? 'is-celebrating' : ''} ${staticOnly ? 'static-only' : ''}`}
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

      {/* Keep the direction legible when motion is disabled. Same ellipse and glyph. */}
      <g className="static-direction-arrow" fill="#ffe45c" stroke="#24103c" strokeWidth="2" aria-hidden="true">
        <path d="M 0 0 L -22 -12 L -22 12 Z" transform={`translate(770 220) rotate(${direction === 1 ? 90 : -90})`} />
        <path d="M 0 0 L -22 -12 L -22 12 Z" transform={`translate(30 220) rotate(${direction === 1 ? -90 : 90})`} />
      </g>

      {/* Arrowheads travel on the same oval, half a cycle apart. rotate=auto
          keeps each arrow tangent to the curve as it moves. */}
      {!staticOnly && <><g className="moving-arrow">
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
      </g></>}
    </svg>
  );
});
