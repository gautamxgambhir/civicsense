import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from '@/components/providers/AuthProvider';
import { CategoriesProvider } from '@/components/providers/CategoriesProvider';
import { ThemeProvider, THEME_INIT_SCRIPT } from '@/components/providers/ThemeProvider';
import { APP_URL } from '@/lib/env';
import '@/styles/globals.css';

// Inter with its optical-size axis: large headings get the tighter display cut automatically.
const inter = Inter({ subsets: ['latin'], axes: ['opsz'], variable: '--font-inter', display: 'swap' });

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Light is the default theme; ThemeProvider updates this tag when the user picks dark.
  themeColor: '#ffffff',
};

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: { default: 'CivicSense: report and track civic issues in India', template: '%s · CivicSense' },
  description: 'Report potholes, garbage, water leaks, broken streetlights and more. CivicSense routes each report to the responsible civic body and tracks it until it is fixed.',
  openGraph: { type: 'website', locale: 'en_IN', siteName: 'CivicSense' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        {/* Applies the saved theme before first paint (no flash). Static string, no user input. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className={`${inter.variable} font-sans antialiased`}>
        <ThemeProvider>
          <AuthProvider>
            <CategoriesProvider>{children}</CategoriesProvider>
          </AuthProvider>
        </ThemeProvider>
        <Toaster
          position="bottom-center"
          toastOptions={{
            duration: 3500,
            style: {
              background: 'rgb(var(--base-800))', color: 'rgb(var(--text-primary))', border: '1px solid rgb(var(--border-default))',
              borderRadius: '9999px', fontSize: '0.875rem', boxShadow: 'var(--shadow-pop)', padding: '8px 16px',
            },
            error: { duration: 5000 },
          }}
        />
      </body>
    </html>
  );
}
