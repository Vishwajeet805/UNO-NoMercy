'use client';
// Tiny synthesized sound effects (no audio files needed).
let ctx: AudioContext | null = null;
let muted = false;
try {
  muted = typeof localStorage !== 'undefined' && localStorage.getItem('uno:muted') === '1';
} catch {}

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem('uno:muted', m ? '1' : '0');
  } catch {}
}

function ac(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, delay = 0, slideTo?: number) {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

export const sfx = {
  unlock: () => void ac(),
  play: () => { tone(520, 0.09, 'triangle', 0.14, 0, 760); tone(300, 0.07, 'square', 0.04, 0.02); },
  draw: () => { tone(380, 0.08, 'sine', 0.1, 0, 220); tone(330, 0.08, 'sine', 0.08, 0.07, 200); },
  turn: () => { tone(660, 0.12, 'sine', 0.12); tone(880, 0.16, 'sine', 0.1, 0.11); },
  uno: () => { tone(740, 0.12, 'square', 0.08); tone(988, 0.12, 'square', 0.08, 0.11); tone(1318, 0.22, 'square', 0.08, 0.22); },
  swap: () => { tone(300, 0.35, 'sawtooth', 0.07, 0, 900); tone(900, 0.35, 'sawtooth', 0.05, 0.3, 300); },
  penalty: () => { tone(200, 0.25, 'sawtooth', 0.1, 0, 90); },
  out: () => { tone(260, 0.18, 'square', 0.1); tone(190, 0.22, 'square', 0.1, 0.16); tone(110, 0.45, 'square', 0.1, 0.34); },
  win: () => { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.28, 'triangle', 0.13, i * 0.12)); },
  error: () => { tone(160, 0.16, 'square', 0.09); },
  click: () => { tone(600, 0.04, 'triangle', 0.07); },
};
