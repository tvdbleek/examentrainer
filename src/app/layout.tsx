import type { Metadata, Viewport } from 'next';
import 'katex/dist/katex.min.css';

import { AccountModal } from '@/components/AccountModal';
import { AiContextProvider } from '@/components/AiContextProvider';
import { AuthProvider } from '@/components/AuthProvider';
import { SettingsModal } from '@/components/SettingsModal';
import { ThemeProvider } from '@/components/ThemeProvider';
import { withBasePath } from '@/lib/staticConfig';

import './globals.css';

export const metadata: Metadata = {
  title: 'VWO Examenblad Oefenplatform',
  description:
    'Oefen met officiële VWO eindexamens van Examenblad.nl across 8 vakken, toetsgenerator met CvTE A4 PDF-exports en N-term cijferberekening.',
  manifest: withBasePath('/manifest.json'),
  icons: {
    icon: [
      { url: withBasePath('/icons/icon-192.png'), sizes: '192x192', type: 'image/png' },
      { url: withBasePath('/icons/icon-512.png'), sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: withBasePath('/icons/apple-touch-icon.png'), sizes: '180x180', type: 'image/png' },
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
    <html
      lang="nl"
      data-theme="light"
      data-design="studio"
      suppressHydrationWarning
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="min-h-screen antialiased bg-[var(--bg-page)] text-[var(--text-primary)]">
        <ThemeProvider>
          <AuthProvider>
            <AiContextProvider>
              {children}
              <AccountModal />
              <SettingsModal />
            </AiContextProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
