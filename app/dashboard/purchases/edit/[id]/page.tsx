'use client';

import { useState, useEffect, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface PODetails {
  id: string;
  sku: string;
  name: string;
  quantity: number;
  total_cost: number | string;
  status: string;
}

export default function EditPOPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  
  // 🛡️ فك تشفير المعرف بأمان في Next.js 15
  const resolvedParams = use(params);
  const orderId = decodeURIComponent(resolvedParams.id);

  const [poData, setPoData] = useState<PODetails | null>(null);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // 1️⃣ جلب بيانات أمر الشراء الحقيقية من الداتابيز لمعرفة السلعة وحالتها السابقة
  useEffect(() => {
    const fetchPODetails = async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/purchase-orders/${orderId}`);
        if (res.ok) {
          const data = await res.json();
          setPoData(data);
          setStatus(data.status || 'ORDERED');
        } else {
          // Fallback إذا كان الـ API اسمه purchases
          const altRes = await fetch(`/api/purchases/${orderId}`);
          if (altRes.ok) {
            const data = await altRes.json();
            setPoData(data);
            setStatus(data.status || 'ORDERED');
          }
        }
      } catch (err) {
        console.error("Failed to load PO details:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchPODetails();
  }, [orderId]);

  // 2️⃣ إرسال التحديث وتفعيل زيادة المخزون آلياً
  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    try {
      // نرسل الطلب للـ API المحصن
      let res = await fetch(`/api/purchase-orders/${orderId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });

      if (!res.ok) {
        res = await fetch(`/api/purchases/${orderId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status }),
        });
      }

      if (res.ok) {
        const result = await res.json();
        if (result.stockUpdated) {
          alert(`🎉 SUCCESS: Order marked as RECEIVED!\n📦 +${poData?.quantity || 0} units injected into inventory and queued for Temu!`);
        } else {
          alert(`✅ Order [${orderId}] status updated to: ${status}`);
        }
        router.push('/dashboard/purchases');
        router.refresh();
      } else {
        const err = await res.json();
        alert(`❌ Failed to update status: ${err.error || 'Server error'}`);
      }
    } catch (error) {
      console.error(error);
      alert('❌ Server connection error.');
    } finally {
      setSaving(false);
    }
  };

  return (
    // 🛡️ ضبط الهامش ml-64 للتناسق مع القائمة الجانبية
    <div className="p-8 bg-gray-50 min-h-screen ml-64" dir="ltr">
      <div className="max-w-2xl mx-auto">
        <div className="mb-6">
          <Link 
            href="/dashboard/purchases" 
            className="text-indigo-600 hover:text-indigo-800 text-sm font-semibold flex items-center gap-1 mb-3 transition-colors"
          >
            <span>←</span> Back to Purchase Orders
          </Link>
          <h1 className="text-3xl font-extrabold text-gray-800 tracking-tight">Update Shipment Tracking</h1>
          <p className="text-gray-500 mt-1 text-sm">
            Tracking order: <span className="font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">{orderId}</span>
          </p>
        </div>

        {/* 📦 بطاقة تفاصيل السلعة الجاري شحنها */}
        {loading ? (
          <div className="bg-white p-8 rounded-2xl border border-gray-200 text-center text-gray-400">
            <span className="animate-spin inline-block mr-2">⏳</span> Loading order details...
          </div>
        ) : (
          <div className="space-y-6">
            {poData && (
              <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">Product in transit</span>
                  <h3 className="text-base font-bold text-gray-800">{poData.name || 'Untitled Product'}</h3>
                  <div className="text-xs font-mono text-indigo-600 font-bold mt-0.5">{poData.sku}</div>
                </div>
                <div className="text-right">
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">Quantity</span>
                  <span className="text-xl font-black text-gray-900">{poData.quantity} <span className="text-xs font-normal text-gray-500">pcs</span></span>
                </div>
              </div>
            )}

            {/* 🎛️ فورم تحديث الحالة */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
              <form onSubmit={handleUpdate} className="space-y-6">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">Tracking Stage (China Supply Chain)</label>
                  <select 
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none bg-white font-semibold text-gray-800 text-sm transition-all"
                  >
                    <option value="ORDERED">🛒 ORDERED (Purchased from 1688 Factory)</option>
                    <option value="INSPECTION">🔍 INSPECTION (Under Quality Check in China - 实力商家)</option>
                    <option value="SHIPPED">🚢 SHIPPED (In Transit to Warehouse)</option>
                    <option value="RECEIVED">✅ RECEIVED (Delivered & Inject Stock to Temu)</option>
                    <option value="CANCELLED">❌ CANCELLED (Refunded by Supplier)</option>
                  </select>

                  {/* تنبيه ذكي عند اختيار الاستلام */}
                  {status === 'RECEIVED' && (
                    <div className="mt-3 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-medium flex items-center gap-2">
                      <span>⚡</span>
                      <span>Selecting <strong>RECEIVED</strong> will automatically increase inventory stock by <strong>+{poData?.quantity || 0} units</strong> and queue Temu for live sync!</span>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-gray-100 flex justify-end gap-3">
                  <Link 
                    href="/dashboard/purchases" 
                    className="px-5 py-2.5 text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl font-semibold text-sm transition-colors"
                  >
                    Cancel
                  </Link>
                  <button 
                    type="submit" 
                    disabled={saving}
                    className="px-6 py-2.5 bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl font-bold text-sm transition-all shadow-sm hover:shadow disabled:opacity-50 flex items-center gap-2"
                  >
                    {saving ? 'Updating & Syncing...' : 'Confirm Status Update'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}