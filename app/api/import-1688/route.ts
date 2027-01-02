import { NextResponse } from 'next/server';
import pool from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_URLS = 100;

function parseProductId(raw: string) {
  try {
    const url = new URL(raw);
    if (url.hostname !== '1688.com' && !url.hostname.endsWith('.1688.com')) return null;
    return raw.match(/(?:offer\/|itemId=|offerId=)(\d{6,30})/)?.[1] ?? null;
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const { rows } = await pool.query(
      `SELECT product_id, url, store_type, status, attempts, sku, error
       FROM import_queue ORDER BY updated_at DESC LIMIT 100`
    );
    return NextResponse.json({ jobs: rows });
  } catch (error) {
    console.error('Import queue read failed:', error);
    return NextResponse.json({ error: 'Failed to read the queue. Run: npm run db:init' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let body: { urls?: unknown; store?: unknown; supplierId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const store = body?.store;
  if (store !== 'A' && store !== 'B') {
    return NextResponse.json({ error: 'Store must be A or B.' }, { status: 400 });
  }
  const supplierId = Number(body.supplierId) || null;
  if (typeof body.urls !== 'string') {
    return NextResponse.json({ error: 'Paste at least one 1688 product link.' }, { status: 400 });
  }

  const ids = new Set<string>();
  let invalid = 0;
  for (const part of body.urls.split(/\s+/).filter(Boolean)) {
    const id = parseProductId(part);
    if (id) ids.add(id);
    else invalid++;
  }
  if (ids.size === 0) return NextResponse.json({ error: 'No valid 1688 product links found.' }, { status: 400 });
  if (ids.size > MAX_URLS) return NextResponse.json({ error: `Maximum ${MAX_URLS} links per batch.` }, { status: 400 });

  const list = [...ids];
  try {
    const result = await pool.query(
      `INSERT INTO import_queue (product_id, url, store_type, supplier_id)
       SELECT id, 'https://detail.1688.com/offer/' || id || '.html', $2, $3::int
       FROM unnest($1::text[]) AS id
       ON CONFLICT (product_id) DO UPDATE
       SET store_type = EXCLUDED.store_type,
           supplier_id = COALESCE(EXCLUDED.supplier_id, import_queue.supplier_id), status = 'pending', attempts = 0, error = NULL, updated_at = NOW()
       WHERE import_queue.status <> 'pending'`,
      [list, store, supplierId]
    );
    return NextResponse.json({ queued: result.rowCount, invalid });
  } catch (error) {
    console.error('Import queue write failed:', error);
    return NextResponse.json({ error: 'Failed to queue links. Run: npm run db:init' }, { status: 500 });
  }
}
