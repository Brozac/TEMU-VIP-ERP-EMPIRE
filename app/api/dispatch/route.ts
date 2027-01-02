import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import { SELECT, loadDrafts, markSent, sendToSuppliers, type DispatchRow } from '@/lib/dispatch';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function csvCell(value: unknown) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  try {
    const drafts = await loadDrafts();
    const params = new URL(request.url).searchParams;

    if (params.get('format') === 'csv') {
      const supplier = Number(params.get('supplier')) || null;
      const header = ['PO', 'Temu Order 订单号', 'Store', 'Supplier 供应商', 'Product 产品', 'Variant 规格', 'Qty 数量', '1688 Link', 'Image'];
      const lines = drafts
        .filter((row) => row.sku && row.supplier_status !== 'blocked' && (!supplier || row.supplier_id === supplier))
        .map((row) =>
          [row.id, row.order_id, row.store_type, row.supplier_name, row.title, row.variant_name, row.quantity, row.source_url, row.image_url]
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
    const suppliers = await pool.query(
      `SELECT id, name, last_error FROM suppliers ORDER BY name`
    );
    return NextResponse.json({
      drafts,
      sent: sent.rows,
      suppliers: suppliers.rows,
      config: {
        telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN),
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

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const action = body?.action;
  const ids: string[] = Array.isArray(body?.ids) ? body.ids.filter((id: unknown) => typeof id === 'string') : [];
  if (!['send', 'mark'].includes(action) || ids.length === 0 || ids.length > 1000) {
    return NextResponse.json({ error: 'طلب غير صالح.' }, { status: 400 });
  }
  if (action === 'send' && !process.env.TELEGRAM_BOT_TOKEN) {
    return NextResponse.json({ error: 'أضف TELEGRAM_BOT_TOKEN في ملف .env' }, { status: 400 });
  }

  try {
    const result = action === 'send' ? await sendToSuppliers(ids) : await markSent(ids);
    if (result.failed.length > 0) {
      return NextResponse.json(
        { error: `أُرسلت ${result.count}. فشل الإرسال إلى: ${result.failed.join('، ')}. تحقق من رقم المحادثة.` },
        { status: 502 }
      );
    }
    return NextResponse.json({ count: result.count });
  } catch (error) {
    console.error('Dispatch failed:', error);
    return NextResponse.json({ error: 'فشل الإرسال. تحقق من قائمة المُرسلة قبل الإعادة.' }, { status: 500 });
  }
}
