'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
    router.refresh();
  }

  // 🧭 خريطة الروابط الرئيسية للإمبراطورية
  const navItems = [
    { name: 'Dashboard Overview', href: '/dashboard', icon: '📊' },
    { name: 'Products Catalog', href: '/dashboard/products', icon: '📦' },
    { name: 'الموردون', href: '/dashboard/suppliers', icon: '🏭' },
    { name: 'طلبيات المورّد', href: '/dashboard/dispatch', icon: '📨' },
    { name: 'Purchase Orders (China)', href: '/dashboard/purchases', icon: '🚢' },
    { name: 'Order History & Sales', href: '/dashboard/orders', icon: '🛒' },
    { name: 'System Settings', href: '/dashboard/settings', icon: '⚙️' },
    { name: 'Danger Zone (Reset)', href: '/dashboard/reset', icon: '☢️', isDanger: true },
  ];

  return (
    <aside 
      className="w-64 bg-gray-950 text-gray-300 h-screen flex flex-col border-r border-gray-800 shadow-2xl fixed left-0 top-0 z-50 select-none"
      dir="ltr"
    >
      {/* 👑 شعار الإمبراطورية (Logo & Brand Identity) */}
      <div className="h-20 flex items-center px-6 border-b border-gray-800/80 bg-gray-900/60">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-linear-to-tr from-indigo-600 via-indigo-500 to-amber-500 rounded-xl flex items-center justify-center text-white text-lg font-black shadow-lg shadow-indigo-500/20 border border-white/10">
            👑
          </div>
          <div className="flex flex-col">
            <span className="text-base font-extrabold text-white tracking-wider flex items-center gap-1.5">
              TEMU VIP <span className="text-[10px] bg-amber-500/20 text-amber-400 font-bold px-1.5 py-0.5 rounded border border-amber-500/30">V2.0</span>
            </span>
            <span className="text-[10px] font-mono text-gray-400">Zero-Defect ERP</span>
          </div>
        </div>
      </div>

      {/* 🧭 روابط التنقل مع Active State ذكي للمسارات المتشعبة */}
      <nav className="flex-1 py-6 px-3.5 space-y-1.5 overflow-y-auto">
        <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-gray-300">
          Core Operations
        </div>

        {navItems.map((item) => {
          // 🛡️ فحص المسار النشط بذكاء حتى لو دخلت داخل صفحة edit أو new
          const isActive = item.href === '/dashboard' 
            ? pathname === '/dashboard' 
            : pathname.startsWith(item.href);

          return (
            <Link 
              key={item.name} 
              href={item.href}
              className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 group ${
                isActive 
                  ? item.isDanger 
                    ? 'bg-rose-500/15 text-rose-400 font-bold border border-rose-500/20 shadow-sm'
                    : 'bg-indigo-600 text-white font-bold shadow-md shadow-indigo-600/30' 
                  : item.isDanger
                    ? 'text-rose-400/80 hover:bg-rose-950/30 hover:text-rose-300'
                    : 'text-gray-400 hover:bg-gray-800/70 hover:text-gray-100'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className={`text-lg transition-transform duration-200 ${isActive ? 'scale-110' : 'group-hover:scale-110'}`}>
                  {item.icon}
                </span>
                <span className="tracking-tight">{item.name}</span>
              </div>

              {isActive && !item.isDanger && (
                <span className="w-1.5 h-1.5 rounded-full bg-white shadow-xs"></span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* 🇨🇳 مؤشر الاتصال الميداني وقاعدة البيانات (Bottom Status) */}
      <div className="p-3.5 border-t border-gray-800/80 bg-gray-900/40 space-y-2">
        {/* شريط حالة الأتمتة */}
        <div className="px-3 py-2 bg-gray-900 rounded-xl border border-gray-800 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-[11px] font-semibold text-gray-300">Algeria ↔ China</span>
          </div>
          <span className="text-[10px] font-mono text-emerald-400 font-bold">ACTIVE</span>
        </div>

        {/* بروفايل المتحكم (CEO / Master) */}
        <div className="flex items-center gap-3 px-3 py-2 bg-gray-800/50 hover:bg-gray-800 rounded-xl transition-colors border border-gray-700/40">
          <div className="w-8 h-8 rounded-lg bg-linear-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-white text-xs font-black shadow-inner">
            DZ
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-bold text-gray-200 truncate">Commander (CEO)</span>
            <span className="text-[10px] font-mono text-gray-400 truncate">Localhost Workstation</span>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-gray-400 transition hover:bg-gray-800 hover:text-white"
          >
            Sign out
          </button>
        </div>
      </div>
    </aside>
  );
}