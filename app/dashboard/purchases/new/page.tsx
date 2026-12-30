'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function CreatePOPage() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [exchangeRate, setExchangeRate] = useState(7.2);

  const [formData, setFormData] = useState({
    po_number: '',
    sku: '',
    quantity: '100',
    unit_cost_rmb: '',
    unit_cost_usd: '',
    supplier_name: '1688 Factory Supplier',
    status: 'ORDERED'
  });

  useEffect(() => {
    let active = true;
    fetch('/api/settings')
      .then((response) => response.ok ? response.json() : null)
      .then((settings) => {
        const rate = Number(settings?.exchangeRate);
        if (active && Number.isFinite(rate) && rate > 0) setExchangeRate(rate);
      })
      .catch((error) => console.error('Failed to load currency settings:', error));
    return () => {
      active = false;
    };
  }, []);

  const generatePoNumber = () => {
    const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
    const randomPart = crypto.randomUUID().slice(0, 8).toUpperCase();
    setFormData((previous) => ({ ...previous, po_number: `PO-${datePart}-${randomPart}` }));
  };

  // 🔄 حساب السعر بالدولار تلقائياً عند كتابة السعر باليوان RMB
  const handleRmbChange = (val: string) => {
    const rmb = parseFloat(val);
    const usd = (!isNaN(rmb) && rmb > 0) ? (rmb / exchangeRate).toFixed(2) : '';
    setFormData(prev => ({
      ...prev,
      unit_cost_rmb: val,
      unit_cost_usd: usd
    }));
  };

  // حساب التكلفة الإجمالية الحية
  const totalCostUSD = (Number(formData.quantity || 0) * Number(formData.unit_cost_usd || 0)).toFixed(2);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.po_number.trim() || !formData.sku.trim() || !formData.unit_cost_usd) {
      alert("⚠️ Please fill in PO Number, SKU, and Unit Cost.");
      return;
    }

    setSaving(true);

    try {
      const payload = {
        po_number: formData.po_number.trim().toUpperCase(),
        sku: formData.sku.trim().toUpperCase(),
        quantity: parseInt(formData.quantity || '0', 10),
        unit_cost: parseFloat(formData.unit_cost_usd),
        total_cost: parseFloat(totalCostUSD),
        supplier_name: formData.supplier_name.trim(),
        status: formData.status
      };

      const res = await fetch('/api/purchases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        alert(`✅ Purchase Order [${formData.po_number}] created successfully!`);
        router.push('/dashboard/purchases');
        router.refresh();
      } else {
        const errorData = await res.json().catch(() => ({}));
        alert(`❌ Failed to create PO: ${errorData.error || 'Server error'}`);
      }
    } catch (error) {
      console.error(error);
      alert('❌ System network error.');
    } finally {
      setSaving(false);
    }
  };

  return (
    // 🛡️ ضبط الهامش ml-64 للتناسق مع الـ Sidebar
    <div className="p-8 bg-gray-50 min-h-screen ml-64" dir="ltr">
      <div className="max-w-3xl mx-auto">
        <div className="mb-6">
          <Link 
            href="/dashboard/purchases" 
            className="text-indigo-600 hover:text-indigo-800 text-sm font-semibold flex items-center gap-1 mb-3 transition-colors"
          >
            <span>←</span> Back to Purchases
          </Link>
          <h1 className="text-3xl font-extrabold text-gray-800 tracking-tight">Record Factory Purchase (1688)</h1>
          <p className="text-gray-500 mt-1 text-sm">Create a purchase invoice from China suppliers to track stock & capital deployment.</p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* ── رقم الـ PO و SKU السلعة ── */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <label htmlFor="po-number" className="text-xs font-bold uppercase tracking-wider text-gray-700">PO Number *</label>
                  <button type="button" onClick={generatePoNumber} className="text-xs font-semibold text-indigo-600 hover:text-indigo-800">
                    Generate number
                  </button>
                </div>
                <input
                  id="po-number"
                  type="text"
                  required
                  value={formData.po_number}
                  onChange={(e) => setFormData({...formData, po_number: e.target.value.toUpperCase()})}
                  className="w-full rounded-xl border border-gray-300 px-4 py-2.5 font-mono text-sm font-bold uppercase text-gray-900 outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Generate or enter a PO number"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-2 uppercase tracking-wider">Product SKU *</label>
                <input 
                  type="text" 
                  required
                  value={formData.sku}
                  onChange={(e) => setFormData({...formData, sku: e.target.value.toUpperCase()})}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-mono text-sm uppercase text-gray-800" 
                  placeholder="e.g. VIP-CLIPPER-01" 
                />
              </div>
            </div>
            
            {/* ── الكمية والتكلفة باليوان والدولار ── */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-2 uppercase tracking-wider">Quantity (Units) *</label>
                <input 
                  type="number" 
                  required
                  min="1"
                  value={formData.quantity}
                  onChange={(e) => setFormData({...formData, quantity: e.target.value})}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-gray-900 text-sm" 
                  placeholder="100" 
                />
              </div>

              {/* حقل اليوان الصيني */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="text-xs font-bold text-gray-700 uppercase tracking-wider">Unit Cost (¥ RMB)</label>
                  <span className="text-[10px] text-gray-400 font-mono">1$ = {exchangeRate}¥</span>
                </div>
                <input 
                  type="number" 
                  step="0.01" 
                  value={formData.unit_cost_rmb}
                  onChange={(e) => handleRmbChange(e.target.value)}
                  className="w-full px-4 py-2.5 border border-amber-300 bg-amber-50/40 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none font-mono font-bold text-amber-900 text-sm" 
                  placeholder="e.g. 25.00" 
                />
              </div>

              {/* حقل الدولار الأمريكي */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-2 uppercase tracking-wider">Unit Cost ($ USD) *</label>
                <input 
                  type="number" 
                  step="0.01" 
                  required
                  value={formData.unit_cost_usd}
                  onChange={(e) => setFormData({...formData, unit_cost_usd: e.target.value})}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-gray-900 text-sm" 
                  placeholder="3.47" 
                />
              </div>
            </div>

            {/* ── بطاقة الحساب المالي الإجمالي ── */}
            <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 flex justify-between items-center">
              <div>
                <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block">Total Capital Commitment</span>
                <span className="text-xs text-gray-500">Auto-calculated: {formData.quantity || 0} units × ${formData.unit_cost_usd || '0.00'}</span>
              </div>
              <div className="text-2xl font-black text-emerald-600">
                ${totalCostUSD}
              </div>
            </div>

            {/* ── المورد والمرحلة الأولى ── */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-2 uppercase tracking-wider">1688 Supplier / Factory Name</label>
                <input 
                  type="text" 
                  value={formData.supplier_name}
                  onChange={(e) => setFormData({...formData, supplier_name: e.target.value})}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-sm text-gray-800" 
                  placeholder="e.g. Shenzhen Electronics Co. (实力商家)" 
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-2 uppercase tracking-wider">Initial Sourcing Status</label>
                <select
                  value={formData.status}
                  onChange={(e) => setFormData({...formData, status: e.target.value})}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-sm text-gray-800 bg-white font-medium"
                >
                  <option value="ORDERED">🛒 ORDERED (Paid to 1688 Factory)</option>
                  <option value="INSPECTION">🔍 INSPECTION (Pending China QC Check)</option>
                  <option value="SHIPPED">🚢 SHIPPED (En Route to Warehouse)</option>
                  <option value="RECEIVED">✅ RECEIVED (Direct Stock Ingestion)</option>
                </select>
              </div>
            </div>

            {/* ── أزرار الحفظ والإلغاء ── */}
            <div className="pt-4 border-t border-gray-100 flex justify-end gap-3">
              <Link 
                href="/dashboard/purchases" 
                className="px-6 py-2.5 text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl font-semibold text-sm transition-colors"
              >
                Cancel
              </Link>
              <button 
                type="submit" 
                disabled={saving}
                className="px-8 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm shadow-sm hover:shadow transition-all disabled:opacity-50 flex items-center gap-2"
              >
                {saving ? 'Creating Purchase Order...' : 'Save & Record PO'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}