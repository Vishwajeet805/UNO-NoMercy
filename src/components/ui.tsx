'use client';
import { ReactNode, createContext, useContext, useEffect, useId, useRef } from 'react';
import { Icon } from './Icon';

const PALETTE = ['#E64859','#41A4EA','#40B77D','#F4BC45','#B784EA','#E99250','#5FC7CE','#DD76A2'];
const SKINS=['#F1BA8B','#DA926C','#A96040','#78412E','#F6CFA1'];
const HAIR=['#221A22','#422828','#191D29','#9A432B','#3C2523'];
function hash(id:string){let h=0;for(const ch of id)h=(h*31+ch.charCodeAt(0))>>>0;return h}
export function colorFor(id:string) { return PALETTE[hash(id)%PALETTE.length]; }
export function Avatar({ id, name, size=44, className='' }: { id:string;name:string;size?:number;className?:string }) {
  const h=hash(id),skin=SKINS[h%SKINS.length],hair=HAIR[(h>>>3)%HAIR.length],accent=colorFor(id);
  const style={width:size,height:size,background:accent};
  return <div className={`avatar ${className}`} style={style} aria-hidden="true">
    <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
      <path fill="#111420" opacity=".20" d="M0 54 54 0h10v64H0z"/>
      <path fill="#141822" d="M5 64c2-18 14-23 27-23s25 5 27 23"/>
      <path fill={accent} stroke="#16151D" strokeWidth="2" d="M9 64c2-15 13-18 23-18s21 3 23 18M26 51l6 6 6-6"/>
      <path fill={skin} stroke="#18151D" strokeWidth="2" d="M25 40h14v11l-7 5-7-5z"/>
      <ellipse cx="32" cy="29" rx="17" ry="20" fill={skin} stroke="#1B1720" strokeWidth="2"/>
      <path fill={hair} stroke="#1B1720" strokeWidth="2" d={h%3===0?'M15 27C7 7 39-1 48 15l2 12-7-4-5-12-4 9-11-4-4 12z':h%3===1?'M14 27C9 4 39 1 47 13l5 13-9-6-2-7-12 8-9-1-3 9z':'M13 25c-4-10 6-19 12-15 4-8 16-8 19-1 10 0 12 13 5 18l-5-9-21 2-5 7z'}/>
      <path stroke="#1B1720" strokeWidth="2.3" strokeLinecap="round" d="m22 27 6-2m8 0 6 2"/>
      <ellipse cx="26" cy="31" rx="2" ry="2.7" fill="#19151D"/><ellipse cx="38" cy="31" rx="2" ry="2.7" fill="#19151D"/>
      <path fill="none" stroke="#1B1720" strokeWidth="1.8" strokeLinecap="round" d="M28 39q4 3 8-1"/>
    </svg>
    {size>=40 && <span className="avatar-initial">{(name.trim()[0]??'?').toUpperCase()}</span>}
  </div>;
}
export const NoticeContext = createContext('');
// Native dialog creates a real top-layer modal, traps Tab, and makes the background inert.
export function Modal({title,children,onClose,wide}: {title?:string;children:ReactNode;onClose?:()=>void;wide?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null);
  const opener=useRef<HTMLElement|null>(null);
  const labelId=useId();
  const notice=useContext(NoticeContext);
  useEffect(()=>{
    const dialog=ref.current;
    if(!dialog) return;
    opener.current=document.activeElement as HTMLElement;
    if(!dialog.open) dialog.showModal();
    return ()=>{
      if(dialog.open) dialog.close();
      if(opener.current?.isConnected) opener.current.focus();
    };
  },[]);
  return <dialog ref={ref} className={`modal ${wide?'modal-wide':''}`} role="dialog" aria-modal="true" aria-labelledby={title?labelId:undefined} aria-label={!title?'Game dialog':undefined}
    onCancel={e=>{e.preventDefault();onClose?.();}} onClick={e=>{if(e.target===e.currentTarget)onClose?.();}}>
    <div className="modal-content">
      {title&&<div className="modal-heading"><h2 id={labelId}>{title}</h2>{onClose&&<button type="button" className="icon-btn" aria-label="Close dialog" onClick={onClose}><Icon name="close"/></button>}</div>}
      {children}
      {notice&&<p className="modal-notice" role="status">{notice}</p>}
    </div>
  </dialog>;
}
export function Confirm({ title,text,confirmLabel,onConfirm,onCancel,danger }: {title:string;text:string;confirmLabel:string;onConfirm:()=>void;onCancel:()=>void;danger?:boolean}) {
  return <Modal title={title} onClose={onCancel}><p className="muted mb-5">{text}</p><div className="flex gap-3"><button className="btn btn-ghost flex-1" onClick={onCancel} autoFocus>Cancel</button><button className={`btn flex-1 ${danger?'btn-danger':'btn-primary'}`} onClick={onConfirm}>{confirmLabel}</button></div></Modal>;
}
export async function copyText(text:string):Promise<boolean>{
  try{await navigator.clipboard.writeText(text);return true;}catch{
    try{const ta=document.createElement('textarea');ta.value=text;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();const ok=document.execCommand('copy');ta.remove();return ok;}catch{return false;}
  }
}
