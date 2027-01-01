import Link from 'next/link';
import { getProductsList } from '@/lib/api';
import Import1688Form from '@/components/Import1688Form';
import ProductsClient from './ProductsClient';

// 🛡️ إجبار Next.js على جلب أحدث المنتجات مباشرة من الداتابيز في كل زيارة (Zero Cache)
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function ProductsPage() {
  let products: Awaited<ReturnType<typeof getProductsList>> = [];

  try {
    // جلب المنتجات المجهزة من PostgreSQL (خادم سريع ومحمي)
    products = await getProductsList();
  } catch (error) {
    console.error("❌ Failed to fetch live products list:", error);
  }

  return (
    // 🛡️ ضبطنا الهامش ml-64 ليتطابق مع القائمة الجانبية للداشبورد
    <div className="p-8 bg-gray-50 min-h-screen ml-64" dir="ltr">
      {/* 🧭 رأس الصفحة والأزرار التكتيكية */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-extrabold text-gray-800 tracking-tight">
            Inventory & Products Catalog
          </h1>
          <p className="text-gray-500 mt-1 text-sm">
            Live catalog syncing with 1688 Sourcing and Temu Global Stores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Export current ERP catalog for mapping to Temu's active seller template. */}
          <a 
            href="/api/export-temu?store=B" 
            download
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl font-bold transition-all shadow-sm hover:shadow flex items-center gap-2 text-sm"
            title="Download an ERP catalog CSV for review and mapping to Temu's current official template"
          >
            <span>📥</span> Export Store B CSV (VIP)
          </a>
          <a
            href="/api/export-temu?store=A"
            download
            className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl font-bold transition-all shadow-sm hover:shadow flex items-center gap-2 text-sm"
            title="Download an ERP catalog CSV for review and mapping to Temu's current official template"
          >
            <span>📥</span> Export Store A CSV (Radar)
          </a>

          {/* ➕ زر إضافة منتج يدوي */}
          <Link 
            href="/dashboard/products/new" 
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl font-bold transition-all shadow-sm hover:shadow flex items-center gap-2 text-sm"
          >
            <span>+</span> Add Product
          </Link>
        </div>
      </div>
      
      {/* 🎯 مكون استيراد الروابط السريع من 1688 */}
      <div className="mb-6">
        <Import1688Form />
      </div>

      {/* 📊 الكومبوننت التفاعلي المحصن للجدول والفلترة */}
      <ProductsClient products={products} />
      
    </div>
  );
}