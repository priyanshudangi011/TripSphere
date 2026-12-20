import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/lib/store';
import { Header, Footer } from '@/components/ui';

export const metadata: Metadata = {
  title: 'TripSphere — Travel search & hotel reservations (demo)',
  description: 'Project 11 TripSphere: synthetic demo travel search, hotel inventory and reservation platform across 12 Indian destinations.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Providers>
          <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-navy-800 focus:px-4 focus:py-2 focus:text-white">Skip to content</a>
          <Header />
          <main id="main" className="min-h-[70vh]">{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
