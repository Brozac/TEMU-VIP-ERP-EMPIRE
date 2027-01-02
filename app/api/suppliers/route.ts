import { NextResponse } from 'next/server';
import pool from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

function parseSupplier(body: Record<string, unknown> | null) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const chatId = typeof body?.chatId === 'string' ? body.chatId.trim() : '';
  if (!name || name.length > 120) return { error: 'اكتب اسم المورّد.' };
  if (chatId && !/^-?\d{3,20}$/.test(chatId)) return { error: 'رقم محادثة Telegram أرقام فقط (قد يبدأ بـ -).' };
  const status = ['pending', 'trusted', 'blocked'].includes(body?.status as string) ? (body?.status as string) : 'pending';
  return { name, chatId: chatId || null, autoSend: body?.autoSend !== false, status };
}

async function guard(work: () => Promise<Response>) {
  try {
    return await work();
  } catch (error) {
    if ((error as { code?: string })?.code === '23505') return bad('هذا الاسم مسجّل من قبل.', 409);
    if ((error as { code?: string })?.code === '23503') return bad('المورّد غير موجود.', 404);
    console.error('Suppliers request failed:', error);
    return bad('خطأ في السيرفر. هل شغّلت npm run db:init؟', 500);
  }
}

export async function GET() {
  return guard(async () => {
    const suppliers = await pool.query(
      `SELECT s.id, s.name, s.telegram_chat_id AS "chatId", s.auto_send AS "autoSend", s.last_error AS "lastError",
              s.status, COUNT(p.sku)::int AS products,
              MIN(p.product_details->>'source_url') AS "sampleUrl"
       FROM suppliers s LEFT JOIN products p ON p.supplier_id = s.id
       GROUP BY s.id ORDER BY s.name`
    );
    const products = await pool.query(
      `SELECT sku, title, store_type, image_url, supplier_id FROM products
       ORDER BY (supplier_id IS NULL) DESC, created_at DESC LIMIT 1000`
    );
    return NextResponse.json({ suppliers: suppliers.rows, products: products.rows });
  });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (body?.action === 'backfill') return guard(backfill);
  const data = parseSupplier(body);
  if ('error' in data) return bad(data.error!);
  return guard(async () => {
    await pool.query('INSERT INTO suppliers (name, telegram_chat_id, auto_send, status) VALUES ($1, $2, $3, $4)', [
      data.name, data.chatId, data.autoSend, data.status,
    ]);
    return NextResponse.json({ success: true }, { status: 201 });
  });
}

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const data = parseSupplier(body);
  if ('error' in data) return bad(data.error!);
  const id = Number(body.id);
  if (!Number.isInteger(id)) return bad('مورّد غير صالح.');
  return guard(async () => {
    // إعادة تفعيل التلقائي تبدأ من الآن، وتعديل البيانات يمسح آخر خطأ
    await pool.query(
      `UPDATE suppliers SET name = $2, telegram_chat_id = $3,
         auto_since = CASE WHEN $4 AND (NOT auto_send OR telegram_chat_id IS NULL) THEN NOW()
                           WHEN $5 = 'trusted' AND status <> 'trusted' THEN NOW() ELSE auto_since END,
         status = $5,
         auto_send = $4, last_error = NULL, failed_at = NULL
       WHERE id = $1`,
      [id, data.name, data.chatId, data.autoSend, data.status]
    );
    return NextResponse.json({ success: true });
  });
}

// إعادة استيراد روابط المنتجات بلا مورّد لجلب بائعيها من 1688
async function backfill() {
  const result = await pool.query(
    `INSERT INTO import_queue (product_id, url, store_type)
     SELECT DISTINCT ON (offer) offer, 'https://detail.1688.com/offer/' || offer || '.html', store_type
     FROM (
       SELECT substring(product_details->>'source_url' from '(?:offer/|itemId=|offerId=)([0-9]{6,30})') AS offer,
              CASE WHEN store_type = 'A' THEN 'A' ELSE 'B' END AS store_type
       FROM products WHERE supplier_id IS NULL
     ) missing
     WHERE offer IS NOT NULL
     ON CONFLICT (product_id) DO UPDATE
     SET status = 'pending', attempts = 0, error = NULL, supplier_id = NULL, updated_at = NOW()
     WHERE import_queue.status <> 'pending'`
  );
  return NextResponse.json({ queued: result.rowCount });
}

// ربط منتجات بمورّد (أو فك الربط)
export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  const skus: string[] = Array.isArray(body?.skus) ? body.skus.filter((s: unknown) => typeof s === 'string') : [];
  const supplierId = body?.supplierId === null ? null : Number(body?.supplierId);
  if (skus.length === 0 || skus.length > 1000 || (supplierId !== null && !Number.isInteger(supplierId))) {
    return bad('طلب غير صالح.');
  }
  return guard(async () => {
    await pool.query('UPDATE products SET supplier_id = $2 WHERE sku = ANY($1)', [skus, supplierId]);
    return NextResponse.json({ success: true });
  });
}

export async function DELETE(request: Request) {
  const id = Number(new URL(request.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return bad('مورّد غير صالح.');
  return guard(async () => {
    await pool.query('DELETE FROM suppliers WHERE id = $1', [id]);
    return NextResponse.json({ success: true });
  });
}
