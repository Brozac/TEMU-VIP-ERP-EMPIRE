import { NextResponse } from 'next/server';
import pool from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface DispatchRow {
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
  ordered_at: Date | null;
  sent_at: Date | null;
}

const SELECT = `
  SELECT po.po_number AS id, po.order_id, po.sku, po.order_sku, p.title, po.variant_name,
         po.quantity, po.unit_cost, COALESCE(po.store_type, p.store_type) AS store_type, p.image_url,
         COALESCE(p.product_details->>'source_url', p.product_details->>'url',
                  p.product_details->>'link_1688') AS source_url,
         COALESCE(po.ordered_at, po.order_date::timestamptz) AS ordered_at, po.sent_at
  FROM purchase_orders po
  LEFT JOIN products p ON p.sku = po.sku`;

// طلبية ألغيت أو استُرجعت لا تُرسل أبداً
const NOT_CANCELLED = `NOT EXISTS (
  SELECT 1 FROM temu_sales s
  WHERE s.order_id = po.order_id AND s.sku = po.order_sku
    AND (LOWER(s.order_status) LIKE '%cancel%' OR LOWER(s.order_status) LIKE '%refund%'))`;

async function loadDrafts() {
  const result = await pool.query<DispatchRow>(
    `${SELECT} WHERE po.status = 'JIT_DRAFT' AND ${NOT_CANCELLED} ORDER BY ordered_at ASC, po.po_number`
  );
  return result.rows;
}

function csvCell(value: unknown) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  try {
    const drafts = await loadDrafts();

    if (new URL(request.url).searchParams.get('format') === 'csv') {
      const header = ['PO', 'Temu Order 订单号', 'Store', 'Product 产品', 'Variant 规格', 'Qty 数量', '1688 Link', 'Image'];
      const lines = drafts
        .filter((row) => row.sku)
        .map((row) =>
          [row.id, row.order_id, row.store_type, row.title, row.variant_name, row.quantity, row.source_url, row.image_url]
            .map(csvCell)
            .join(',')
        );
      return new NextResponse(`\uFEFF${[header.map(csvCell).join(','), ...lines].join('\r\n')}\r\n`, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="supplier_orders_${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    const sent = await pool.query<DispatchRow>(
      `${SELECT} WHERE po.status = 'ORDERED' AND po.order_id IS NOT NULL
       ORDER BY po.updated_at DESC LIMIT 50`
    );
    return NextResponse.json({
      drafts,
      sent: sent.rows,
      config: {
        telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_SUPPLIER_CHAT_ID),
        autoJit: process.env.AUTO_JIT_ENABLED !== 'false',
        jitStatusesA: Boolean(process.env.TEMU_JIT_ELIGIBLE_ORDER_STATUSES_A?.trim()),
        jitStatusesB: Boolean(process.env.TEMU_JIT_ELIGIBLE_ORDER_STATUSES_B?.trim()),
      },
    });
  } catch (error) {
    console.error('Dispatch list failed:', error);
    return NextResponse.json({ error: 'تعذّر تحميل الطلبيات. هل شغّلت npm run db:init؟' }, { status: 500 });
  }
}

// نحجز الصفوف ذرّياً قبل الإرسال حتى لا تُرسل الطلبية مرتين عند الضغط المتكرر
async function claim(ids: string[]) {
  const claimed = await pool.query<{ id: string }>(
    `UPDATE purchase_orders po SET status = 'ORDERED', updated_at = NOW()
     WHERE po.po_number = ANY($1) AND po.status = 'JIT_DRAFT' AND po.sku IS NOT NULL AND ${NOT_CANCELLED}
     RETURNING po.po_number AS id`,
    [ids]
  );
  return claimed.rows.map((row) => row.id);
}

function describe(row: DispatchRow) {
  return [
    `PO: ${row.id}`,
    `订单 Order: ${row.order_id ?? '-'} (Store ${row.store_type ?? '-'})`,
    `产品 Product: ${(row.title ?? '').slice(0, 200)}`,
    row.variant_name ? `规格 Variant: ${row.variant_name.slice(0, 200)}` : null,
    `数量 Qty: ${row.quantity}`,
    row.source_url ? `1688: ${row.source_url.slice(0, 500)}` : null,
    row.image_url ? `图片 Image: ${row.image_url.slice(0, 500)}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

async function sendTelegram(text: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: process.env.TELEGRAM_SUPPLIER_CHAT_ID, text }),
      signal: AbortSignal.timeout(20000),
    });
    if (response.ok) return;
    if (response.status !== 429) throw new Error(`Telegram HTTP ${response.status}`);
    const body = await response.json().catch(() => null);
    await new Promise((r) => setTimeout(r, ((body?.parameters?.retry_after ?? 5) + 1) * 1000));
  }
  throw new Error('Telegram rate limit');
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const action = body?.action;
  const ids: string[] = Array.isArray(body?.ids) ? body.ids.filter((id: unknown) => typeof id === 'string') : [];
  if (!['send', 'mark'].includes(action) || ids.length === 0 || ids.length > 1000) {
    return NextResponse.json({ error: 'طلب غير صالح.' }, { status: 400 });
  }
  if (action === 'send' && !(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_SUPPLIER_CHAT_ID)) {
    return NextResponse.json({ error: 'أضف TELEGRAM_BOT_TOKEN و TELEGRAM_SUPPLIER_CHAT_ID في ملف .env' }, { status: 400 });
  }

  let claimed: string[] = [];
  const delivered: string[] = [];
  try {
    claimed = await claim(ids);

    if (action === 'send' && claimed.length > 0) {
      const rows = await pool.query<DispatchRow>(
        `${SELECT} WHERE po.po_number = ANY($1) ORDER BY ordered_at ASC, po.po_number`,
        [claimed]
      );
      // رسائل مجمّعة ضمن حد تيليجرام (4096 حرفاً)
      const chunks: { text: string; ids: string[] }[] = [];
      for (const row of rows.rows) {
        const block = describe(row);
        const last = chunks[chunks.length - 1];
        if (last && last.text.length + block.length < 3800) {
          last.text += `\n\n――――――――\n\n${block}`;
          last.ids.push(row.id);
        } else {
          chunks.push({ text: `📦 新订单 New orders\n\n${block}`, ids: [row.id] });
        }
      }
      for (const chunk of chunks) {
        await sendTelegram(chunk.text);
        delivered.push(...chunk.ids);
        await pool.query('UPDATE purchase_orders SET sent_at = NOW() WHERE po_number = ANY($1)', [chunk.ids]);
      }
    } else if (claimed.length > 0) {
      await pool.query('UPDATE purchase_orders SET sent_at = NOW() WHERE po_number = ANY($1)', [claimed]);
      delivered.push(...claimed);
    }

    return NextResponse.json({ count: delivered.length });
  } catch (error) {
    console.error('Dispatch failed:', error instanceof Error ? error.message : error);
    const unsent = claimed.filter((id) => !delivered.includes(id));
    if (unsent.length > 0) {
      await pool.query(
        `UPDATE purchase_orders SET status = 'JIT_DRAFT' WHERE po_number = ANY($1) AND status = 'ORDERED' AND sent_at IS NULL`,
        [unsent]
      );
    }
    return NextResponse.json(
      { error: `فشل الإرسال بعد ${delivered.length} طلبية. الباقي رجع للقائمة، أعد المحاولة.` },
      { status: 502 }
    );
  }
}
