import pool from '@/lib/db';

export interface DispatchRow {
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
  supplier_id: number | null;
  supplier_name: string | null;
  supplier_telegram: boolean;
  supplier_status: 'pending' | 'trusted' | 'blocked' | null;
}

// المورّد المعروض: للمسودات من المنتج (حتى يسري تغيير الربط)، وللمُرسلة من سجل الأمر
export const SELECT = `
  SELECT po.po_number AS id, po.order_id, po.sku, po.order_sku, p.title, po.variant_name,
         po.quantity, po.unit_cost, COALESCE(po.store_type, p.store_type) AS store_type, p.image_url,
         COALESCE(p.product_details->>'source_url', p.product_details->>'url',
                  p.product_details->>'link_1688') AS source_url,
         COALESCE(po.ordered_at, po.order_date::timestamptz) AS ordered_at, po.sent_at,
         s.id AS supplier_id,
         CASE WHEN po.status = 'JIT_DRAFT' THEN s.name ELSE po.supplier_name END AS supplier_name,
         COALESCE(s.telegram_chat_id, '') <> '' AS supplier_telegram, s.status AS supplier_status
  FROM purchase_orders po
  LEFT JOIN products p ON p.sku = po.sku
  LEFT JOIN suppliers s ON s.id = p.supplier_id`;

// طلبية ألغيت أو استُرجعت لا تُرسل أبداً
export const NOT_CANCELLED = `NOT EXISTS (
  SELECT 1 FROM temu_sales t
  WHERE t.order_id = po.order_id AND t.sku = po.order_sku
    AND (LOWER(t.order_status) LIKE '%cancel%' OR LOWER(t.order_status) LIKE '%refund%'))`;

// مورّد محظور لا تصله طلبية بأي طريقة
const NOT_BLOCKED = `NOT EXISTS (
  SELECT 1 FROM products bp JOIN suppliers bs ON bs.id = bp.supplier_id
  WHERE bp.sku = po.sku AND bs.status = 'blocked')`;

export async function loadDrafts() {
  const result = await pool.query<DispatchRow>(
    `${SELECT} WHERE po.status = 'JIT_DRAFT' AND ${NOT_CANCELLED} ORDER BY ordered_at ASC, po.po_number`
  );
  return result.rows;
}

// نحجز الصفوف ذرّياً قبل الإرسال حتى لا تُرسل الطلبية مرتين (زر + تلقائي)
async function claim(ids: string[]) {
  const claimed = await pool.query<{ id: string }>(
    `UPDATE purchase_orders po SET status = 'ORDERED', updated_at = NOW()
     WHERE po.po_number = ANY($1) AND po.status = 'JIT_DRAFT' AND po.sku IS NOT NULL AND ${NOT_CANCELLED} AND ${NOT_BLOCKED}
     RETURNING po.po_number AS id`,
    [ids]
  );
  return claimed.rows.map((row) => row.id);
}

async function release(ids: string[]) {
  if (ids.length === 0) return;
  await pool.query(
    `UPDATE purchase_orders SET status = 'JIT_DRAFT' WHERE po_number = ANY($1) AND status = 'ORDERED' AND sent_at IS NULL`,
    [ids]
  );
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

async function sendTelegram(chatId: string, text: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(20000),
    });
    if (response.ok) return;
    if (response.status !== 429) throw new Error(`Telegram HTTP ${response.status}`);
    const body = await response.json().catch(() => null);
    await new Promise((r) => setTimeout(r, ((body?.parameters?.retry_after ?? 5) + 1) * 1000));
  }
  throw new Error('Telegram rate limit');
}

// يرسل كل طلبية إلى مورّدها. فشل مورّد لا يوقف البقية
export async function sendToSuppliers(ids: string[]) {
  const suppliers = await pool.query<{ id: number; name: string; telegram_chat_id: string }>(
    `SELECT id, name, telegram_chat_id FROM suppliers WHERE COALESCE(telegram_chat_id, '') <> ''`
  );
  let count = 0;
  const failed: string[] = [];

  for (const supplier of suppliers.rows) {
    const own = await pool.query<{ id: string }>(
      `SELECT po.po_number AS id FROM purchase_orders po JOIN products p ON p.sku = po.sku
       WHERE po.po_number = ANY($1) AND p.supplier_id = $2`,
      [ids, supplier.id]
    );
    if (own.rows.length === 0) continue;

    const claimed = await claim(own.rows.map((row) => row.id));
    if (claimed.length === 0) continue;
    const delivered: string[] = [];
    try {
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
        await sendTelegram(supplier.telegram_chat_id, chunk.text);
        delivered.push(...chunk.ids);
        await pool.query('UPDATE purchase_orders SET sent_at = NOW(), supplier_name = $2 WHERE po_number = ANY($1)', [
          chunk.ids,
          supplier.name,
        ]);
        count += chunk.ids.length;
      }
      await pool.query('UPDATE suppliers SET last_error = NULL, failed_at = NULL WHERE id = $1', [supplier.id]);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Dispatch to supplier ${supplier.id} failed:`, message);
      await release(claimed.filter((id) => !delivered.includes(id)));
      await pool.query('UPDATE suppliers SET last_error = $2, failed_at = NOW() WHERE id = $1', [supplier.id, message]);
      failed.push(supplier.name);
    }
  }
  return { count, failed };
}

// للمرسلة يدوياً (ملف CSV عبر WeChat مثلاً)
export async function markSent(ids: string[]) {
  const claimed = await claim(ids);
  await pool.query(
    `UPDATE purchase_orders po SET sent_at = NOW(),
       supplier_name = COALESCE((SELECT s.name FROM products p JOIN suppliers s ON s.id = p.supplier_id WHERE p.sku = po.sku), po.supplier_name)
     WHERE po.po_number = ANY($1)`,
    [claimed]
  );
  return { count: claimed.length, failed: [] as string[] };
}

// التلقائي: مسودات المورّدين الذين فعّلوا الإرسال، مع مهلة 10 دقائق بعد أي فشل
export async function autoDispatch() {
  if (!process.env.TELEGRAM_BOT_TOKEN) return { count: 0, failed: [] as string[] };
  const due = await pool.query<{ id: string }>(
    `SELECT po.po_number AS id FROM purchase_orders po
     JOIN products p ON p.sku = po.sku
     JOIN suppliers s ON s.id = p.supplier_id
     WHERE po.status = 'JIT_DRAFT' AND s.status = 'trusted' AND s.auto_send AND COALESCE(s.telegram_chat_id, '') <> ''
       AND po.ordered_at >= s.auto_since
       AND (s.failed_at IS NULL OR s.failed_at < NOW() - INTERVAL '10 minutes')
       AND ${NOT_CANCELLED}`
  );
  if (due.rows.length === 0) return { count: 0, failed: [] as string[] };
  return sendToSuppliers(due.rows.map((row) => row.id));
}
