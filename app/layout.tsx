import './globals.css';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import Sidebar from '@/components/Sidebar';

const inter = Inter({ subsets: ['latin'] });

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
      <body className={`${inter.className} bg-gray-50 text-gray-900 antialiased flex min-h-screen`}>
        {/* القائمة الجانبية الثابتة على أقصى اليسار */}
        <Sidebar />
        
        {/* المحتوى الرئيسي: ml-64 هنا تتكفل بكل الصفحات بدون تكرار */}
        <main className="flex-1 ml-64 min-h-screen flex flex-col">
          {children}
        </main>
      </body>
    </html>
  );
}