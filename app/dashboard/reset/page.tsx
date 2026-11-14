'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function ResetDatabasePage() {
  const router = useRouter();
  const [targetScope, setTargetScope] = useState<'A' | 'B' | 'ALL'>('ALL');
  const [confirmText, setConfirmText] = useState('');
  const [isWiping, setIsWiping] = useState(false);

  // 🛡️ كود التأكيد الصارم المتطابق مع صمام أمان الباكيند
  const REQUIRED_CODE = 'NUKE_TEMU_EMPIRE';

  const handleReset = async () => {
    if (confirmText.trim() !== REQUIRED_CODE) {
      alert(`⚠️ Please type the exact confirmation phrase: ${REQUIRED_CODE}`);
      return;
    }

    const scopeName = targetScope === 'ALL' ? 'ENTIRE EMPIRE' : `STORE ${targetScope}`;
    const doubleCheck = confirm(`☢️ FINAL WARNING: You are about to permanently wipe data for [${scopeName}]. Are you 100% sure?`);
    if (!doubleCheck) return;

    setIsWiping(true);

    try {
      // 🛡️ إرسال الكود ونطاق المتجر إلى الـ API المحصن
      const res = await fetch('/api/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmCode: REQUIRED_CODE,
          store: targetScope
        })
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        alert(`☢️ SUCCESS: Data wiped clean for [${scopeName}]!\nDatabase reset successfully.`);
        setConfirmText('');
        router.push('/dashboard');
        router.refresh();
      } else {
        alert(`❌ Reset Failed: ${data.error || 'Access Denied / Server Error'}`);
      }
    } catch (error) {
      console.error("Purge network error:", error);
      alert('❌ Server connection error during purge.');
    } finally {
      setIsWiping(false);
    }
  };

  return (
    // 🛡️ ضبط الهامش ml-64 للتناسق مع القائمة الجانبية
    <div className="p-8 bg-gray-50 min-h-screen ml-64" dir="ltr">
      <div className="max-w-2xl mx-auto">
        <div className="mb-6">
          <Link 
            href="/dashboard" 
            className="text-gray-500 hover:text-gray-800 text-sm font-semibold flex items-center gap-1 mb-3 transition-colors"
          >
            <span>←</span> Back to Overview
          </Link>
          <h1 className="text-3xl font-extrabold text-gray-900 tracking-tight flex items-center gap-2">
            <span>☢️</span> System Reset (Danger Zone)
          </h1>
          <p className="text-gray-500 mt-1 text-sm">
            Factory reset your ERP catalog, sales records, and purchase orders.
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-red-200 p-8 space-y-6">
          {/* تحذير أحمر بارز */}
          <div className="flex items-start gap-4 p-5 bg-red-50 rounded-2xl border border-red-100">
            <div className="text-3xl">⚠️</div>
            <div>
              <h3 className="text-red-900 font-bold text-base">Irreversible Destructive Action</h3>
              <p className="text-red-700 text-xs mt-1 leading-relaxed">
                Executing this protocol will permanently wipe records from your local PostgreSQL database. 
                Auto-increment sequences will restart, and un-synced draft listings will be lost forever.
              </p>
            </div>
          </div>

          {/* 🎯 اختيار نطاق الفرمطة (Scope Selection) */}
          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
              Select Reset Scope (Which Store to Wipe?)
            </label>
            <div className="grid grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setTargetScope('A')}
                className={`p-3 rounded-xl border text-xs font-bold transition-all ${
                  targetScope === 'A'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-sm'
                    : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'
                }`}
              >
                🛡️ Store A Only (Radar)
              </button>

              <button
                type="button"
                onClick={() => setTargetScope('B')}
                className={`p-3 rounded-xl border text-xs font-bold transition-all ${
                  targetScope === 'B'
                    ? 'border-amber-600 bg-amber-50 text-amber-800 shadow-sm'
                    : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'
                }`}
              >
                👑 Store B Only (VIP)
              </button>

              <button
                type="button"
                onClick={() => setTargetScope('ALL')}
                className={`p-3 rounded-xl border text-xs font-black transition-all ${
                  targetScope === 'ALL'
                    ? 'border-red-600 bg-red-50 text-red-700 shadow-sm ring-2 ring-red-500/20'
                    : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'
                }`}
              >
                ☢️ FULL EMPIRE (All)
              </button>
            </div>
            <p className="text-[11px] text-gray-400 mt-1.5">
              {targetScope === 'ALL' 
                ? '⚠️ Wipes ALL tables across Store A and Store B.' 
                : `Purges only products and sales belonging to Store ${targetScope}.`}
            </p>
          </div>

          {/* خانة كتابة كود التأكيد */}
          <div className="space-y-2 pt-2 border-t border-gray-100">
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
              Type <span className="font-mono text-red-600 bg-red-100/60 px-2 py-0.5 rounded font-black">{REQUIRED_CODE}</span> to confirm:
            </label>
            <input 
              type="text" 
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value.toUpperCase())}
              placeholder="Type NUKE_TEMU_EMPIRE here..." 
              className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-red-500 outline-none font-mono text-sm tracking-wider uppercase font-bold text-gray-900 transition-all" 
            />
          </div>

          {/* الزر النووي */}
          <button 
            type="button"
            onClick={handleReset}
            disabled={confirmText.trim() !== REQUIRED_CODE || isWiping}
            className={`w-full py-4 rounded-xl font-extrabold text-sm transition-all shadow-md flex justify-center items-center gap-2 ${
              confirmText.trim() === REQUIRED_CODE && !isWiping
                ? 'bg-red-600 hover:bg-red-700 text-white shadow-red-500/30 cursor-pointer active:scale-[0.99]' 
                : 'bg-gray-200 text-gray-400 cursor-not-allowed'
            }`}
          >
            {isWiping ? (
              <span className="flex items-center gap-2">
                <span className="animate-spin text-lg">⏳</span> ANNIHILATING TARGET DATA...
              </span>
            ) : (
              <span>🔥 EXECUTE FACTORY RESET ({targetScope})</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}