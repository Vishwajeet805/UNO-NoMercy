import { gsap } from 'gsap';

/** Scope all transient timelines to their owning DOM subtree. Preference changes,
 * hidden tabs and unmounts revert them, leaving the authored CSS baseline intact.
 */
export function prismMotion(scope: HTMLElement, build: () => void) {
  const media = gsap.matchMedia(scope);
  media.add('(prefers-reduced-motion: no-preference)', () => {
    if (document.hidden) return;
    const context = gsap.context(build, scope);
    const hide = () => { if (document.hidden) context.revert(); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      context.revert();
    };
  });
  return () => media.revert();
}
