import { NextResponse } from 'next/server';
import { Pool } from 'pg';
import crypto from 'crypto';

// 🛡️ إجبار Next.js على تشغيل بيئة Node.js كاملة
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const pool = new Pool({ 
  connectionString: process.env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 10000 
});

const APP_KEY = process.env.TEMU_APP_KEY;
const APP_SECRET = process.env.TEMU_APP_SECRET || '';
const BASE_URL = process.env.TEMU_BASE_URL || 'https://openapi-b-global.temu.com/openapi/router';

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

// مضاعفات التسعير القانونية للإمبراطورية
function generateSign(params: JsonRecord, secret: string) {
  const sortedKeys = Object.keys(params).sort();
  let signStr = '';
  for (const key of sortedKeys) {
    if (key === 'sign') continue;
    const val = params[key];
    if (val !== undefined && val !== null && val !== '') {
      signStr += `${key}${typeof val === 'object' ? JSON.stringify(val) : val}`;
    }
  }
  signStr += secret;
  return crypto.createHash('md5').update(signStr, 'utf8').digest('hex').toUpperCase();
}

function parseTemuDate(rawTime: unknown): Date {
  if (!rawTime) return new Date();
  if (typeof rawTime === 'number') {
    return rawTime > 1e11 ? new Date(rawTime) : new Date(rawTime * 1000);
  }
  if (typeof rawTime !== 'string') return new Date();
  const d = new Date(rawTime);
  return isNaN(d.getTime()) ? new Date() : d;
}

