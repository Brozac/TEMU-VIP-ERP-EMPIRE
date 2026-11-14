'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function Import1688Form() {
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [targetStore, setTargetStore] = useState<'B' | 'A'>('B'); // الافتراضي دائماً هو VIP
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'error' | 'success' | 'loading' | '' }>({ text: '', type: '' });

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = url.trim();

    if (!cleanUrl.includes('1688.com')) {
      setMessage({ text: '⚠️ Please enter a valid 1688.com product URL.', type: 'error' });
      return;
    }

    setIsLoading(true);
    setMessage({ 
      text: `⏳ Dual-Engine AI is extracting 1688 data & copywriting for Store ${targetStore}... please wait.`, 
      type: 'loading' 
    });

    try {
      // إرسال الرابط والمتجر المستهدف إلى الـ API المخصص
      const res = await fetch('/api/import-1688', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          url: cleanUrl,
          store: targetStore // 🛡️ تمرير المتجر لفرض الـ Multiplier المناسب
        }),
      });

      const data = await res.json();

      if (res.ok) {
        const prod = data.product || {};
        setMessage({ 
          text: `✅ Success! Product [${prod.sku || 'Imported'}] added to Store ${targetStore} | Price: $${Number(prod.price || prod.selling_price || 0).toFixed(2)}`, 
          type: 'success' 
        });
        setUrl(''); // تفريغ الخانة

        // تحديث واجهة Next.js بسلاسة بدون وميض الشاشة البيضاء
        setTimeout(() => {
          router.refresh();
        }, 1500);
      } else {
        setMessage({ text: `❌ Import Failed: ${data.error || 'Server error'}`, type: 'error' });
      }
    } catch (error) {
      console.error(error);
      setMessage({ text: '❌ Failed to connect to sniper service.', type: 'error' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-linear-to-r from-indigo-900/5 via-indigo-50/50 to-purple-50/50 rounded-2xl border border-indigo-100 p-6 mb-8 shadow-xs">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-3">
        <h2 className="text-lg font-extrabold text-indigo-950 flex items-center gap-2 tracking-tight">
          <span>🎯</span> Instant 1688 Sniper (Single URL)
        </h2>

        {/* 🛡️ خيار تحديد المتجر السريع */}
        <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-indigo-200 shadow-2xs">
          <button
            type="button"
            onClick={() => setTargetStore('B')}
            className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
              targetStore === 'B' 
                ? 'bg-amber-500 text-white shadow-xs' 
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            👑 Store B (3.0x VIP)
          </button>
          <button
            type="button"
            onClick={() => setTargetStore('A')}
            className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
              targetStore === 'A' 
                ? 'bg-indigo-600 text-white shadow-xs' 
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            🛡️ Store A (1.8x Radar)
          </button>
        </div>
      </div>

      <p className="text-xs text-indigo-800/80 mb-4 max-w-2xl leading-relaxed">
        Paste any direct 1688 product link below. The AI extracts factory specs, generates a high-converting title & description under 78 characters, and injects it directly into PostgreSQL.
      </p>
      
      <form onSubmit={handleImport} className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-indigo-400">
            🔗
          </span>
          <input 
            type="url" 
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://detail.1688.com/offer/..." 
            className="w-full pl-10 pr-4 py-3 rounded-xl border border-indigo-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm font-mono text-gray-800 bg-white shadow-inner disabled:opacity-50 transition-all"
            disabled={isLoading}
          />
        </div>

        <button 
          type="submit" 
          disabled={isLoading || !url.trim()}
          className={`px-6 py-3 rounded-xl font-bold text-sm text-white transition-all shadow-sm flex items-center justify-center gap-2 shrink-0 ${
            isLoading 
              ? 'bg-indigo-400 cursor-not-allowed' 
              : targetStore === 'B'
                ? 'bg-amber-600 hover:bg-amber-700 hover:shadow-md cursor-pointer'
                : 'bg-indigo-600 hover:bg-indigo-700 hover:shadow-md cursor-pointer'
          }`}
        >
          {isLoading ? (
            <>
              <svg className="animate-spin h-4 w-4 text-white" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Sniping Product...
            </>
          ) : (
            `🪄 Snipe to Store ${targetStore}`
          )}
        </button>
      </form>

      {/* رسائل التنبيه التفاعلية */}
      {message.text && (
        <div className={`mt-4 p-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 border transition-all ${
          message.type === 'error' ? 'bg-rose-50 text-rose-800 border-rose-200' : 
          message.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200 shadow-2xs' : 
          'bg-indigo-50 text-indigo-800 border-indigo-200 animate-pulse'
        }`}>
          <span>{message.type === 'loading' ? '⚡' : message.type === 'success' ? '🎯' : '⚠️'}</span>
          <span>{message.text}</span>
        </div>
      )}
    </div>
  );
}