"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function AddProductPage() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  
  // 🛡️ جمع بيانات الفورم كاملة ومطابقة لمعايير Temu
  const [formData, setFormData] = useState({
    title: '',
    sku: '',
    selling_price: '',
    stock_quantity: '99',
    image_url: '',
    description: '',
    store_type: 'B', // الافتراضي هو VIP (3.0x)
    source_sku: ''
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // 🛡️ فحص الزيرو ديفكت قبل الإرسال
    if (!formData.title.trim() || !formData.sku.trim() || !formData.selling_price) {
      alert("⚠️ Please fill in all required fields (Name, SKU, Price).");
      return;
    }

    if (formData.title.length > 78) {
      alert("⚠️ Title is too long! Must be 78 characters or fewer for Temu.");
      return;
    }

    if (!formData.description.trim() || formData.description.length < 25) {
      alert("⚠️ Description is too short! Customs Inspector requires at least 25 characters.");
      return;
    }

    setSaving(true);

    try {
      // إرسال البيانات المجهزة للباكيند
      const res = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: formData.title.trim(),
          sku: formData.sku.trim().toUpperCase().replace(/\s+/g, '-'),
          selling_price: Number(formData.selling_price),
          stock_quantity: Number(formData.stock_quantity || 0),
          image_url: formData.image_url.trim(),
          store_type: formData.store_type,
          source_sku: formData.source_sku.trim() || null,
          variants: [],
          product_details: {
            description: formData.description.trim(),
            clean_description: formData.description.trim(),
            specs: []
          }
        })
      });

      if (res.ok) {
        alert('✅ Product added successfully and verified for Temu!');
        router.push('/dashboard/products');
        router.refresh();
      } else {
        const errorData = await res.json();
        alert(`❌ Failed to add product: ${errorData.error || 'Server error'}`);
      }
    } catch (error) {
      console.error('Error adding product:', error);
      alert('❌ System error occurred while saving product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    // 🛡️ ضبط الهامش ml-64 للتناسق مع القائمة الجانبية
    <div className="p-8 bg-gray-50 min-h-screen ml-64" dir="ltr">
      <div className="mb-6 max-w-4xl mx-auto">
        <Link 
          href="/dashboard/products" 
          className="text-indigo-600 hover:text-indigo-800 text-sm font-semibold flex items-center gap-1 mb-3 transition-colors"
        >
          <span>←</span> Back to Inventory
        </Link>
        <h1 className="text-3xl font-extrabold text-gray-800 tracking-tight">Add New Product (Zero-Defect)</h1>
        <p className="text-sm text-gray-500 mt-1">Create an ERP product draft for review before any Temu or 1688 synchronization.</p>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8 max-w-4xl mx-auto">
        <form onSubmit={handleSave} className="space-y-6">
          
          {/* ── عنوان المنتج مع عداد حروف حي ── */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="text-sm font-bold text-gray-700">Product Title *</label>
              <span className={`text-xs font-mono font-bold ${formData.title.length > 78 ? 'text-red-500' : 'text-gray-400'}`}>
                {formData.title.length} / 78 chars
              </span>
            </div>
            <input 
              type="text" 
              required
              maxLength={80}
              value={formData.title}
              onChange={(e) => setFormData({...formData, title: e.target.value})}
              className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-sm transition-all" 
              placeholder="e.g. Professional Wireless Hair Clipper with LED Display" 
            />
            {formData.title.length > 78 && (
              <p className="text-xs text-red-500 mt-1">⚠️ Temu batch upload strictly limits titles to 78 characters.</p>
            )}
          </div>

          {/* ── السعر، الـ SKU، والكمية ── */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-2">SKU *</label>
              <input 
                type="text" 
                required
                value={formData.sku}
                onChange={(e) => setFormData({...formData, sku: e.target.value.toUpperCase()})}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-mono text-sm uppercase" 
                placeholder="e.g. VIP-CLIPPER-01" 
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-2">Selling Price (USD) *</label>
              <input 
                type="number" 
                step="0.01" 
                required
                value={formData.selling_price}
                onChange={(e) => setFormData({...formData, selling_price: e.target.value})}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-gray-900" 
                placeholder="0.00" 
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-2">Initial Stock</label>
              <input 
                type="number" 
                value={formData.stock_quantity}
                onChange={(e) => setFormData({...formData, stock_quantity: e.target.value})}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-gray-900" 
                placeholder="99" 
              />
            </div>
          </div>

          {/* ── رابط الصورة مع المعاينة ── */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Main Image URL</label>
            <div className="flex gap-4 items-start">
              <input 
                type="url" 
                value={formData.image_url}
                onChange={(e) => setFormData({...formData, image_url: e.target.value})}
                className="flex-1 px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-sm font-mono text-gray-600" 
                placeholder="https://cbu01.alicdn.com/... or image link" 
              />
              <div className="w-16 h-16 rounded-xl border border-gray-200 bg-gray-50 overflow-hidden shrink-0 flex items-center justify-center">
                {formData.image_url ? (
                  <img 
                    src={formData.image_url} 
                    alt="Preview" 
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover" 
                    onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                  />
                ) : (
                  <span className="text-gray-400 text-xs">No Img</span>
                )}
              </div>
            </div>
          </div>

          {/* ── الوصف التسويقي (إجباري لفحص الجمارك) ── */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="text-sm font-bold text-gray-700">Product Description *</label>
              <span className="text-xs text-gray-400">Min 25 chars (Required by Customs Inspector)</span>
            </div>
            <textarea 
              rows={4}
              required
              value={formData.description}
              onChange={(e) => setFormData({...formData, description: e.target.value})}
              className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
              placeholder="Write 2 persuasive selling paragraphs highlighting product benefits and features..."
            />
          </div>

          {/* ── إعدادات المتجر (المعمارية المزدوجة) ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-6 border-t border-gray-100">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-2">Strategy & Store (A/B)</label>
              <select
                value={formData.store_type}
                onChange={(e) => setFormData({...formData, store_type: e.target.value})}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-gray-800 bg-white text-sm font-medium"
              >
                <option value="B">👑 Store B (VIP / 3.0x Multiplier)</option>
                <option value="A">🛡️ Store A (Radar / Dropshipping)</option>
              </select>
              <p className="text-xs text-gray-400 mt-1">Assign product to either High-Margin VIP or Radar dropship.</p>
            </div>
            
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-2">1688 Source SKU (Optional)</label>
              <input
                type="text"
                value={formData.source_sku}
                onChange={(e) => setFormData({...formData, source_sku: e.target.value.toUpperCase()})}
                placeholder="e.g. 1688-6892019"
                className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-mono text-sm text-gray-800"
              />
              <p className="text-xs text-gray-400 mt-1">Link to supplier offer ID for rapid re-ordering.</p>
            </div>
          </div>

          {/* ── أزرار الحفظ والإلغاء ── */}
          <div className="pt-6 border-t border-gray-100 flex justify-end gap-3">
            <Link 
              href="/dashboard/products" 
              className="px-6 py-2.5 text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl font-semibold text-sm transition-colors"
            >
              Cancel
            </Link>
            <button 
              type="submit" 
              disabled={saving || formData.title.length > 78}
              className="px-8 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm shadow-sm hover:shadow transition-all disabled:opacity-50 flex items-center gap-2"
            >
              {saving ? 'Validating & Saving...' : 'Save Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}