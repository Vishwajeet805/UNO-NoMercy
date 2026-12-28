import type { ReactNode } from 'react';

export type IconName = 'copy' | 'link' | 'share' | 'volume' | 'muted' | 'expand' | 'collapse' | 'menu' | 'log' | 'close' | 'check' | 'arrow' | 'back' | 'users' | 'settings' | 'trophy' | 'warning' | 'cards' | 'swap' | 'rotate' | 'skip' | 'bolt' | 'target' | 'wifi' | 'crown' | 'book' | 'plus';
const paths: Record<IconName, ReactNode> = {
  copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></>,
  link:<><path d="M10 13a4 4 0 0 0 6 .4l4-4a4 4 0 0 0-6-5.4l-2 2"/><path d="M14 11a4 4 0 0 0-6-.4l-4 4a4 4 0 0 0 6 5.4l2-2"/></>,
  share:<><path d="M12 15V3m-5 5 5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></>,
  volume:<><path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/></>,
  muted:<><path d="M4 9h4l5-4v14l-5-4H4zM17 9l4 6m0-6-4 6"/></>,
  expand:<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>,
  collapse:<path d="M4 9h5V4m11 5h-5V4M4 15h5v5m11-5h-5v5"/>,
  menu:<path d="M4 6h16M4 12h16M4 18h16"/>,
  log:<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h4"/></>,
  close:<path d="m6 6 12 12M18 6 6 18"/>, check:<path d="m5 12 4 4L19 6"/>,
  arrow:<path d="M4 12h15m-6-6 6 6-6 6"/>, back:<path d="M20 12H5m6-6-6 6 6 6"/>,
  users:<><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m2-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 2 4v2"/></>,
  settings:<><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="currentColor"/><circle cx="15" cy="17" r="3" fill="currentColor"/></>,
  trophy:<><path d="M8 3h8v7a4 4 0 0 1-8 0zm8 2h4v3a4 4 0 0 1-4 4M8 5H4v3a4 4 0 0 0 4 4m4 2v5m-4 2h8"/></>,
  warning:<><path d="m12 3 10 18H2z"/><path d="M12 9v5m0 3h.01"/></>,
  cards:<><rect x="7" y="4" width="12" height="16" rx="2"/><path d="M5 7 3 8v10a3 3 0 0 0 3 3"/></>,
  swap:<path d="M3 8h17l-4-4m4 12H3l4 4M20 8l-4 4M3 16l4-4"/>,
  rotate:<path d="M20 8a8 8 0 0 0-14-2L3 9m0-6v6h6m-5 7a8 8 0 0 0 14 2l3-3m0 6v-6h-6"/>,
  skip:<><circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/></>,
  bolt:<path d="m13 2-9 12h7l-1 8 10-12h-8z"/>,
  target:<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/></>,
  wifi:<><path d="M3 8a14 14 0 0 1 18 0M6 12a9 9 0 0 1 12 0m-9 4a4 4 0 0 1 6 0"/><circle cx="12" cy="20" r="1"/></>,
  crown:<path d="m3 6 5 5 4-7 4 7 5-5-2 13H5z"/>,
  book:<><path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1zm0 0v15"/></>,
  plus:<path d="M12 5v14M5 12h14"/>,
};
export function Icon({name, size=20, className=''}: {name:IconName;size?:number;className?:string}) {
  return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>{paths[name]}</svg>;
}
