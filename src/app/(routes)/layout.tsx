import '../_styles/globals.css';

import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Suspense, ViewTransition } from 'react';
import { OfflineStatus } from '@/app/_components/offline/offline-status';
import { AppFrame } from '@/app/_components/shell/app-frame';

import { HomeLink } from '@/app/_components/shell/home-link';
import { PerformanceInsights } from '@/app/_components/shell/speed-insights';
import { ThemeToggle } from '@/app/_components/shell/theme-toggle';
import { WebAnalytics } from '@/app/_components/shell/web-analytics';
import { Toaster } from '@/app/_components/ui/toast';
import { siteAccent, siteUrl } from '@/app/_lib/site-metadata';
import { ThemeProvider } from '@/app/_providers/theme-provider';
import { geistMono, geistSans } from '@/app/_styles/fonts';
import type { RootLayoutProps } from '@/app/_types/layout.types';

export const viewport: Viewport = { themeColor: siteAccent };

export const metadata: Metadata = {
  metadataBase: siteUrl,
  applicationName: 'Anime Tierlist',
  title: 'Anime Tierlist',
  description: 'A home for your favorite anime. Create your own anime rankings.',
};

const RootLayout = ({ children, preview }: RootLayoutProps) => (
  <html
    lang="en"
    suppressHydrationWarning
    className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
  >
    <body className="flex h-dvh flex-col overflow-x-hidden overflow-y-auto lg:overflow-hidden">
      <ThemeProvider>
        <AppFrame className="flex h-full min-h-0 flex-col bg-background text-foreground">
          <header className="flex w-full shrink-0 items-center justify-between px-4 py-2 sm:px-8 lg:px-6">
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
              <nav aria-label="Primary" className="flex flex-wrap items-center gap-x-4">
                <Suspense
                  fallback={
                    <Link href="/" className="text-xl tracking-tight text-foreground">
                      Anime Tierlist
                    </Link>
                  }
                >
                  <HomeLink />
                </Suspense>

                <a
                  href="/all"
                  className="text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4"
                >
                  Community
                </a>
              </nav>

              <Suspense fallback={null}>
                <OfflineStatus />
              </Suspense>
            </div>

            <div className="ml-3 shrink-0">
              <ThemeToggle />
            </div>
          </header>

          <ViewTransition default="page-change" update="none">
            {children}
          </ViewTransition>

          {preview}
        </AppFrame>

        <Toaster />
      </ThemeProvider>

      {process.env.VERCEL_ENV === 'production' && (
        <>
          <WebAnalytics />

          <PerformanceInsights />
        </>
      )}
    </body>
  </html>
);

export default RootLayout;
