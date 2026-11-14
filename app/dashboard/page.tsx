import Link from 'next/link';
import { getDashboardStats, getInventoryAlerts, getChartData, getTopProducts } from '@/lib/api';
import SalesChart from '@/components/SalesChart';
import CommandCenter from '@/components/CommandCenter';

interface TopProduct {
  sku: string;
  title: string;
  image_url?: string | null;
  total_profit: number | string;
  items_sold: number;
}

export default async function DashboardPage({ 
  searchParams 
}: { 
  searchParams: Promise<{ store?: string }> 
}) {
  const resolvedParams = await searchParams;
  const activeStore = resolvedParams?.store === 'A' ? 'A' : 'B';

  // 🚀 تنفيذ متوازي (Parallel Fetching) مع حماية ضد الانهيار الفردي
  const [statsRes, alertsRes, chartRes, topProdsRes] = await Promise.allSettled([
    getDashboardStats(activeStore),
    getInventoryAlerts(activeStore),
    getChartData(activeStore),
    getTopProducts(activeStore),
  ]);

  const stats = statsRes.status === 'fulfilled' ? statsRes.value : { grossRevenue: "0", netProfit: "0", refundCount: 0 };
  const inventoryAlerts = alertsRes.status === 'fulfilled' ? alertsRes.value : [];
  const chartData = chartRes.status === 'fulfilled' ? chartRes.value : [];
  const topProducts: TopProduct[] = topProdsRes.status === 'fulfilled' ? topProdsRes.value : [];

  return (
    <div className="p-8 min-h-screen ml-64 bg-gray-50" dir="ltr">
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-3xl font-bold text-gray-800">
          Dashboard Overview 
          <span className="text-sm ml-3 font-medium text-gray-400">
            (Viewing Store {activeStore})
          </span>
        </h1>
        
        <div className="flex items-center bg-gray-200/60 p-1 rounded-lg border border-gray-200">
          <Link 
            href="?store=A" 
            className={`px-5 py-2 rounded-md text-sm font-semibold transition-all ${
              activeStore === 'A' ? 'bg-white shadow text-indigo-600' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            🛡️ Store A (Radar)
          </Link>
          <Link 
            href="?store=B" 
            className={`px-5 py-2 rounded-md text-sm font-semibold transition-all ${
              activeStore === 'B' ? 'bg-white shadow-md text-indigo-600' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            👑 Store B (VIP)
          </Link>
        </div>
      </div>

      {/* 🚀 غرفة العمليات (التيرمينال) */}
      <CommandCenter activeStore={activeStore} />

      {/* 📊 الإحصائيات العلوية */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
        <DashboardCard title="Total Revenue" value={`$${stats.grossRevenue}`} color="text-indigo-600" />
        <DashboardCard title="Net Profit" value={`$${stats.netProfit}`} color="text-green-600" />
        <DashboardCard title="Total Refunds" value={stats.refundCount} color="text-red-600" />
        <DashboardCard title="Inventory Alerts" value={`${inventoryAlerts.length} Items`} color="text-orange-500" />
      </div>

      {/* 📈 قسم الرسوم البيانية والمنتجات الأكثر مبيعاً */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        
        {/* المنحنى البياني */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 lg:col-span-2 flex flex-col">
          <h2 className="text-xl font-semibold mb-4 text-gray-800">Net Profit (Last 7 Days)</h2>
          {chartData && chartData.length > 0 ? (
             <div className="flex-1 min-h-[300px]"><SalesChart data={chartData} /></div>
          ) : (
             <div className="flex-1 min-h-[300px] flex items-center justify-center text-gray-500 font-medium bg-gray-50 rounded-xl border border-dashed border-gray-200">
               No sales data available yet
             </div>
          )}
        </div>

        {/* 🔥 Top 5 Products */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col">
          <h2 className="text-xl font-semibold mb-4 text-gray-800">🔥 Top 5 Products</h2>
          {topProducts && topProducts.length > 0 ? (
            <div className="space-y-4 flex-1">
              {topProducts.map((prod, idx) => (
                <div key={prod.sku || idx} className="flex items-center gap-4 p-3 hover:bg-gray-50 rounded-xl border border-transparent hover:border-gray-100 transition-colors">
                  <div className="w-12 h-12 bg-gray-100 rounded-lg overflow-hidden shrink-0 border border-gray-200">
                    {prod.image_url ? (
                      <img 
                        src={prod.image_url} 
                        alt={prod.title || "Product"} 
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover" 
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xl">📦</div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-bold text-gray-800 truncate" title={prod.title}>
                      {prod.title || 'Untitled Product'}
                    </h4>
                    <p className="text-xs font-mono text-gray-400">{prod.sku}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-black text-green-600">
                      ${Number(prod.total_profit || 0).toFixed(2)}
                    </div>
                    <div className="text-xs font-medium text-gray-400">
                      {prod.items_sold} sold
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex-1 min-h-[300px] flex items-center justify-center text-gray-500 font-medium bg-gray-50 rounded-xl border border-dashed border-gray-200">
              No sales data yet
            </div>
          )}
        </div>
        
      </div>
    </div>
  );
}

function DashboardCard({ title, value, color }: { title: string, value: string | number, color: string }) {
  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
      <h3 className="text-gray-500 text-sm font-medium mb-3 uppercase tracking-wider">{title}</h3>
      <p className={`text-3xl font-bold tracking-tight ${color}`}>{value}</p>
    </div>
  );
}