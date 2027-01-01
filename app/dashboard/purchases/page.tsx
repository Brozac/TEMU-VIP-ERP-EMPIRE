import { getPurchaseOrders } from '@/lib/api';
import Link from 'next/link';

// 🛡️ إجبار Next.js على جلب أحدث أوامر الشراء حياً من PostgreSQL
export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface PurchaseOrder {
  id: string;
  sku: string;
  name: string;
  quantity: number;
  total_cost: number | string;
  status: string;
  date: string;
}

export default async function PurchasesPage() {
  let orders: PurchaseOrder[] = [];

  try {
    const rawOrders = await getPurchaseOrders();
    orders = Array.isArray(rawOrders) ? rawOrders : [];
  } catch (error) {
    console.error("❌ Failed to fetch purchase orders:", error);
  }

  // 📊 حساب الحصيلة الاستراتيجية للمشتريات
  const totalCost = orders.reduce((sum, o) => sum + (Number(o.total_cost) || 0), 0);
  const totalUnits = orders.reduce((sum, o) => sum + (Number(o.quantity) || 0), 0);
  const activeOrders = orders.filter(o => !['Received', 'Available', 'Cancelled'].includes(o.status)).length;

  // 🎨 دالة تلوين الحالات وفق بروتوكول الصين (QC & Sourcing)
  const getStatusBadge = (status: string = '') => {
    const s = status.toLowerCase();
    if (s.includes('draft') || s.includes('jit - buy now')) {
      return 'bg-amber-100 text-amber-900 border-amber-300';
    }
    if (s.includes('received') || s.includes('available')) {
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    }
    if (s.includes('inspection') || s.includes('qc')) {
      return 'bg-amber-100 text-amber-800 border-amber-200';
    }
    if (s.includes('shipped') || s.includes('transit')) {
      return 'bg-purple-100 text-purple-800 border-purple-200';
    }
    if (s.includes('order') || s.includes('paid')) {
      return 'bg-blue-100 text-blue-800 border-blue-200';
    }
    if (s.includes('cancel')) {
      return 'bg-rose-100 text-rose-800 border-rose-200';
    }
    return 'bg-gray-100 text-gray-700 border-gray-200';
  };

  return (
    // 🛡️ ضبط الهامش ml-64 للتناسق التام مع القائمة الجانبية
    <div className="p-8 bg-gray-50 min-h-screen ml-64" dir="ltr">
      {/* 🧭 رأس الصفحة وأزرار الإجراءات */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-extrabold text-gray-800 tracking-tight">
            Purchase Orders (China Sourcing)
          </h1>
          <p className="text-gray-500 mt-1 text-sm">
            Track 1688 factory orders, quality inspection, and warehouse stock injection.
          </p>
        </div>
        
        <Link 
          href="/dashboard/purchases/new" 
          className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl font-bold transition-all shadow-sm hover:shadow flex items-center gap-2 text-sm"
        >
          <span>+</span> Create New PO
        </Link>
      </div>

      {/* 📊 شريط رأس المال وسلسلة التوريد (Supply Chain Financial KPIs) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-6">
        <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm">
          <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">
            Total Capital Ingested (USD)
          </span>
          <span className="text-2xl font-black text-gray-900">
            ${totalCost.toFixed(2)}
          </span>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm">
          <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">
            Total Units in Pipeline
          </span>
          <span className="text-2xl font-black text-indigo-600">
            {totalUnits.toLocaleString()} units
          </span>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm">
          <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">
            Active Factory Orders (In Progress)
          </span>
          <span className="text-2xl font-black text-amber-600">
            {activeOrders} POs
          </span>
        </div>
      </div>

      {/* 📋 جدول أوامر الشراء */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-gray-50/80 text-gray-600 font-semibold text-xs uppercase tracking-wider border-b border-gray-200">
              <tr>
                <th className="px-6 py-4">PO Number</th>
                <th className="px-6 py-4">Product Info</th>
                <th className="px-6 py-4">Order Date</th>
                <th className="px-6 py-4">Quantity</th>
                <th className="px-6 py-4">Total Cost</th>
                <th className="px-6 py-4">Tracking Status</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-16 text-center text-gray-400">
                    <div className="flex flex-col items-center gap-2">
                      <span className="text-4xl">📦</span>
                      <p className="text-base font-medium text-gray-600">No purchase orders found.</p>
                      <p className="text-xs text-gray-400">Create a new PO to start tracking inventory from China.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                orders.map((order) => {
                  const cost = Number(order.total_cost || 0).toFixed(2);

                  return (
                    <tr key={order.id} className="hover:bg-gray-50/60 transition-colors">
                      {/* رقم الـ PO */}
                      <td className="px-6 py-4 font-mono font-bold text-gray-900">
                        {order.id}
                      </td>

                      {/* معلومات السلعة */}
                      <td className="px-6 py-4">
                        <div className="text-sm font-semibold text-gray-800 line-clamp-1 max-w-xs" title={order.name}>
                          {order.name || 'Untitled Item'}
                        </div>
                        <div className="text-xs font-mono text-indigo-600 font-bold mt-0.5">
                          {order.sku}
                        </div>
                      </td>

                      {/* تاريخ الطلب */}
                      <td className="px-6 py-4 text-xs text-gray-500 font-medium">
                        {order.date || 'N/A'}
                      </td>

                      {/* الكمية */}
                      <td className="px-6 py-4 font-bold text-gray-800">
                        {order.quantity} <span className="text-xs font-normal text-gray-500">pcs</span>
                      </td>

                      {/* التكلفة الإجمالية */}
                      <td className="px-6 py-4 font-black text-gray-900">
                        ${cost}
                      </td>

                      {/* حالة التتبع مع الصين */}
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${getStatusBadge(order.status)}`}>
                          {order.status}
                        </span>
                      </td>

                      {/* الإجراءات */}
                      <td className="px-6 py-4 text-right">
                        <Link 
                          href={`/dashboard/purchases/edit/${order.id}`} 
                          className="text-indigo-600 hover:text-indigo-900 font-bold text-xs bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1.5 rounded-lg transition-colors inline-block"
                        >
                          Update Status
                        </Link>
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