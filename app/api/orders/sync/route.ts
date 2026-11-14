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
const ACCESS_TOKEN = process.env.TEMU_ACCESS_TOKEN;
const BASE_URL = process.env.TEMU_BASE_URL || 'https://openapi-b-global.temu.com/openapi/router';

// مضاعفات التسعير القانونية للإمبراطورية
const MULTIPLIER_STORE_B = parseFloat(process.env.STORE_B_MULTIPLIER || '3.0');
const MULTIPLIER_STORE_A = parseFloat(process.env.STORE_A_MULTIPLIER || '1.8');

function generateSign(params: any, secret: string) {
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

function parseTemuDate(rawTime: any): Date {
  if (!rawTime) return new Date();
  if (typeof rawTime === 'number') {
    return rawTime > 1e11 ? new Date(rawTime) : new Date(rawTime * 1000);
  }
  const d = new Date(rawTime);
  return isNaN(d.getTime()) ? new Date() : d;
}

export async function POST(req: Request) {
  if (!APP_KEY || !ACCESS_TOKEN || !APP_SECRET) {
    return NextResponse.json({ error: 'Temu credentials missing in .env' }, { status: 500 });
  }

  try {
    // 1️⃣ جلب الطلبيات من تيمو أولاً دون حجز الداتابيز
    const ts = Math.floor(Date.now() / 1000);
    const params: any = {
      type: 'bg.local.order.list.get',
      app_key: APP_KEY,
      access_token: ACCESS_TOKEN,
      timestamp: String(ts),
      data_type: 'JSON',
      start_time: String(ts - 86400), // آخر 24 ساعة
      end_time: String(ts)
    };
    params.sign = generateSign(params, APP_SECRET);

    const response = await fetch(BASE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    
    const result = await response.json();

    if (result.error_response) {
      throw new Error(`Temu API Error [${result.error_response.error_code}]: ${result.error_response.error_msg}`);
    }

    const responseKey = Object.keys(result).find(k => k.includes('order') && k.includes('response')) || 'order_list_get_response';
    const orders = result[responseKey]?.order_list || result?.order_list || [];
    
    if (orders.length === 0) {
      return NextResponse.json({ success: true, count: 0, message: 'No orders found in last 24h' });
    }

    // 2️⃣ الآن فقط نحجز اتصال قاعدة البيانات ونفتح Transaction سريعة
    const client = await pool.connect();
    let syncedCount = 0;

    try {
      await client.query('BEGIN');

      for (const order of orders) {
        // 🛡️ استخراج SKU البائع الخارجي الحقيقي (تجنب الـ Internal ID)
        const rawSku = order.sku_sn || order.out_sku_sn || order.external_sku || order.sku_id || 'UNKNOWN';
        const orderId = String(order.order_sn || order.order_id);
        const quantity = parseInt(order.goods_count || order.quantity || '1', 10);
        const gross = parseFloat(order.order_amount || order.goods_price || '0');
        const orderStatus = order.status_str || order.order_status || 'PROCESSING';
        const orderDate = parseTemuDate(order.created_time || order.create_time);

        // 🌟 الفرز الديناميكي: معرفة المتجر وسعر التكلفة من الـ Database
        const productRes = await client.query(
          'SELECT store_type, selling_price FROM products WHERE sku = $1', 
          [rawSku]
        );
        
        let detectedStore = 'B';
        let sellingPrice = gross > 0 ? (gross / quantity) : 10.0;

        if (productRes.rows.length > 0) {
          detectedStore = productRes.rows[0].store_type || 'B';
          sellingPrice = parseFloat(productRes.rows[0].selling_price) || sellingPrice;
        }

        // 🛡️ حساب التكلفة والربح الصافي الحقيقي على حساب قوانين البزنس
        const multiplier = detectedStore === 'B' ? MULTIPLIER_STORE_B : MULTIPLIER_STORE_A;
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

    } catch (dbErr: any) {
      await client.query('ROLLBACK');
      throw dbErr;
    } finally {
      client.release();
    }

  } catch (error: any) {
    console.error('❌ Sync Sales Error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}