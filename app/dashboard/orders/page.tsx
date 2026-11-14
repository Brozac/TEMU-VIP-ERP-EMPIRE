"use client";

import { useState, useEffect, useMemo } from 'react';

interface Order {
  order_id: string;
  sku: string;
  quantity: number;
  gross_revenue: string | number;
  net_profit: string | number;
  order_status: string;
  order_date: string;
  title: string | null;
  image_url: string | null;
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeStore, setActiveStore] = useState<'A' | 'B'>('B');
  const [searchTerm, setSearchTerm] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);

  // جلب الطلبيات مع الفلترة
  const fetchOrders = async (store: string, search: string = '') => {
    setLoading(true);
    try {
      const res = await fetch(`/api/orders?store=${store}&search=${encodeURIComponent(search)}`);
      if (res.ok) {
        const data = await res.json();
        setOrders(Array.isArray(data) ? data : []);
      }
    } catch (error) {
      console.error("❌ Failed to load orders:", error);
    } finally {
      setLoading(false);
    }
  };

  // 🔄 المزامنة الحية مع تيمو
  const handleSync = async () => {
    setIsSyncing(true);
    try {
      const res = await fetch('/api/orders/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ store: activeStore })
      });
      
      if (res.ok) {
        const data = await res.json();
        alert(`✅ Sync Complete! Updated ${data.count || 0} orders.`);
        fetchOrders(activeStore, searchTerm);
      } else {
        const errorData = await res.json();
        alert(`❌ Sync Failed: ${errorData.error || 'Server error'}`);
      }
    } catch (error) {
      alert('❌ Network error during sync.');
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    fetchOrders(activeStore, searchTerm);
  }, [activeStore]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      fetchOrders(activeStore, searchTerm);
    }
  };

  // 📊 حساب الحصيلة المالية الفورية للطلبيات المعروضة
  const financials = useMemo(() => {
    const totalGross = orders.reduce((sum, o) => sum + (parseFloat(String(o.gross_revenue)) || 0), 0);
    const totalNet = orders.reduce((sum, o) => sum + (parseFloat(String(o.net_profit)) || 0), 0);
    const margin = totalGross > 0 ? ((totalNet / totalGross) * 100).toFixed(1) : '0.0';
    return { totalGross, totalNet, margin };
  }, [orders]);

  // دالة تلوين الحالة
  const getStatusBadge = (status: string) => {
    const s = (status || '').toLowerCase();
    if (s.includes('delivered') || s.includes('completed')) return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    if (s.includes('shipped') || s.includes('transit')) return 'bg-blue-100 text-blue-800 border-blue-200';
    if (s.includes('refund') || s.includes('cancel')) return 'bg-rose-100 text-rose-800 border-rose-200';
    return 'bg-amber-100 text-amber-800 border-amber-200';
  };

  return (
    // 🛡️ ضبط الهامش ml-64 للتناسق مع الـ Sidebar
    <div className="p-8 bg-gray-50 min-h-screen ml-64" dir="ltr">
      {/* 🧭 رأس الصفحة وأزرار التحكم */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-extrabold text-gray-800 tracking-tight">Order Management & Profits</h1>
          <p className="text-gray-500 mt-1 text-sm">Real-time Temu customer orders, net margins, and fulfillment.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3">
          {/* 🔄 زر المزامنة المباشرة */}
          <button 
            onClick={handleSync}
            disabled={isSyncing}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl text-sm font-bold shadow-sm hover:shadow transition-all flex items-center gap-2 disabled:opacity-50"
          >
            {isSyncing ? (
              <>
                <svg className="animate-spin h-4 w-4 text-white" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                Syncing Temu API...
              </>
            ) : (
              <><span>🔄</span> Sync Live Orders</>
            )}
          </button>

          {/* 🛡️ محول المتاجر */}
          <div className="flex items-center bg-gray-200/70 p-1 rounded-xl border border-gray-200">
            <button 
              onClick={() => setActiveStore('A')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                activeStore === 'A' ? 'bg-white shadow text-indigo-600' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              🛡️ Store A (Radar)
            </button>
            <button 
              onClick={() => setActiveStore('B')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                activeStore === 'B' ? 'bg-white shadow text-indigo-600' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              👑 Store B (VIP)
            </button>
          </div>
        </div>
      </div>

      {/* 📊 شريط الحصيلة المالية الفورية (Financial KPI Strip) */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
          <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">Orders Count</span>
          <span className="text-2xl font-black text-gray-800">{orders.length}</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
          <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">Gross Revenue</span>
          <span className="text-2xl font-black text-gray-900">${financials.totalGross.toFixed(2)}</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
          <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">Total Net Profit</span>
          <span className={`text-2xl font-black ${financials.totalNet >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
            ${financials.totalNet.toFixed(2)}
          </span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
          <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">Net Profit Margin</span>
          <span className="text-2xl font-black text-indigo-600">{financials.margin}%</span>
        </div>
      </div>

      {/* 🎛️ شريط البحث والجدول */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
        {/* Search Bar */}
        <div className="p-4 border-b border-gray-100 flex items-center justify-between gap-3 bg-gray-50/50">
          <div className="relative flex-1 max-w-md">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">🔍</span>
            <input 
              type="text" 
              placeholder="Search by Order ID, SKU, Title... (Press Enter)" 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-sm transition-all bg-white"
            />
          </div>

          {searchTerm && (
            <button 
              onClick={() => { setSearchTerm(''); fetchOrders(activeStore, ''); }}
              className="text-xs font-semibold text-gray-500 hover:text-gray-800 bg-gray-200/60 px-3 py-1.5 rounded-lg transition-colors"
            >
              Clear Filter
            </button>
          )}
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider border-b border-gray-200">
                <th className="p-4 font-semibold">Order Details</th>
                <th className="p-4 font-semibold">Product Info</th>
                <th className="p-4 font-semibold text-center">Qty</th>
                <th className="p-4 font-semibold">Financials</th>
                <th className="p-4 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={5} className="p-12 text-center text-gray-400 font-medium">
                    <div className="flex items-center justify-center gap-2">
                      <span className="animate-spin text-xl">⏳</span> Loading order records...
                    </div>
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-12 text-center text-gray-400 font-medium">
                    <div className="flex flex-col items-center gap-2">
                      <span className="text-3xl">{activeStore === 'A' ? '🛡️' : '👑'}</span>
                      <p>No orders found for Store {activeStore}.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                orders.map((order, idx) => {
                  const gross = parseFloat(String(order.gross_revenue || '0'));
                  const net = parseFloat(String(order.net_profit || '0'));

                  return (
                    <tr key={`${order.order_id}-${order.sku}-${idx}`} className="hover:bg-gray-50/70 transition-colors">
                      {/* تفاصيل الطلب */}
                      <td className="p-4 align-top">
                        <div className="font-mono text-sm font-bold text-gray-800">{order.order_id}</div>
                        <div className="text-xs text-gray-400 mt-1">
                          {order.order_date ? new Date(order.order_date).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : 'N/A'}
                        </div>
                      </td>
                      
                      {/* معلومات المنتج */}
                      <td className="p-4">
                        <div className="flex items-start gap-3 max-w-md">
                          <div className="w-12 h-12 rounded-xl overflow-hidden bg-gray-100 border border-gray-200 shrink-0 shadow-sm">
                            {order.image_url ? (
                              <img 
                                src={order.image_url} 
                                alt="Product" 
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover" 
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-lg">📦</div>
                            )}
                          </div>
                          <div className="flex flex-col">
                            <span className="text-sm font-semibold text-gray-800 line-clamp-2" title={order.title || 'Untitled'}>
                              {order.title || 'Product details unlinked'}
                            </span>
                            <span className="text-xs font-mono text-indigo-600 mt-0.5 font-bold">{order.sku}</span>
                          </div>
                        </div>
                      </td>

                      {/* الكمية */}
                      <td className="p-4 align-top text-center">
                        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-gray-100 text-xs font-bold text-gray-800">
                          {order.quantity}
                        </span>
                      </td>

                      {/* الحسابات المالية الحقيقية */}
                      <td className="p-4 align-top">
                        <div className="flex flex-col gap-1 w-32">
                          <div className="text-xs flex justify-between">
                            <span className="text-gray-400 font-medium">Gross:</span>
                            <span className="font-bold text-gray-800">${gross.toFixed(2)}</span>
                          </div>
                          <div className="text-xs flex justify-between border-t border-dashed border-gray-200 pt-1">
                            <span className="text-gray-400 font-medium">Net Profit:</span>
                            <span className={`font-black ${net >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                              ${net.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* حالة الطلبية */}
                      <td className="p-4 align-top">
                        <span className={`px-3 py-1 rounded-full text-[11px] font-bold border tracking-wide uppercase ${getStatusBadge(order.order_status)}`}>
                          {order.order_status}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}