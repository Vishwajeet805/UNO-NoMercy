import { Icon } from './Icon';
export function Logo({ size = 'lg' }: { size?: 'sm' | 'lg' }) {
  return <div className={`brand brand-${size}`} aria-label="UNO No Mercy — independent fan game">
    <span className="brand-mark" aria-hidden="true"><Icon name="bolt" size={size === 'lg' ? 30 : 20}/></span>
    <span className="brand-wordmark"><span className="brand-name">NO MERCY<span>.</span></span><span className="brand-caption">UNO FAN ARENA</span></span>
  </div>;
}
