import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        uno: { red: 'var(--red)', yellow: 'var(--yellow)', green: 'var(--green)', blue: 'var(--blue)' },
        ink: { 950: 'var(--bg)', 900: '#111925', 800: 'var(--surface)', 700: 'var(--surface-raised)', 600: 'var(--border)' },
      },
      fontFamily: {
        display: ['"Arial Black"', 'Impact', 'system-ui', 'sans-serif'],
      },
      keyframes: {
        popIn: { '0%': { transform: 'scale(.4) rotate(-14deg)', opacity: '0' }, '70%': { transform: 'scale(1.08) rotate(3deg)', opacity: '1' }, '100%': { transform: 'scale(1) rotate(0)' } },
        dealIn: { '0%': { transform: 'translateY(-160px) scale(.6)', opacity: '0' }, '100%': { transform: 'translateY(0) scale(1)', opacity: '1' } },
        glow: { '0%,100%': { boxShadow: '0 0 0 0 rgba(255,255,255,.0)' }, '50%': { boxShadow: '0 0 28px 6px rgba(255,255,255,.35)' } },
        shake: { '0%,100%': { transform: 'translateX(0)' }, '20%': { transform: 'translateX(-8px)' }, '40%': { transform: 'translateX(8px)' }, '60%': { transform: 'translateX(-5px)' }, '80%': { transform: 'translateX(5px)' } },
        flash: { '0%': { opacity: '0' }, '25%': { opacity: '.85' }, '100%': { opacity: '0' } },
        confetti: { '0%': { transform: 'translateY(-10vh) rotate(0)', opacity: '1' }, '100%': { transform: 'translateY(110vh) rotate(720deg)', opacity: '.9' } },
        floaty: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-6px)' } },
        slideUp: { '0%': { transform: 'translateY(14px)', opacity: '0' }, '100%': { transform: 'translateY(0)', opacity: '1' } },
      },
      animation: {
        popIn: 'popIn .45s cubic-bezier(.2,.9,.3,1.2) both',
        dealIn: 'dealIn .45s ease-out both',
        glow: 'glow 1.6s ease-in-out infinite',
        shake: 'shake .5s ease-in-out',
        flash: 'flash .9s ease-out forwards',
        confetti: 'confetti 3.6s linear infinite',
        floaty: 'floaty 3s ease-in-out infinite',
        slideUp: 'slideUp .35s ease-out both',
      },
    },
  },
  plugins: [],
};
export default config;
