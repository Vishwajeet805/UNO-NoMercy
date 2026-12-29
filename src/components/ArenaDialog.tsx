'use client';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { ArenaIcon } from './ArenaScenery';

/** Native modal keeps keyboard focus inside, incl. nested leave confirmations. */
export function ArenaDialog({title, children, onClose, wide=false}: {title:string;children:ReactNode;onClose?:()=>void;wide?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  useEffect(()=>{
    const dialog=ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return ()=>{ if(dialog.open) dialog.close(); };
  },[]);
  return (
    <dialog ref={ref} aria-labelledby={titleId}
      className={`arena-dialog ${wide?'arena-dialog-wide':''}`}
      onCancel={e=>{ e.preventDefault(); onClose?.(); }}
      onKeyDown={e=>{
        if(e.key!=='Tab')return;
        const focusable=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]'))
          .filter(el=>el.tabIndex>=0&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden');
        if(!focusable.length){e.preventDefault();return;}
        const first=focusable[0],last=focusable[focusable.length-1],active=document.activeElement;
        if(e.shiftKey&&(active===first||!focusable.includes(active as HTMLElement))){e.preventDefault();last.focus();}
        else if(!e.shiftKey&&(active===last||!focusable.includes(active as HTMLElement))){e.preventDefault();first.focus();}
      }}
      onClick={e=>{ if(e.target===e.currentTarget&&onClose){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)onClose();} }}>
      <header className="arena-dialog-head">
        <h2 id={titleId}>{title}</h2>
        {onClose&&<button className="arena-icon-button" aria-label="Close dialog" onClick={onClose}><ArenaIcon name="close"/></button>}
      </header>
      {children}
    </dialog>
  );
}

export function ArenaConfirm({title,text,confirmLabel,onCancel,onConfirm}: {title:string;text:string;confirmLabel:string;onCancel:()=>void;onConfirm:()=>void}) {
  return <ArenaDialog title={title} onClose={onCancel}>
    <p className="arena-dialog-copy">{text}</p>
    <div className="flex flex-wrap gap-3">
      <button className="btn btn-ghost flex-1" onClick={onCancel}>Cancel</button>
      <button className="btn btn-primary flex-1" onClick={onConfirm}>{confirmLabel}</button>
    </div>
  </ArenaDialog>;
}
