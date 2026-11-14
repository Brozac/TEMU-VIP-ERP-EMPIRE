"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';

interface Variant {
  name: string;
  priceUSD: number | string;
  stock: number | string;
}

interface ProductDetails {
  description?: string;
  clean_description?: string;
  specs?: Array<{ label: string; value: string }>;
  images?: string[];
}

interface Product {
  sku: string;
  title: string;
  selling_price: number | string;
  stock_quantity: number | string;
  image_url?: string;
  store_type?: string;
  source_sku?: string;
  variants?: Variant[];
  product_details?: ProductDetails;
}

export default function EditProductForm({ initialProduct }: { initialProduct: Product }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  
  // فك الوصف الحالي بأمان
  const initialDetails = initialProduct.product_details || {};
  const currentDesc = initialDetails.clean_description || initialDetails.description || '';

  const [product, setProduct] = useState({
    ...initialProduct,
    variants: Array.isArray(initialProduct.variants) ? initialProduct.variants : [],
    description: currentDesc
  });

  // 🛡️ تعديل حقول المتغيرات
  const handleVariantChange = (index: number, field: keyof Variant, value: string | number) => {
    const updatedVariants = [...product.variants];
    updatedVariants[index] = { ...updatedVariants[index], [field]: value };
    setProduct({ ...product, variants: updatedVariants });
  };

  // ➕ إضافة خيار جديد (Add Variant)
  const handleAddVariant = () => {
    const newVariant: Variant = {
      name: `Option ${product.variants.length + 1}`,
      priceUSD: product.selling_price || 10.0,
      stock: 99
    };
    setProduct({ ...product, variants: [...product.variants, newVariant] });
  };

  // 🗑️ حذف خيار محدد
  const handleRemoveVariant = (index: number) => {
    const updated = product.variants.filter((_, i) => i !== index);
    setProduct({ ...product, variants: updated });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    if (product.title.length > 78) {
      alert("⚠️ Title is too long! Must be 78 characters or fewer for Temu.");
      return;
    }

    setSaving(true);

    try {
      // 🛡️ تجهيز الـ Payload الكامل لضمان تحديث الـ Database والـ Sync مع Temu
      const res = await fetch(`/api/products/${product.sku}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: product.title.trim(),
          selling_price: Number(product.selling_price),
          stock_quantity: Number(product.stock_quantity),
          store_type: (product.store_type || 'B').toUpperCase(),
          source_sku: product.source_sku?.trim() || null,
          variants: product.variants.map(v => ({
            name: String(v.name).trim(),
            priceUSD: Number(v.priceUSD),
            stock: Number(v.stock)
          })),
          product_details: {
            ...initialDetails,
            description: product.description.trim(),
            clean_description: product.description.trim()
          }
        })
      });

      if (res.ok) {
        alert('✅ Product updated successfully! Temu sync flagged.');
        router.push('/dashboard/products');
        router.refresh();
      } else {
        const err = await res.json();
        alert(`❌ Failed to update product: ${err.error || 'Server error'}`);
      }
    } catch (error) {
      console.error(error);
      alert('❌ System network error.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* ── البطاقة العلوية: معلومات المنتج الأساسية ── */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 flex flex-col md:flex-row gap-6">
        {/* الصورة مع المعاينة الحية */}
        <div className="w-44 h-44 shrink-0 bg-gray-50 rounded-xl border border-gray-200 overflow-hidden flex items-center justify-center relative shadow-sm">
          {product.image_url ? (
            <img 
              src={product.image_url} 
              alt={product.title} 
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover" 
            />
          ) : (
            <span className="text-gray-400 text-xs font-semibold">No Image</span>
          )}
          <span className="absolute bottom-2 left-2 bg-black/60 text-white text-[10px] font-mono px-2 py-0.5 rounded backdrop-blur-sm">
            {product.sku}
          </span>
        </div>
        
        <div className="flex-1 space-y-4">
          {/* عنوان السلعة مع عداد الـ 78 حرف */}
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="text-sm font-bold text-gray-700">Product Title (SEO Title)</label>
              <span className={`text-xs font-mono font-bold ${product.title.length > 78 ? 'text-red-500' : 'text-gray-400'}`}>
                {product.title.length} / 78 chars
              </span>
            </div>
            <textarea 
              rows={2}
              required
              maxLength={80}
              value={product.title}
              onChange={(e) => setProduct({...product, title: e.target.value})}
              className="w-full px-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-gray-800 text-sm font-medium transition-all"
            />
          </div>
          
          {/* السعر والكمية */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Base Selling Price (USD) *</label>
              <input 
                type="number" 
                step="0.01"
                required
                value={product.selling_price}
                onChange={(e) => setProduct({...product, selling_price: e.target.value})}
                className="w-full px-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-gray-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Available Stock Qty</label>
              <input 
                type="number"
                value={product.stock_quantity}
                onChange={(e) => setProduct({...product, stock_quantity: e.target.value})}
                className="w-full px-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-gray-900 text-sm"
              />
            </div>
          </div>

          {/* إعدادات المتجر والربط مع 1688 */}
          <div className="grid grid-cols-2 gap-4 pt-4 border-t border-gray-100">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Assigned Store</label>
              <select
                value={product.store_type || 'B'}
                onChange={(e) => setProduct({...product, store_type: e.target.value})}
                className="w-full px-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-gray-800 bg-white text-sm font-medium"
              >
                <option value="B">👑 Store B (VIP 3.0x Multiplier)</option>
                <option value="A">🛡️ Store A (Radar Dropship)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">1688 Source SKU</label>
              <input
                type="text"
                value={product.source_sku || ''}
                onChange={(e) => setProduct({...product, source_sku: e.target.value.toUpperCase()})}
                placeholder="e.g. 1688-682910"
                className="w-full px-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-gray-800 font-mono text-sm uppercase"
              />
            </div>
          </div>
        </div>
      </div>

      {/* ── البطاقة الثانية: الوصف التسويقي (AI Copywriting) ── */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200">
        <div className="flex justify-between items-center mb-2">
          <h2 className="text-base font-bold text-gray-800 flex items-center gap-2">
            <span>📝</span> Marketing Description (AI Refined)
          </h2>
          <span className="text-xs text-gray-400">Essential for Temu Quality Score</span>
        </div>
        <textarea 
          rows={5}
          value={product.description}
          onChange={(e) => setProduct({...product, description: e.target.value})}
          className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-sm text-gray-700 leading-relaxed"
          placeholder="Product description paragraphs..."
        />
      </div>

      {/* ── البطاقة الثالثة: إدارة المتغيرات (Variants Manager) ── */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200">
        <div className="flex justify-between items-center mb-4">
          <div>
            <h2 className="text-base font-bold text-gray-800 flex items-center gap-2">
              <span>🗂️</span> Manage Product Variants ({product.variants.length})
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">Edit sizes, colors, and SKU-level prices.</p>
          </div>
          <button 
            type="button" 
            onClick={handleAddVariant}
            className="px-3.5 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5"
          >
            <span>+</span> Add Variant
          </button>
        </div>
        
        {product.variants.length > 0 ? (
          <div className="space-y-3">
            {product.variants.map((variant, index) => (
              <div key={index} className="flex items-center gap-3 bg-gray-50/80 p-3 rounded-xl border border-gray-200">
                <div className="flex-1">
                  <label className="block text-[10px] font-bold text-gray-500 mb-1 uppercase tracking-wider">Option Name</label>
                  <input 
                    type="text" 
                    value={variant.name}
                    onChange={(e) => handleVariantChange(index, 'name', e.target.value)}
                    className="w-full px-3 py-1.5 border border-gray-300 rounded-lg bg-white text-sm font-medium outline-none focus:border-indigo-500"
                    placeholder="e.g. Red / XL"
                  />
                </div>
                <div className="w-32">
                  <label className="block text-[10px] font-bold text-gray-500 mb-1 uppercase tracking-wider">Price (USD)</label>
                  <input 
                    type="number" 
                    step="0.01"
                    value={variant.priceUSD}
                    onChange={(e) => handleVariantChange(index, 'priceUSD', e.target.value)}
                    className="w-full px-3 py-1.5 border border-gray-300 rounded-lg bg-white text-sm font-bold outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="w-28">
                  <label className="block text-[10px] font-bold text-gray-500 mb-1 uppercase tracking-wider">Stock Qty</label>
                  <input 
                    type="number"
                    value={variant.stock}
                    onChange={(e) => handleVariantChange(index, 'stock', e.target.value)}
                    className="w-full px-3 py-1.5 border border-gray-300 rounded-lg bg-white text-sm font-bold outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="pt-4">
                  <button
                    type="button"
                    onClick={() => handleRemoveVariant(index)}
                    className="p-2 text-gray-400 hover:text-red-500 transition-colors"
                    title="Delete Variant"
                  >
                    🗑️
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-6 bg-gray-50 rounded-xl text-center text-sm text-gray-400 border border-dashed border-gray-200">
            No variants configured. Click "+ Add Variant" to set up sizes or colors.
          </div>
        )}
      </div>

      {/* ── شريط الإجراءات السفلي ── */}
      <div className="flex justify-end gap-3 pt-2">
        <button 
          type="button" 
          onClick={() => router.push('/dashboard/products')}
          className="px-6 py-2.5 rounded-xl font-semibold border border-gray-300 text-gray-700 hover:bg-gray-100 transition-colors text-sm"
        >
          Cancel
        </button>
        <button 
          type="submit" 
          disabled={saving || product.title.length > 78}
          className="bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-2.5 rounded-xl font-bold text-sm shadow-sm hover:shadow transition-all flex items-center gap-2 disabled:opacity-50"
        >
          {saving ? 'Saving & Queuing Sync...' : 'Save Changes'}
        </button>
      </div>
    </form>
  );
}