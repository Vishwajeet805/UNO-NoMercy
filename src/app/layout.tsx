import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'UNO No Mercy — Play with friends online',
  description: 'Create a private room, share the link, and play UNO Show ’em No Mercy with friends in real time. No accounts, no downloads.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0B1018' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-[100dvh] antialiased"><a href="#main-content" className="skip-link">Skip to main content</a>{children}</body>
    </html>
  );
}
