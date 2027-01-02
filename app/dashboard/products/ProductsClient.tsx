'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';

interface Product {
  sku: string;
  title: string;
  image_url?: string;
  selling_price?: number | string;
  current_price?: number | string;
  stock_quantity?: number;
  stock?: number;
  total_sold?: number;
  store_type?: string;
  source_sku?: string;
  supplier_name?: string | null;
  variants?: any;
  temu_goods_id?: string;
  temu_sync_required?: boolean;
}

export default function ProductsClient({ products = [] }: { products: Product[] }) {
  const [activeStore, setActiveStore] = useState<'A' | 'B'>('B');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  // 🛡️ دالة مساعدة لفك الـ Variants بأمان لتفادي الشاشة البيضاء
  const parseVariants = (variantsData: any): any[] => {
    if (!variantsData) return [];
    if (Array.isArray(variantsData)) return variantsData;
    if (typeof variantsData === 'string') {
      try {
        const parsed = JSON.parse(variantsData);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  };

  // 🔍 الفلترة التفاعلية المزدوجة (المتجر + نص البحث)
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      // 1. فلتر المتجر
      const matchesStore = (p.store_type || 'B').toUpperCase() === activeStore;
      if (!matchesStore) return false;

      // 2. فلتر البحث (بالـ SKU أو العنوان أو الكود الصيني)
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const matchSku = p.sku?.toLowerCase().includes(q);
      const matchTitle = p.title?.toLowerCase().includes(q);
      const matchSource = p.source_sku?.toLowerCase().includes(q);

      return matchSku || matchTitle || matchSource;
    });
  }, [products, activeStore, searchQuery]);

  // 📄 تقسيم الصفحات (Pagination)
  const totalPages = Math.ceil(filteredProducts.length / itemsPerPage) || 1;
  const paginatedProducts = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredProducts.slice(start, start + itemsPerPage);
  }, [filteredProducts, currentPage]);

  // 🗑️ دالة الحذف السريع من الواجهة والداتابيز
  const handleDelete = async (sku: string) => {
    if (!confirm(`⚠️ Are you sure you want to delete product [${sku}]?`)) return;

    try {
      const res = await fetch(`/api/products/${sku}`, { method: 'DELETE' });
      if (res.ok) {
        window.location.reload(); // تحديث الصفحة لرؤية النتيجة
      } else {
        alert('Failed to delete product.');
      }
    } catch (err) {
      alert('Network error while deleting product.');
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden mt-6">
      {/* 🎛️ شريط التحكم، البحث، والتبديل */}
      <div className="p-5 border-b border-gray-100 flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="flex gap-3 flex-1 w-full">
          <div className="relative flex-1 max-w-md">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
              🔍
            </span>
            <input 
              type="text" 
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1); // إعادة الترقيم للصفحة الأولى عند البحث
              }}
              placeholder="Search by SKU, Title, or 1688 Source..." 
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm transition-all"
            />
          </div>
          {searchQuery && (
            <button 
              onClick={() => setSearchQuery('')}
              className="px-3 py-2 text-xs font-semibold text-gray-500 hover:text-gray-700 bg-gray-100 rounded-lg"
            >
              Clear
            </button>
          )}
        </div>

        {/* 🔄 أزرار التبديل الفوري بين المتاجر */}
        <div className="flex items-center bg-gray-100 p-1 rounded-xl border border-gray-200 shrink-0">
          <button
            onClick={() => { setActiveStore('A'); setCurrentPage(1); }}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${
              activeStore === 'A' 
                ? 'bg-white shadow text-indigo-600' 
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            🛡️ Store A (Radar)
          </button>
          
          <button
            onClick={() => { setActiveStore('B'); setCurrentPage(1); }}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${
              activeStore === 'B' 
                ? 'bg-white shadow text-indigo-600' 
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            👑 Store B (VIP 3.0x)
          </button>
        </div>
      </div>

      {/* 📊 جدول المنتجات */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead className="bg-gray-50/80 text-gray-600 font-semibold text-xs uppercase tracking-wider border-b border-gray-200">
            <tr>
              <th className="px-6 py-4">Product</th>
              <th className="px-6 py-4">SKU / Source</th>
              <th className="px-6 py-4">Variants</th>
              <th className="px-6 py-4">Selling Price</th>
              <th className="px-6 py-4">Stock</th>
              <th className="px-6 py-4">Sold</th>
              <th className="px-6 py-4">Temu Status</th>
              <th className="px-6 py-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 text-sm">
            {paginatedProducts.length > 0 ? (
              paginatedProducts.map((product) => {
                const variantsList = parseVariants(product.variants);
                const currentStock = product.stock_quantity ?? product.stock ?? 0;
                const price = Number(product.selling_price ?? product.current_price ?? 0).toFixed(2);

                return (
                  <tr key={product.sku} className="hover:bg-gray-50/60 transition-colors group">
                    {/* الصورة والعنوان */}
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-14 h-14 rounded-xl overflow-hidden bg-gray-100 border border-gray-200 shrink-0 shadow-sm">
                          {product.image_url ? (
                            <img 
                              src={product.image_url} 
                              alt={product.title} 
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover" 
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-xl">📦</div>
                          )}
                        </div>
                        <span className="font-semibold text-gray-800 line-clamp-2 max-w-xs" title={product.title}>
                          {product.title}
                        </span>
                      </div>
                    </td>

                    {/* الـ SKU والـ Source */}
                    <td className="px-6 py-4 font-mono text-xs text-gray-600">
                      <div className="font-bold text-gray-800">{product.sku}</div>
                      <div className={`text-[10px] mt-0.5 ${product.supplier_name ? 'text-emerald-600' : 'text-amber-600'}`} dir="auto">
                        🏭 {product.supplier_name || 'بلا مورّد'}
                      </div>
                      {product.source_sku && (
                        <div className="text-[10px] text-indigo-500 mt-0.5" title="Source SKU from 1688">
                          Src: {product.source_sku}
                        </div>
                      )}
                    </td>

                    {/* المتغيرات المحمية ضد الكراش */}
                    <td className="px-6 py-4">
                      {variantsList.length > 0 ? (
                        <div className="flex flex-col gap-1 max-w-[200px] max-h-24 overflow-y-auto pr-1 text-xs">
                          <span className="font-bold text-indigo-600 text-[10px] uppercase">
                            {variantsList.length} Options:
                          </span>
                          {variantsList.map((v: any, i: number) => (
                            <div key={i} className="bg-gray-100/70 border border-gray-200 px-2 py-1 rounded flex justify-between gap-2">
                              <span className="truncate text-gray-700" title={v.name}>{v.name}</span>
                              <span className="font-bold text-gray-900">${Number(v.priceUSD || price).toFixed(2)}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400 italic">Standard</span>
                      )}
                    </td>

                    {/* السعر */}
                    <td className="px-6 py-4 font-bold text-gray-900">
                      ${price}
                    </td>

                    {/* المخزون */}
                    <td className="px-6 py-4">
                      {currentStock < 10 ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                          {currentStock} (Low)
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {currentStock} in stock
                        </span>
                      )}
                    </td>

                    {/* المبيعات */}
                    <td className="px-6 py-4 font-semibold text-gray-600">
                      {product.total_sold || 0}
                    </td>

                    {/* حالة المزامنة مع تيمو */}
                    <td className="px-6 py-4">
                      {product.temu_goods_id ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-green-100 text-green-800 border border-green-200">
                          ● Live on Temu
                        </span>
                      ) : product.temu_sync_required ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                          ⏳ Queued Sync
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-gray-100 text-gray-600">
                          Draft
                        </span>
                      )}
                    </td>

                    {/* العمليات */}
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-3">
                        <Link 
                          href={`/dashboard/products/edit/${product.sku}`} 
                          className="text-indigo-600 hover:text-indigo-900 font-semibold hover:underline"
                        >
                          Edit
                        </Link>
                        <button
                          onClick={() => handleDelete(product.sku)}
                          className="text-red-500 hover:text-red-700 font-semibold hover:underline text-xs"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={8} className="px-6 py-16 text-center text-gray-400">
                  <div className="flex flex-col items-center gap-2">
                    <span className="text-4xl">{activeStore === 'A' ? '🛡️' : '👑'}</span>
                    <p className="text-base font-medium text-gray-600">No products found for Store {activeStore}.</p>
                    {searchQuery && <p className="text-xs text-gray-400">Try adjusting your search terms.</p>}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      
      {/* 📑 الترقيم النشط والفعال (Active Pagination) */}
      <div className="px-6 py-4 border-t border-gray-100 flex flex-col sm:flex-row justify-between items-center gap-3 bg-gray-50/50 text-sm text-gray-600">
        <span>
          Showing <span className="font-semibold text-gray-800">{filteredProducts.length > 0 ? (currentPage - 1) * itemsPerPage + 1 : 0}</span> to <span className="font-semibold text-gray-800">{Math.min(currentPage * itemsPerPage, filteredProducts.length)}</span> of <span className="font-semibold text-gray-800">{filteredProducts.length}</span> products
        </span>

        <div className="flex items-center gap-2">
          <button 
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="px-3.5 py-1.5 border border-gray-300 rounded-lg bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-xs font-semibold shadow-sm"
          >
            Previous
          </button>
          <span className="text-xs font-bold text-gray-700 px-2">
            Page {currentPage} of {totalPages}
          </span>
          <button 
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            disabled={currentPage >= totalPages}
            className="px-3.5 py-1.5 border border-gray-300 rounded-lg bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-xs font-semibold shadow-sm"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}