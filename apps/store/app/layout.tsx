import type { Metadata, Viewport } from 'next';
import Link from 'next/link';

import { SITE_URL } from '~/lib/env';

import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'بيّاعين', template: '%s · بيّاعين' },
  description:
    'اشتري من تجار مصريين، والشحن علينا. الدفع مقدّم بإنستاباي أو المحفظة.',
  openGraph: { siteName: 'بيّاعين', locale: 'ar_EG', type: 'website' },
};

export const viewport: Viewport = {
  themeColor: '#5B2EFF',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <header className="top">
          <div className="wrap top-in">
            <Link href="/" className="brand">
              <span className="brand-mark">ب</span>
              بيّاعين
            </Link>
            <span className="top-note">الدفع مقدّم · إنستاباي أو محفظة</span>
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer className="foot wrap">
          بيّاعين · كل الطلبات بتتشحن من خلالنا، والفلوس بتوصل للتاجر بعد ما الطلب
          يوصلك.
        </footer>
      </body>
    </html>
  );
}
