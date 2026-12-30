'use client';

import { usePathname } from 'next/navigation';
import Sidebar from '@/components/Sidebar';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const isLoginPage = usePathname() === '/login';

  if (isLoginPage) return <>{children}</>;

  return (
    <>
      <Sidebar />
      <main className="ml-64 flex min-h-screen flex-1 flex-col">{children}</main>
    </>
  );
}
