'use client';
import { ReactNode, useEffect } from 'react';

const PALETTE = ['#e0302b', '#1f6fd1', '#1f9d55', '#c79a00', '#8e44ad', '#e67e22', '#16a0a0', '#d6336c'];
export function colorFor(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function Avatar({ id, name, size = 44, className = '' }: { id: string; name: string; size?: number; className?: string }) {
  return (
    <div
      className={`flex flex-none items-center justify-center rounded-full border-2 border-white/80 font-black text-white shadow-lg ${className}`}
      style={{ width: size, height: size, background: colorFor(id), fontSize: size * 0.45 }}
      aria-hidden
    >
      {(name.trim()[0] ?? '?').toUpperCase()}
    </div>
  );
}

export function Modal({ title, children, onClose, wide }: { title?: string; children: ReactNode; onClose?: () => void; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center" onClick={onClose} role="dialog" aria-modal="true">
      <div className={`panel w-full animate-slideUp p-5 ${wide ? 'max-w-lg' : 'max-w-sm'}`} onClick={(e) => e.stopPropagation()}>
        {title && <h3 className="mb-3 text-center text-xl font-black">{title}</h3>}
        {children}
      </div>
    </div>
  );
}

export function Confirm({ title, text, confirmLabel, onConfirm, onCancel, danger }: { title: string; text: string; confirmLabel: string; onConfirm: () => void; onCancel: () => void; danger?: boolean }) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="mb-5 text-center text-white/75">{text}</p>
      <div className="flex gap-3">
        <button className="btn btn-ghost flex-1" onClick={onCancel}>Cancel</button>
        <button className={`btn flex-1 ${danger ? 'btn-primary' : 'btn-green'}`} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}
