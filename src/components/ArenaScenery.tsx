import { DirectionRing } from './DirectionRing';

/**
 * A camera-facing perspective stage. All geometry is decorative; game state,
 * taps, focus and labels remain in the normal DOM above the projected surface.
 */
export function ArenaScenery({direction, celebrating}: {direction:1|-1;celebrating:boolean}) {
  return <div className="arena-scenery" aria-hidden="true">
    <div className="arena-floor"/>
    <div className="arena-floor-shadow"/>
    <div className="arena-pedestal"><span/><span/></div>
    <div className="table-camera">
      <div className="table-plane">
        <div className="table-depth table-depth-bottom" data-layer="base"/>
        <div className="table-depth table-depth-middle" data-layer="apron"/>
        <div className="table-depth table-depth-top" data-layer="rail-base"/>
        <div className="table-face" data-layer="rail">
          <div className="table-inlay"/>
          <div className="felt arena-table" data-layer="felt">
            <div className="table-stitch"/>
            <DirectionRing direction={direction} celebrating={celebrating} staticOnly/>
          </div>
        </div>
      </div>
    </div>
  </div>;
}

export type ArenaIconName='copy'|'log'|'volume'|'muted'|'expand'|'collapse'|'menu'|'rotate'|'warning'|'bolt'|'cards'|'close'|'check'|'trophy';
export function ArenaIcon({name,size=20}: {name:ArenaIconName;size?:number}) {
  const paths:Record<ArenaIconName,React.ReactNode>={
    copy:<><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></>,
    log:<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h4"/></>,
    volume:<path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>,
    muted:<path d="M4 9h4l5-4v14l-5-4H4zM17 9l4 6m0-6-4 6"/>,
    expand:<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5h-5v5"/>,
    collapse:<path d="M4 9h5V4m11 5h-5V4M4 15h5v5m11-5h-5v5"/>,
    menu:<path d="M4 6h16M4 12h16M4 18h16"/>,
    rotate:<path d="M20 8a8 8 0 0 0-14-2L3 9m0-6v6h6m-5 7a8 8 0 0 0 14 2l3-3m0 6v-6h-6"/>,
    warning:<><path d="m12 3 10 18H2z"/><path d="M12 9v5m0 3h.01"/></>,
    bolt:<path d="m13 2-9 12h7l-1 8 10-12h-8z"/>,
    cards:<><rect x="8" y="4" width="12" height="16" rx="2"/><path d="M5 7 4 8v10a3 3 0 0 0 3 3"/></>,
    close:<path d="m6 6 12 12M18 6 6 18"/>,
    check:<path d="m5 12 4 4L19 6"/>,
    trophy:<path d="M8 3h8v7a4 4 0 0 1-8 0zm8 2h4v3a4 4 0 0 1-4 4M8 5H4v3a4 4 0 0 0 4 4m4 2v5m-4 2h8"/>
  };
  return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}