export async function POST(request: Request) {
  let body: JsonRecord = {};
  const rawBody = await request.text();
  if (rawBody.trim()) {
    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }
    const parsedRecord = asRecord(parsedBody);
    if (!parsedRecord) {
      return NextResponse.json({ error: 'Request body must be a JSON object.' }, { status: 400 });
    }
    body = parsedRecord;
  }

  const requestedStore = body.store === undefined ? 'B' : body.store;
  if (requestedStore !== 'A' && requestedStore !== 'B') {
    return NextResponse.json({ error: 'Store must be A or B.' }, { status: 400 });
  }
  const store = requestedStore;
  const accessToken = process.env[`TEMU_ACCESS_TOKEN_${store}`];
  const mallId = process.env[`TEMU_MALL_ID_${store}`];
  const configuredLookbackHours = Number.parseInt(process.env.AUTO_HARVEST_HOURS || '24', 10);
  const lookbackHours = Number.isInteger(configuredLookbackHours) &&
      configuredLookbackHours > 0 &&
      configuredLookbackHours <= 720
    ? configuredLookbackHours
    : 24;

  if (!APP_KEY || !accessToken || !mallId || !APP_SECRET) {
    return NextResponse.json({ error: `Temu credentials for Store ${store} are missing in .env.` }, { status: 500 });
  }

  try {
    // 1️⃣ جلب الطلبيات من تيمو أولاً دون حجز الداتابيز
    const ts = Math.floor(Date.now() / 1000);
    const params: JsonRecord = {
      type: 'bg.order.list.v2.get',
      app_key: APP_KEY,
      access_token: accessToken,
      mall_id: String(mallId),
      timestamp: String(ts),
      data_type: 'JSON',
      start_time: String(ts - lookbackHours * 3600),
      end_time: String(ts),
      page: '1',
      page_size: '100'
    };
    params.sign = generateSign(params, APP_SECRET);

    const response = await fetch(BASE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!response.ok) throw new Error(`Temu API returned HTTP ${response.status}`);

    const result = asRecord(await response.json()) || {};

    const errorResponse = asRecord(result.error_response);
    if (errorResponse) {
      throw new Error(`Temu API Error [${String(errorResponse.error_code || 'unknown')}]: ${String(errorResponse.error_msg || 'Request failed')}`);
    }

    const responseKey = Object.keys(result).find(k => k.includes('order') && k.includes('response')) || 'order_list_get_response';
    const orderResponse = asRecord(result[responseKey]);
    const orders = Array.isArray(orderResponse?.order_list)
      ? orderResponse.order_list
      : (Array.isArray(result.order_list) ? result.order_list : []);
    
    if (orders.length === 0) {
      return NextResponse.json({ success: true, count: 0, message: 'No orders found in last 24h' });
    }

    // 2️⃣ الآن فقط نحجز اتصال قاعدة البيانات ونفتح Transaction سريعة
    const client = await pool.connect();
    let syncedCount = 0;

    try {
      await client.query('BEGIN');

      for (const rawOrder of orders) {
        const order = asRecord(rawOrder);
        if (!order) continue;

        // 🛡️ استخراج SKU البائع الخارجي الحقيقي (تجنب الـ Internal ID)
        const skuValue = order.sku_sn || order.out_sku_sn || order.external_sku || order.sku_id;
        const rawSku = typeof skuValue === 'string' || typeof skuValue === 'number' ? String(skuValue) : '';
        const orderValue = order.order_sn || order.order_id;
        const orderId = typeof orderValue === 'string' || typeof orderValue === 'number' ? String(orderValue) : '';
        const quantity = Number.parseInt(String(order.goods_count || order.quantity || '1'), 10);
        const gross = Number.parseFloat(String(order.order_amount || order.goods_price || '0'));
        const statusValue = order.status_str || order.order_status;
        const orderStatus = typeof statusValue === 'string' ? statusValue : 'PROCESSING';
        const orderDate = parseTemuDate(order.created_time || order.create_time);
        if (!rawSku || !orderId || !Number.isInteger(quantity) || quantity <= 0 ||
            !Number.isFinite(gross) || gross < 0) {
          console.warn('Skipping Temu order with invalid order ID, SKU, quantity, or amount.');
          continue;
        }

        // 🌟 الفرز الديناميكي: معرفة المتجر وسعر التكلفة من الـ Database
        const productRes = await client.query(
          'SELECT store_type, selling_price FROM products WHERE sku = $1', 
          [rawSku]
        );
        
        let detectedStore: 'A' | 'B' = store;
        let sellingPrice = gross > 0 ? (gross / quantity) : 10.0;

        if (productRes.rows.length > 0) {
          detectedStore = productRes.rows[0].store_type === 'A' ? 'A' : 'B';
          sellingPrice = parseFloat(productRes.rows[0].selling_price) || sellingPrice;
        }

        // 🛡️ حساب التكلفة والربح الصافي الحقيقي على حساب قوانين البزنس
        const configuredMultiplier = detectedStore === 'B'
          ? Number.parseFloat(process.env.STORE_B_MULTIPLIER || '3.0')
          : Number.parseFloat(process.env.STORE_A_MULTIPLIER || '1.8');
        const multiplier = Number.isFinite(configuredMultiplier) && configuredMultiplier > 0
          ? configuredMultiplier
          : (detectedStore === 'B' ? 3.0 : 1.8);
        const unitCost = sellingPrice / multiplier;
        const cogs = unitCost * quantity;
        
        // تقدير رسوم المنصة بـ 10% إلى 15% إذا لم تأتِ مفصلة
        const estimatedPlatformFee = gross * 0.12;
        let netProfit = gross - cogs - estimatedPlatformFee;

        // إذا كان الطلب ملغياً أو مسترجعاً، الربح يصفر
        if (orderStatus.toLowerCase().includes('refund') || orderStatus.toLowerCase().includes('cancel')) {
          netProfit = -estimatedPlatformFee;
        }

        // 🛡️ الـ UPSERT المحصن بـ (order_id, sku) الصحيح
        await client.query(`
          INSERT INTO temu_sales (
            order_id, sku, quantity, gross_revenue, 
            platform_fee, cogs, net_profit, order_status, 
            store_type, order_date
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          ON CONFLICT (order_id, sku) DO UPDATE 
          SET order_status = EXCLUDED.order_status,
              gross_revenue = EXCLUDED.gross_revenue,
              net_profit = EXCLUDED.net_profit,
              cogs = EXCLUDED.cogs,
              updated_at = CURRENT_TIMESTAMP
        `, [
          orderId, 
          rawSku, 
          quantity, 
          gross, 
          estimatedPlatformFee,
          cogs,
          netProfit, 
          orderStatus, 
          detectedStore, 
          orderDate
        ]);

        syncedCount++;
      }

      await client.query('COMMIT');
      return NextResponse.json({ success: true, count: syncedCount });

    } catch (dbErr: unknown) {
      await client.query('ROLLBACK');
      throw dbErr;
    } finally {
      client.release();
    }

  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unexpected order synchronization failure.';
    console.error('❌ Sync Sales Error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}