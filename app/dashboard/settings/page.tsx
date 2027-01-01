"use client";

import { useState, useEffect } from 'react';

export default function SettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [aiProviderStatus, setAiProviderStatus] = useState({ alibabaConfigured: false, geminiConfigured: false });

  // 🛡️ الحالة الموحدة المتطابقة 100% مع الباكيند وقوانين الإمبراطورية
  const [settings, setSettings] = useState({
    exchangeRate: 7.2,
    storeBMultiplier: 3.0,
    storeAMultiplier: 1.8,
    salesThreshold: 3,
    guillotineAgeDays: 7,
    autoHarvestHours: 24,
    autoSyncSales: true,
    autoPilotEnabled: false,
    autoJitEnabled: true,
    autoPurgeEnabled: false,
    currency: 'USD',
  });

  // 1️⃣ جلب الإعدادات الحقيقية من السيرفر فور فتح الصفحة (منع المسح بالخطأ)
  useEffect(() => {
    const loadSettings = async () => {
      setLoading(true);
      try {
        const res = await fetch('/api/settings');
        if (res.ok) {
          const data = await res.json();
          setAiProviderStatus(data.aiProviders || { alibabaConfigured: false, geminiConfigured: false });
          setSettings((prev) => ({
            ...prev,
            exchangeRate: data.exchangeRate ?? prev.exchangeRate,
            storeBMultiplier: data.storeBMultiplier ?? prev.storeBMultiplier,
            storeAMultiplier: data.storeAMultiplier ?? prev.storeAMultiplier,
            salesThreshold: data.salesThreshold ?? prev.salesThreshold,
            guillotineAgeDays: data.guillotineAgeDays ?? prev.guillotineAgeDays,
            autoHarvestHours: data.autoHarvestHours ?? prev.autoHarvestHours,
            autoSyncSales: data.autoSyncSales ?? prev.autoSyncSales,
            autoPilotEnabled: data.autoPilotEnabled ?? prev.autoPilotEnabled,
            autoJitEnabled: data.autoJitEnabled ?? prev.autoJitEnabled,
            autoPurgeEnabled: data.autoPurgeEnabled ?? prev.autoPurgeEnabled,
            currency: data.currency ?? prev.currency,
          }));
        }
      } catch (err) {
        console.error("❌ Failed to load system settings:", err);
      } finally {
        setLoading(false);
      }
    };

    loadSettings();
  }, []);

  // 2️⃣ حفظ الإعدادات مع الحماية
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });

      if (res.ok) {
        alert('✅ System settings saved and applied to the running ERP automations.');
      } else {
        alert('❌ Failed to save settings to server.');
      }
    } catch (error) {
      console.error(error);
      alert('❌ Network error while saving settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    // 🛡️ ضبط الهامش ml-64 للتناسق مع القائمة الجانبية
    <div className="p-8 bg-gray-50 min-h-screen ml-64" dir="ltr">
      <div className="max-w-4xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-extrabold text-gray-800 tracking-tight">System Configuration & Rules</h1>
          <p className="text-gray-500 mt-1 text-sm">
            Control business margins, currency rates, AI copywriters, and automated pipelines.
          </p>
        </div>

        {loading ? (
          <div className="bg-white p-12 rounded-2xl border border-gray-200 text-center text-gray-400">
            <span className="animate-spin text-2xl inline-block mb-2">⏳</span>
            <p className="text-sm font-medium">Fetching verified system configuration...</p>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-6">
            
            {/* ── 1. القوانين المالية ومضاعفات التسعير (Empire Core) ── */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 space-y-5">
              <div className="border-b border-gray-100 pb-3 flex justify-between items-center">
                <div>
                  <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                    <span>💰</span> Financial Engine & Currency Rates
                  </h2>
                  <p className="text-xs text-gray-400 mt-0.5">Defines how 1688 RMB prices translate into Temu USD selling prices.</p>
                </div>
                <span className="text-xs font-mono font-bold bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-lg border border-indigo-200">
                  Global Rules
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wider">
                    USD / RMB Rate (¥ per 1$)
                  </label>
                  <input 
                    type="number" 
                    step="0.01" 
                    required
                    value={settings.exchangeRate}
                    onChange={(e) => setSettings({...settings, exchangeRate: parseFloat(e.target.value) || 7.2})}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-gray-900 text-sm"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">Default benchmark: 7.20¥</p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wider">
                    👑 Store B Multiplier (VIP)
                  </label>
                  <input 
                    type="number" 
                    step="0.1" 
                    required
                    value={settings.storeBMultiplier}
                    onChange={(e) => setSettings({...settings, storeBMultiplier: parseFloat(e.target.value) || 3.0})}
                    className="w-full px-4 py-2.5 border border-amber-300 bg-amber-50/40 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none font-black text-amber-900 text-sm"
                  />
                  <p className="text-[11px] text-amber-700 font-medium mt-1">Constitution Rule: 3.0x markup</p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wider">
                    🛡️ Store A Multiplier (Radar)
                  </label>
                  <input 
                    type="number" 
                    step="0.1" 
                    required
                    value={settings.storeAMultiplier}
                    onChange={(e) => setSettings({...settings, storeAMultiplier: parseFloat(e.target.value) || 1.8})}
                    className="w-full px-4 py-2.5 border border-blue-300 bg-blue-50/40 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none font-black text-blue-900 text-sm"
                  />
                  <p className="text-[11px] text-blue-700 font-medium mt-1">Dropshipping Radar: 1.8x markup</p>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 space-y-5">
              <div className="border-b border-gray-100 pb-3">
                <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                  <span>🤖</span> Autopilot & Sales Synchronization
                </h2>
                <p className="text-xs text-gray-500 mt-1">
                  These switches are saved on this server and continue after a restart. The server must stay online for scheduled work.
                </p>
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
                <input
                  type="checkbox"
                  checked={settings.autoPilotEnabled}
                  onChange={(e) => setSettings({ ...settings, autoPilotEnabled: e.target.checked })}
                  className="mt-1 h-4 w-4 text-indigo-600"
                />
                <span>
                  <span className="block text-sm font-bold text-indigo-950">Enable scheduled autopilot</span>
                  <span className="mt-1 block text-xs text-indigo-800">
                    Runs scheduled store pipelines and Temu publishing. Keep disabled until both stores, credentials, prices, and inventory rules are verified.
                  </span>
                </span>
              </label>

              <div className="grid gap-5 md:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-gray-700">
                    Sales lookback window (hours)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="720"
                    required
                    value={settings.autoHarvestHours}
                    onChange={(e) => setSettings({ ...settings, autoHarvestHours: Number.parseInt(e.target.value, 10) || 24 })}
                    className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-bold text-gray-900 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <p className="mt-1 text-[11px] text-gray-500">The scheduled sales harvest repeats every 30 minutes using this time window.</p>
                </div>

                <label className="flex items-start gap-3 rounded-xl border border-gray-200 p-4">
                  <input
                    type="checkbox"
                    checked={settings.autoSyncSales}
                    onChange={(e) => setSettings({ ...settings, autoSyncSales: e.target.checked })}
                    className="mt-1 h-4 w-4 text-indigo-600"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-gray-800">Automatically harvest sales and sync orders</span>
                    <span className="mt-1 block text-xs text-gray-500">This runs only when scheduled autopilot is enabled.</span>
                  </span>
                </label>
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <input
                  type="checkbox"
                  checked={settings.autoJitEnabled}
                  onChange={(e) => setSettings({ ...settings, autoJitEnabled: e.target.checked })}
                  className="mt-1 h-4 w-4 text-emerald-600"
                />
                <span>
                  <span className="block text-sm font-bold text-emerald-950">Enable automatic JIT purchase-order generation</span>
                  <span className="mt-1 block text-xs text-emerald-800">
                    The sales harvest creates an internal draft PO only for payment statuses listed in TEMU_JIT_ELIGIBLE_ORDER_STATUSES_A/B. It does not activate Temu JIT, place or pay orders on 1688, or arrange shipping. Leave each store&apos;s status list empty until you confirm its paid status values.
                  </span>
                </span>
              </label>

              <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-950">
                Temu seller-side JIT activation is separate from this ERP purchase-order automation. The publisher and CSV export use virtual JIT listing stock only after <code>TEMU_FULFILLMENT_MODEL=FULLY_MANAGED</code> and the matching per-store <code>TEMU_JIT_LISTING_ENABLED_A/B=true</code> are set after Temu approves that store. Keep Autopilot disabled until the single-store test passes.
              </p>
            </div>

            {/* ── 2. محركات الذكاء الاصطناعي (Dual-Engine AI) ── */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 space-y-5">
              <div className="border-b border-gray-100 pb-3">
                <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                  <span>🧠</span> Dual-Engine AI Copywriters
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">Keys are read from server environment variables and are never shown in the dashboard.</p>
              </div>
              <p className="rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-sm text-indigo-900">
                Configure <code>ALIBABA_API_KEY</code> and <code>GEMINI_API_KEY</code> in the server&apos;s <code>.env</code>.
                The AI integrations use these values directly; this page reports configuration without exposing credentials.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-gray-200 p-3 text-sm">
                  Alibaba Qwen: <strong>{aiProviderStatus.alibabaConfigured ? 'Configured' : 'Not configured'}</strong>
                </div>
                <div className="rounded-lg border border-gray-200 p-3 text-sm">
                  Google Gemini: <strong>{aiProviderStatus.geminiConfigured ? 'Configured' : 'Not configured'}</strong>
                </div>
              </div>
            </div>

            {/* ── 3. قوانين المقصلة والتنظيف التلقائي ── */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 space-y-5">
              <div className="border-b border-gray-100 pb-3">
                <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                  <span>🪓</span> Guillotine Protocol & Automation Rules
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">Parameters that classify low-performing listings as Dead Stock.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wider">
                    Sales Threshold (Dead if fewer than)
                  </label>
                  <input 
                    type="number" 
                    min="1"
                    value={settings.salesThreshold}
                    onChange={(e) => setSettings({...settings, salesThreshold: parseInt(e.target.value, 10) || 3})}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-sm"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">Products with fewer sales than this are flagged for purge.</p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wider">
                    Grace Period Age (Days)
                  </label>
                  <input 
                    type="number" 
                    min="1"
                    value={settings.guillotineAgeDays}
                    onChange={(e) => setSettings({...settings, guillotineAgeDays: parseInt(e.target.value, 10) || 7})}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-sm"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">Listing must be older than this to be executed by Guillotine.</p>
                </div>
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4">
                <input
                  type="checkbox"
                  checked={settings.autoPurgeEnabled}
                  onChange={(e) => setSettings({ ...settings, autoPurgeEnabled: e.target.checked })}
                  className="mt-1 h-4 w-4 text-rose-600"
                />
                <span>
                  <span className="block text-sm font-bold text-rose-900">Allow scheduled live deletion of low-performing Temu listings</span>
                  <span className="mt-1 block text-xs text-rose-800">
                    When disabled, the weekly scheduled cleanup is a dry run and deletes nothing. Enable only after reviewing dry-run logs and confirming the thresholds.
                  </span>
                </span>
              </label>

            </div>

            {/* ── زر الحفظ ── */}
            <div className="flex justify-end gap-3 pt-2">
              <button 
                type="submit" 
                disabled={saving}
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-3 rounded-xl font-bold text-sm shadow-sm hover:shadow transition-all disabled:opacity-50 flex items-center gap-2"
              >
                {saving ? 'Saving & Applying...' : 'Save System Settings'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}