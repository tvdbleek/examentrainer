import type { Metadata, Viewport } from 'next';
import 'katex/dist/katex.min.css';

import { ThemeProvider } from '@/components/ThemeProvider';

import './globals.css';

export const metadata: Metadata = {
  title: 'VWO Examenblad Oefenplatform',
  description:
    'Oefen met officiële VWO eindexamens van Examenblad.nl across 8 vakken, toetsgenerator met CvTE A4 PDF-exports en N-term cijferberekening.',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'VWO Examens',
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1d4ed8',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="nl" data-theme="light" suppressHydrationWarning>
      <body className="min-h-screen antialiased bg-[var(--bg-page)] text-[var(--text-primary)]">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
