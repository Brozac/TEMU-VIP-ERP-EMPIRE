'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

type Store = 'A' | 'B';
interface Job {
  product_id: string;
  url: string;
  store_type: Store;
  status: 'pending' | 'done' | 'duplicate' | 'rejected' | 'failed';
  attempts: number;
  sku: string | null;
  error: string | null;
}

const STATUS_STYLE: Record<Job['status'], string> = {
  pending: 'bg-indigo-50 text-indigo-700',
  done: 'bg-emerald-50 text-emerald-700',
  duplicate: 'bg-gray-100 text-gray-600',
  rejected: 'bg-amber-50 text-amber-700',
  failed: 'bg-rose-50 text-rose-700',
};

export default function Import1688Form() {
  const router = useRouter();
  const [urls, setUrls] = useState('');
  const [store, setStore] = useState<Store>('B');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: number; name: string }[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const doneCount = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/import-1688', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) return setMessage(data.error || 'Server error');
      const next: Job[] = data.jobs;
      setJobs(next);
      const done = next.filter((job) => job.status === 'done').length;
      if (doneCount.current !== null && done > doneCount.current) router.refresh();
      doneCount.current = done;
    } catch {
      setMessage('Cannot reach the server.');
    }
  }, [router]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 5000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    fetch('/api/suppliers', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data && setSuppliers(data.suppliers))
      .catch(() => undefined);
  }, []);

  const submit = async (links: string, target: Store) => {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch('/api/import-1688', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: links, store: target, supplierId: Number(supplierId) || null }),
      });
      const data = await res.json();
      if (!res.ok) return setMessage(data.error || 'Server error');
      setMessage(`Queued ${data.queued} link(s)${data.invalid ? `, ignored ${data.invalid} invalid` : ''}. Import starts within a minute.`);
      setUrls('');
      await load();
    } catch {
      setMessage('Cannot reach the server.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-indigo-50/50 rounded-2xl border border-indigo-100 p-6 mb-8">
      <div className="flex flex-col sm:flex-row justify-between gap-2 mb-3">
        <h2 className="text-lg font-extrabold text-indigo-950">🎯 1688 Bulk Import</h2>
        <div className="flex gap-1 bg-white p-1 rounded-xl border border-indigo-200">
          {(['B', 'A'] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setStore(option)}
              className={`px-3 py-1 text-xs font-bold rounded-lg ${store === option ? 'bg-indigo-600 text-white' : 'text-gray-500'}`}
            >
              {option === 'B' ? 'Store B (VIP)' : 'Store A (Radar)'}
            </button>
          ))}
        </div>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(urls, store);
        }}
        className="flex flex-col gap-3"
      >
        <select
          value={supplierId}
          onChange={(event) => setSupplierId(event.target.value)}
          className="w-full p-3 rounded-xl border border-indigo-200 bg-white text-sm text-gray-800"
        >
          <option value="">Supplier: none (orders will not be auto-sent)</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>Supplier: {s.name}</option>
          ))}
        </select>
        <textarea
          rows={4}
          required
          value={urls}
          onChange={(event) => setUrls(event.target.value)}
          placeholder={'Paste up to 100 links, one per line\nhttps://detail.1688.com/offer/....html'}
          className="w-full p-3 rounded-xl border border-indigo-200 bg-white text-sm font-mono text-gray-800"
        />
        <button
          type="submit"
          disabled={busy || !urls.trim()}
          className="self-end px-6 py-3 rounded-xl font-bold text-sm text-white bg-indigo-600 disabled:opacity-50"
        >
          {busy ? 'Sending…' : `Import to Store ${store}`}
        </button>
      </form>

      {message && <p className="mt-3 text-xs font-semibold text-indigo-900">{message}</p>}

      {jobs.length > 0 && (
        <ul className="mt-4 max-h-72 overflow-auto divide-y divide-indigo-100 bg-white rounded-xl border border-indigo-100">
          {jobs.map((job) => (
            <li key={job.product_id} className="flex items-center gap-3 p-2 text-xs">
              <span className={`px-2 py-0.5 rounded font-bold ${STATUS_STYLE[job.status]}`}>{job.status}</span>
              <a href={job.url} target="_blank" rel="noreferrer" className="font-mono text-gray-700">{job.product_id}</a>
              <span className="text-gray-500">Store {job.store_type}</span>
              <span className="flex-1 truncate text-gray-500">{job.error || job.sku}</span>
              {(job.status === 'failed' || job.status === 'rejected') && (
                <button type="button" onClick={() => submit(job.url, job.store_type)} className="font-bold text-indigo-600">
                  Retry
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
