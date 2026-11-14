"use client";

import { useState, useEffect } from 'react';

export default function SettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showGemini, setShowGemini] = useState(false);
  const [showAlibaba, setShowAlibaba] = useState(false);

  // 🛡️ الحالة الموحدة المتطابقة 100% مع الباكيند وقوانين الإمبراطورية
  const [settings, setSettings] = useState({
    exchangeRate: 7.2,
    storeBMultiplier: 3.0,
    storeAMultiplier: 1.8,
    geminiApiKey: '',
    alibabaApiKey: '',
    temuStoreId: '',
    salesThreshold: 3,
    guillotineAgeDays: 7,
    autoHarvestHours: 24,
    autoSyncSales: true,
  });

  // 1️⃣ جلب الإعدادات الحقيقية من السيرفر فور فتح الصفحة (منع المسح بالخطأ)
  useEffect(() => {
    const loadSettings = async () => {
      setLoading(true);
      try {
        const res = await fetch('/api/settings');
        if (res.ok) {
          const data = await res.json();
          setSettings(prev => ({
            ...prev,
            ...data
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
        alert('✅ System settings updated and applied across all scripts!');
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

            {/* ── 2. محركات الذكاء الاصطناعي (Dual-Engine AI) ── */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 space-y-5">
              <div className="border-b border-gray-100 pb-3">
                <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                  <span>🧠</span> Dual-Engine AI Copywriters
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">Primary translation engine with automatic Google Gemini fallback.</p>
              </div>
              
              {/* Alibaba Qwen */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🇨🇳</span> Alibaba Cloud API Key (Qwen-Plus)
                  </label>
                  <button 
                    type="button" 
                    onClick={() => setShowAlibaba(!showAlibaba)} 
                    className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold"
                  >
                    {showAlibaba ? 'Hide Key' : 'Show Key'}
                  </button>
                </div>
                <input 
                  type={showAlibaba ? "text" : "password"}
                  value={settings.alibabaApiKey}
                  onChange={(e) => setSettings({...settings, alibabaApiKey: e.target.value})}
                  placeholder="sk-..." 
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-mono text-sm"
                />
                <p className="text-xs text-emerald-600 font-semibold mt-1">
                  ⭐ Primary Engine: Native Chinese-to-English translation tuned for 1688 specs.
                </p>
              </div>

              {/* Google Gemini */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🌐</span> Google Gemini API Key
                  </label>
                  <button 
                    type="button" 
                    onClick={() => setShowGemini(!showGemini)} 
                    className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold"
                  >
                    {showGemini ? 'Hide Key' : 'Show Key'}
                  </button>
                </div>
                <input 
                  type={showGemini ? "text" : "password"}
                  value={settings.geminiApiKey}
                  onChange={(e) => setSettings({...settings, geminiApiKey: e.target.value})}
                  placeholder="AIzaSy..." 
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-mono text-sm"
                />
                <p className="text-xs text-gray-400 mt-1">
                  🛡️ Fallback Engine: Fires automatically if Alibaba Qwen hits rate limits.
                </p>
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

              <div className="flex items-center gap-3 pt-3 border-t border-gray-100">
                <input 
                  type="checkbox" 
                  id="autoSync"
                  checked={settings.autoSyncSales}
                  onChange={(e) => setSettings({...settings, autoSyncSales: e.target.checked})}
                  className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                />
                <label htmlFor="autoSync" className="text-sm font-semibold text-gray-700 cursor-pointer">
                  Enable automated background sales synchronization with Temu Open Platform
                </label>
              </div>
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