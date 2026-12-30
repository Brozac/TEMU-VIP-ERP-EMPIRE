import './globals.css';
import type { Metadata } from 'next';
import AppShell from '@/components/AppShell';

// 👑 الهوية الرسمية لإمبراطورية الـ ERP
export const metadata: Metadata = {
  title: '👑 TEMU VIP ERP EMPIRE — Command Center',
  description: 'Zero-Defect Cross-Border ERP bridging 1688 China with Temu Global.',
  icons: {
    icon: '/favicon.ico',
  }
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" dir="ltr">
      <body className="font-sans bg-gray-50 text-gray-900 antialiased flex min-h-screen">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}