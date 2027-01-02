'use client';

import { useCallback, useEffect, useState } from 'react';

type Status = 'pending' | 'trusted' | 'blocked';

const STATUS: Record<Status, { label: string; style: string }> = {
  pending: { label: '⏳ قيد المراجعة', style: 'bg-amber-50 text-amber-700' },
  trusted: { label: '✅ موثوق', style: 'bg-emerald-50 text-emerald-700' },
  blocked: { label: '⛔ محظور', style: 'bg-rose-50 text-rose-700' },
};

interface Supplier {
  id: number;
  name: string;
  chatId: string | null;
  autoSend: boolean;
  lastError: string | null;
  products: number;
  status: Status;
  sampleUrl: string | null;
}
interface Product {
  sku: string;
  title: string;
  store_type: string;
  image_url: string | null;
  supplier_id: number | null;
}

const empty = { id: 0, name: '', chatId: '', autoSend: true, status: 'pending' as Status };
const input = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState(empty);
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/suppliers', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) return setMessage(data.error);
      setSuppliers(data.suppliers);
      setProducts(data.products);
    } catch {
      setMessage('تعذّر الاتصال بالسيرفر.');
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  const call = async (method: string, body?: unknown, query = '') => {
    setMessage('');
    try {
      const res = await fetch(`/api/suppliers${query}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error);
        return false;
      }
      await load();
      if (data.queued !== undefined) setMessage(`جاري جلب موردي ${data.queued} منتج. يتم خلال دقائق.`);
      return true;
    } catch {
      setMessage('تعذّر الاتصال بالسيرفر.');
      return false;
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (await call(form.id ? 'PUT' : 'POST', form)) setForm(empty);
  };

  const assign = async (value: string) => {
    if (!value) return;
    if (await call('PATCH', { skus: selected, supplierId: value === 'none' ? null : Number(value) })) setSelected([]);
  };

  const names = new Map(suppliers.map((s) => [s.id, s.name]));

  return (
    <div className="space-y-6 p-8" dir="rtl">
      <div>
        <h1 className="text-2xl font-black text-gray-900">🏭 الموردون</h1>
        <p className="text-sm text-gray-500">كل منتج مربوط بمورّده، وطلبيته المدفوعة تُرسل له وحدها.</p>
      </div>

      {message && <div className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-800">{message}</div>}

      <form onSubmit={save} className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white p-4">
        <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="اسم المورّد" className={input} />
        <input value={form.chatId} onChange={(e) => setForm({ ...form, chatId: e.target.value })} placeholder="رقم محادثة Telegram" dir="ltr" className={input} />
        <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Status })} className={input}>
          {Object.entries(STATUS).map(([value, s]) => <option key={value} value={value}>{s.label}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={form.autoSend} onChange={(e) => setForm({ ...form, autoSend: e.target.checked })} />
          إرسال تلقائي
        </label>
        <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white">
          {form.id ? 'حفظ التعديل' : 'أضف المورّد'}
        </button>
        {form.id > 0 && (
          <button type="button" onClick={() => setForm(empty)} className="text-sm text-gray-500">إلغاء</button>
        )}
        <p className="w-full text-xs text-gray-500">
          رقم المحادثة: المورّد يبعث رسالة للبوت، ثم تفتح api.telegram.org/bot&lt;TOKEN&gt;/getUpdates وتنسخ chat.id. بلا رقم: استعمل ملف CSV.
        </p>
      </form>

      <div className="rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
        <b>قبل ما تدير مورّد &quot;موثوق&quot;، تأكد في صفحتو على 1688:</b> 诚信通 لـ 3 سنين أو أكثر، علامة 实力商家 أو 超级工厂،
        نسبة إعادة الشراء (回头率) عالية، التقييمات السلبية قليلة، وطلبية تجريبية وصلتك بجودة مقبولة.
        الإرسال التلقائي يخدم غير للموثوقين.
      </div>

      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white text-sm text-gray-800">
        {suppliers.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="font-bold">{s.name}</span>
            <span className={`rounded px-2 py-0.5 text-xs font-bold ${STATUS[s.status].style}`}>{STATUS[s.status].label}</span>
            {s.sampleUrl && /^https?:\/\//.test(s.sampleUrl) && (
              <a href={s.sampleUrl} target="_blank" rel="noreferrer" className="text-indigo-600 underline">افحص في 1688</a>
            )}
            <span className="text-gray-500">{s.products} منتج</span>
            <span className="text-gray-500">{s.chatId ? (s.autoSend && s.status === 'trusted' ? '⚡ تلقائي' : 'بالزر') : 'CSV فقط'}</span>
            <span className="flex-1 text-rose-600">{s.lastError && `⚠️ ${s.lastError}`}</span>
            <button onClick={() => setForm({ id: s.id, name: s.name, chatId: s.chatId ?? '', autoSend: s.autoSend, status: s.status })} className="font-bold text-indigo-600">تعديل</button>
            <button
              onClick={() => confirm(`حذف ${s.name}؟ منتجاته تصبح بلا مورّد.`) && call('DELETE', undefined, `?id=${s.id}`)}
              className="font-bold text-rose-600"
            >
              حذف
            </button>
          </li>
        ))}
        {!suppliers.length && <li className="px-4 py-6 text-center text-gray-500">أضف أول مورّد.</li>}
      </ul>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-gray-900">
            ربط المنتجات (بلا مورّد: {products.filter((p) => !p.supplier_id).length})
          </h2>
          <button
            onClick={() => call('POST', { action: 'backfill' })}
            disabled={!products.some((p) => !p.supplier_id)}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
          >
            🔎 اجلب الموردين من 1688
          </button>
          <select value="" disabled={!selected.length} onChange={(e) => assign(e.target.value)} className={`${input} disabled:opacity-40`}>
            <option value="">اربط المحدد ({selected.length}) بـ...</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value="none">بلا مورّد</option>
          </select>
        </div>
        <ul className="max-h-[32rem] divide-y divide-gray-100 overflow-auto rounded-xl border border-gray-200 bg-white text-sm text-gray-800">
          {products.length > 0 && (
            <li className="px-4 py-2">
              <label className="flex items-center gap-3 font-bold">
                <input
                  type="checkbox"
                  checked={selected.length === products.length}
                  onChange={(e) => setSelected(e.target.checked ? products.map((p) => p.sku) : [])}
                />
                تحديد الكل
              </label>
            </li>
          )}
          {products.map((p) => (
            <li key={p.sku} className="px-4 py-2">
              <label className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={selected.includes(p.sku)}
                  onChange={(e) => setSelected(e.target.checked ? [...selected, p.sku] : selected.filter((sku) => sku !== p.sku))}
                />
                {p.image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.image_url} alt="" referrerPolicy="no-referrer" className="h-10 w-10 rounded border object-cover" />
                )}
                <span className="flex-1 truncate" dir="auto">{p.title}</span>
                <span className="text-gray-400">Store {p.store_type}</span>
                <span className={p.supplier_id ? 'font-bold text-indigo-700' : 'text-amber-600'}>
                  {p.supplier_id ? names.get(p.supplier_id) : 'بلا مورّد'}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
