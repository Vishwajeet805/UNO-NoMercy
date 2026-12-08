'use client';

import type { CSSProperties } from 'react';

type DirectionRingProps = {
  direction: 1 | -1;
  className?: string;
  style?: CSSProperties;
};

/**
 * Lightweight SVG turn-direction indicator.
 * It is purely presentational: game direction still comes from the server state.
 */
export function DirectionRing({ direction, className = '', style }: DirectionRingProps) {
  const from = direction === 1 ? '0 400 220' : '360 400 220';
  const to = direction === 1 ? '360 400 220' : '0 400 220';

  return (
    <svg
      aria-label={direction === 1 ? 'Clockwise turn direction' : 'Counter-clockwise turn direction'}
      role="img"
      viewBox="0 0 800 440"
      preserveAspectRatio="xMidYMid meet"
      className={className}
      style={style}
    >
      <defs>
        <linearGradient id="uno-direction-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#8cecff" stopOpacity=".3" />
          <stop offset="48%" stopColor="#48d9f4" stopOpacity=".95" />
          <stop offset="100%" stopColor="#b6f6ff" stopOpacity=".45" />
        </linearGradient>
      </defs>
      <g opacity=".72">
        <ellipse
          cx="400"
          cy="220"
          rx="315"
          ry="142"
          fill="none"
          stroke="url(#uno-direction-gradient)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray="520 52 170 52"
          opacity=".82"
        />
        <path d="M 690 148 L 735 157 L 705 191 Z" fill="#9cefff" />
        <path d="M 110 292 L 65 283 L 95 249 Z" fill="#9cefff" />
        <ellipse
          cx="400"
          cy="220"
          rx="315"
          ry="142"
          fill="none"
          stroke="#4bdcf5"
          strokeWidth="2"
          opacity=".5"
        />
      </g>
      <animateTransform
        attributeName="transform"
        attributeType="XML"
        type="rotate"
        from={from}
        to={to}
        dur="18s"
        repeatCount="indefinite"
      />
    </svg>
  );
}
