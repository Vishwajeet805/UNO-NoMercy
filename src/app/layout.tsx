import type { Metadata, Viewport } from 'next';
import './globals.css';
import './arena-polish.css';
import './prism-arena.css';

export const metadata: Metadata = {
  title: 'UNO No Mercy — Play with friends online',
  description: 'Create a private room, share the link, and play UNO Show ’em No Mercy with friends in real time. No accounts, no downloads.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#07070d' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-[100dvh] antialiased">{children}</body>
    </html>
  );
}
