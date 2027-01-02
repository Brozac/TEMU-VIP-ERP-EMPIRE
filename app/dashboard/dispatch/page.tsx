'use client';

import { useCallback, useEffect, useState } from 'react';

interface Row {
  id: string;
  order_id: string | null;
  sku: string | null;
  order_sku: string | null;
  title: string | null;
  variant_name: string | null;
  quantity: number;
  unit_cost: string;
  store_type: string | null;
  image_url: string | null;
  source_url: string | null;
  ordered_at: string | null;
  sent_at: string | null;
  supplier_id: number | null;
  supplier_name: string | null;
  supplier_telegram: boolean;
  supplier_status: 'pending' | 'trusted' | 'blocked' | null;
}

interface Data {
  drafts: Row[];
  sent: Row[];
  suppliers: { id: number; name: string; last_error: string | null }[];
  config: { telegram: boolean; autoJit: boolean; jitStatusesA: boolean; jitStatusesB: boolean };
}

const formatDate = (value: string | null) =>
  value ? new Date(value).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '-';

function OrderTable({ rows, sent }: { rows: Row[]; sent?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
      <table className="w-full text-right text-sm text-gray-800">
        <thead className="bg-gray-50 text-xs text-gray-500">
          <tr>
            {['#', 'المنتج', 'المورّد', 'الكمية', 'المتجر', 'طلبية Temu', sent ? 'أُرسلت' : 'وقت الطلب', 'التكلفة المستهدفة', '1688'].map(
              (label) => (
                <th key={label} className="px-3 py-3 font-semibold">{label}</th>
              )
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((row, index) => (
            <tr key={row.id} className={row.sku ? '' : 'bg-rose-50'}>
              <td className="px-3 py-3 text-gray-400">{index + 1}</td>
              <td className="px-3 py-3">
                <div className="flex items-center gap-3">
                  {row.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={row.image_url} alt="" referrerPolicy="no-referrer" className="h-14 w-14 rounded-lg border object-cover" />
                  )}
                  <div>
                    <div className="line-clamp-2 font-semibold" dir="auto">
                      {row.title ?? '⚠️ منتج غير معروف في الكتالوج، اشتره يدوياً'}
                    </div>
                    {row.variant_name && <div className="text-xs text-indigo-700" dir="auto">{row.variant_name}</div>}
                    <div className="font-mono text-xs text-gray-400" dir="ltr">{row.order_sku ?? row.sku}</div>
                  </div>
                </div>
              </td>
              <td className="px-3 py-3 font-semibold">
                {row.supplier_name ?? <a href="/dashboard/suppliers" className="text-amber-600 underline">بلا مورّد</a>}
                {!sent && row.supplier_status === 'pending' && <div className="text-xs text-amber-600">⏳ غير موثّق بعد</div>}
                {!sent && row.supplier_status === 'blocked' && <div className="text-xs text-rose-600">⛔ محظور</div>}
              </td>
              <td className="px-3 py-3 text-lg font-black">{row.quantity}</td>
              <td className="px-3 py-3 font-bold">{row.store_type ?? '-'}</td>
              <td className="px-3 py-3 font-mono text-xs" dir="ltr">{row.order_id ?? '-'}</td>
              <td className="px-3 py-3 text-xs" dir="ltr">
                {sent && !row.sent_at ? '⚠️ غير مؤكد' : formatDate(sent ? row.sent_at : row.ordered_at)}
              </td>
              <td className="px-3 py-3" dir="ltr">{row.sku ? `$${Number(row.unit_cost).toFixed(2)}` : '-'}</td>
              <td className="px-3 py-3">
                {row.source_url && /^https?:\/\//.test(row.source_url) ? (
                  <a href={row.source_url} target="_blank" rel="noreferrer" className="text-indigo-600 underline">فتح</a>
                ) : '-'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DispatchPage() {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [exported, setExported] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/dispatch', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) return setMessage(json.error || 'Server error');
      setData(json);
    } catch {
      setMessage('تعذّر الاتصال بالسيرفر.');
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 15000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  const [supplier, setSupplier] = useState(0);
  const drafts = data?.drafts.filter((row) => !supplier || row.supplier_id === supplier) ?? [];
  const ready = drafts.filter((row) => row.sku && row.supplier_status !== 'blocked');
  const sendable = ready.filter((row) => row.supplier_telegram);

  const post = async (action: 'send' | 'mark', ids: string[]) => {
    setBusy(action);
    setMessage('');
    try {
      const res = await fetch('/api/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ids }),
      });
      const json = await res.json();
      setMessage(res.ok ? `✅ تم تسجيل ${json.count} طلبية كمُرسلة.` : json.error);
      if (res.ok) setExported([]);
    } catch {
      setMessage('تعذّر الاتصال بالسيرفر. تحقق من قائمة المُرسلة قبل إعادة الإرسال.');
    }
    await load();
    setBusy('');
  };

  const fetchNow = async () => {
    setBusy('fetch');
    setMessage('جاري جلب الطلبيات من المتجرين...');
    const failed: string[] = [];
    for (const store of ['A', 'B']) {
      try {
        const res = await fetch(`/api/harvest?store=${store}&mode=API`);
        const log = await res.text();
        if (!res.ok || !log.includes('finished with code: 0')) failed.push(store);
      } catch {
        failed.push(store);
      }
    }
    await load();
    setMessage(failed.length ? `⚠️ فشل الجلب من المتجر ${failed.join(' و ')}. راجع المفاتيح في .env` : '✅ تم جلب الطلبيات.');
    setBusy('');
  };

  const downloadCsv = () => {
    setExported(ready.map((row) => row.id));
    const link = document.createElement('a');
    link.href = `/api/dispatch?format=csv&supplier=${supplier}`;
    link.download = '';
    link.click();
  };

  const button = 'rounded-lg px-4 py-2.5 text-sm font-bold disabled:opacity-40';

  return (
    <div className="space-y-6 p-8" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900">📨 طلبيات المورّد</h1>
          <p className="text-sm text-gray-500">
            الطلبيات المدفوعة من المتجرين، الأقدم أولاً. الجاهزة للإرسال: {ready.length}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={supplier}
            onChange={(e) => {
              setSupplier(Number(e.target.value));
              setExported([]);
            }}
            className={`${button} border border-gray-300 bg-white text-gray-700`}
          >
            <option value={0}>كل الموردين</option>
            {data?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button onClick={fetchNow} disabled={!!busy} className={`${button} border border-gray-300 bg-white text-gray-700`}>
            🔄 اجلب الآن
          </button>
          <button onClick={downloadCsv} disabled={!!busy || !ready.length} className={`${button} border border-gray-300 bg-white text-gray-700`}>
            ⬇️ ملف CSV (WeChat)
          </button>
          {exported.length > 0 && (
            <button onClick={() => post('mark', exported)} disabled={!!busy} className={`${button} bg-amber-500 text-white`}>
              ✔️ بعثت الملف، سجّلها مُرسلة ({exported.length})
            </button>
          )}
          <button
            onClick={() => post('send', sendable.map((row) => row.id))}
            disabled={!!busy || !sendable.length || !data?.config.telegram}
            className={`${button} bg-indigo-600 text-white shadow`}
          >
            {busy === 'send' ? 'جاري الإرسال...' : `🚀 ابعث للموردين (${sendable.length})`}
          </button>
        </div>
      </div>

      {message && <div className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-800">{message}</div>}

      {data && (!data.config.autoJit || !data.config.jitStatusesA || !data.config.jitStatusesB || !data.config.telegram) && (
        <ul className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {!data.config.autoJit && <li>AUTO_JIT_ENABLED=false: الطلبيات لا تُضاف للقائمة.</li>}
          {!data.config.jitStatusesA && <li>المتجر A: املأ TEMU_JIT_ELIGIBLE_ORDER_STATUSES_A في .env وإلا لن تظهر طلبياته.</li>}
          {!data.config.jitStatusesB && <li>المتجر B: املأ TEMU_JIT_ELIGIBLE_ORDER_STATUSES_B في .env وإلا لن تظهر طلبياته.</li>}
          {!data.config.telegram && <li>الإرسال يحتاج TELEGRAM_BOT_TOKEN. يمكنك استعمال ملف CSV.</li>}
        </ul>
      )}

      {data?.suppliers.filter((s) => s.last_error).map((s) => (
        <div key={s.id} className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          فشل الإرسال إلى {s.name}: {s.last_error}
        </div>
      ))}

      {!data ? (
        <p className="text-sm text-gray-500">جاري التحميل...</p>
      ) : drafts.length ? (
        <OrderTable rows={drafts} />
      ) : (
        <p className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
          لا توجد طلبيات تنتظر الإرسال.
        </p>
      )}

      {data && data.sent.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-gray-900">آخر المُرسلة</h2>
          <OrderTable rows={data.sent} sent />
        </section>
      )}
    </div>
  );
}
