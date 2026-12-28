import { memo } from 'react';
export const DirectionRing = memo(function DirectionRing({ direction, celebrating = false }: { direction: 1 | -1; celebrating?: boolean }) {
  return <svg className={`a-ring ${direction === 1 ? 'cw':'ccw'} ${celebrating ? 'is-celebrating':''}`} viewBox="0 0 800 440" role="img" aria-label={direction === 1 ? 'Clockwise turn direction' : 'Counter-clockwise turn direction'}>
    <ellipse className="ring-base" cx="400" cy="220" rx="348" ry="175"/>
    <g className={direction === -1 ? 'ring-reverse' : ''}>
      <path className="ring-track" d="M 150 98 A 348 175 0 0 1 746 220"/>
      <path className="ring-track ring-secondary" d="M 650 342 A 348 175 0 0 1 54 220"/>
      <path className="ring-head" d="m724 199 22 31 20-31z"/>
      <path className="ring-head ring-secondary" d="m32 241 22-31 20 31z"/>
    </g>
  </svg>;
});
