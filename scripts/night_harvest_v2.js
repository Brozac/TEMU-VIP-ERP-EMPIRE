/**
 * 👑 TEMU VIP EMPIRE — NIGHT HARVEST v3.5 (JIT Auto-PO & Zero-Defect Financial Sync)
 * 
 * Role:
 *   1. Fetches settled orders, calculates COGS, platform fees, and real NET PROFIT.
 *   2. JIT ENGINE: Automatically generates a Purchase Order (PO) in `purchase_orders`
 *      for every new paid order & sends an instant Telegram alert with 1688 link + RMB cost.
 */

const { Pool } = require('pg');
const axios = require('axios');
const crypto = require('crypto');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const logger = require('./utils/logger');
const { sendTelegramAlert } = require('./utils/telegramAlert');

const BASE_URL = process.env.TEMU_BASE_URL || 'https://openapi-b-global.temu.com/openapi/router';

const CONFIG = {
  rateLimitMs: 400,
  maxRetries: 3,
  pageSize: 100,
  defaultHours: 24,
};

const pool = new Pool({ 
  connectionString: process.env.DATABASE_URL, 
  max: 5,
  idleTimeoutMillis: 10000 
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ─── 1. استخراج بيانات ومفاتيح المتجر المستهدف ───
function getStoreCredentials(storeType = 'B') {
  const store = storeType.toUpperCase();
  const appKey = process.env.TEMU_APP_KEY;
  const appSecret = process.env.TEMU_APP_SECRET;
  const accessToken = process.env[`TEMU_ACCESS_TOKEN_${store}`];
  const mallId = process.env[`TEMU_MALL_ID_${store}`];

  const multiplier = store === 'B' 
    ? (parseFloat(process.env.STORE_B_MULTIPLIER) || 3.0) 
    : (parseFloat(process.env.STORE_A_MULTIPLIER) || 1.8);

  return { appKey, appSecret, accessToken, mallId, store, multiplier };
}

// ─── 2. توقيع الطلبات ───
function generateSign(params, secret) {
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

function buildPayload(apiType, data, creds) {
  const ts = Math.floor(Date.now() / 1000);
  const params = {
    type: apiType,
    app_key: creds.appKey,
    access_token: creds.accessToken,
    timestamp: String(ts),
    data_type: 'JSON',
    ...data
  };

  if (creds.mallId && !params.mall_id) {
    params.mall_id = String(creds.mallId);
  }

  params.sign = generateSign(params, creds.appSecret);
  return params;
}

// ─── 3. استدعاء API مع حماية Throttling ───
async function callAPI(apiType, data, creds, retry = 0) {
  try {
    const res = await axios.post(BASE_URL, buildPayload(apiType, data, creds), {
      headers: { 'Content-Type': 'application/json' },
      timeout: 30000
    });
    const result = res.data;
    if (result.error_response) {
      const err = result.error_response;
      throw new Error(`Temu API [${err.error_code}]: ${err.error_msg}`);
    }
    return result;
  } catch (err) {
    if (retry < CONFIG.maxRetries && (!err.response || err.response.status >= 500 || err.response.status === 429)) {
      const backoff = Math.pow(2, retry) * 1200;
      logger.warn(`Temu Harvest Throttled. Backing off ${backoff}ms (Attempt ${retry + 1})...`);
      await sleep(backoff);
      return callAPI(apiType, data, creds, retry + 1);
    }
    throw err;
  }
}

function parseTemuDate(rawTime) {
  if (!rawTime) return new Date();
  if (typeof rawTime === 'number') {
    return rawTime > 1e11 ? new Date(rawTime) : new Date(rawTime * 1000);
  }
  const parsed = new Date(rawTime);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}
// ─── 4. جلب جميع الطلبات للنافذة الزمنية ───
async function fetchAllOrders(startTime, endTime, creds) {
  const allOrders = [];
  let page = 1;
  let hasMore = true;

  logger.info(`📥 Pulling orders for Store [${creds.store}]...`);

  while (hasMore) {
    await sleep(CONFIG.rateLimitMs);
    try {
      const result = await callAPI('bg.order.list.v2.get', {
        start_time: String(startTime),
        end_time: String(endTime),
        page: String(page),
        page_size: String(CONFIG.pageSize)
      }, creds);

      const key = Object.keys(result).find(k => k.includes('order') && k.includes('list'));
      const data = result[key] || result;
      const orders = data?.order_list || data?.orders || data?.data?.order_list || [];

      if (!orders || orders.length === 0) break;
      allOrders.push(...orders);
      hasMore = orders.length === CONFIG.pageSize;
      logger.info(`📄 Page ${page}: +${orders.length} orders (Accumulated: ${allOrders.length})`);
      page++;
    } catch (err) {
      logger.error('Failed to fetch orders page', { page, error: err.message });
      break;
    }
  }
  return allOrders;
}

// مطابقة SKU الطلبية مع المنتج: تطابق تام أولاً، ثم بعد حذف لاحقة المتغير
// التي تضيفها ملفات CSV (-V2 أو -2 أو -01)
async function findProduct(client, skuSn, storeType) {
  const sql = 'SELECT sku, title, selling_price, store_type, product_details, variants FROM products WHERE sku = $1 AND store_type = $2';
  const exact = await client.query(sql, [String(skuSn), storeType]);
  if (exact.rows.length) return { product: exact.rows[0], variantName: null };

  const match = String(skuSn).match(/^(.+)-V?(\d{1,3})$/);
  if (!match) return { product: null, variantName: null };
  const base = await client.query(sql, [match[1], storeType]);
  if (!base.rows.length) return { product: null, variantName: null };

  const product = base.rows[0];
  let variants = product.variants;
  try {
    if (typeof variants === 'string') variants = JSON.parse(variants);
  } catch {
    variants = null;
  }
  const variant = Array.isArray(variants) ? variants[Number(match[2]) - 1] : null;
  return { product, variantName: variant?.name || null };
}

// ─── 5. المحرك المالي الرئيسي + محرك أوامر الشراء JIT ───
async function harvest() {
  const hoursArg = process.argv.find(a => a.startsWith('--hours='));
  const HARVEST_HOURS = hoursArg ? parseInt(hoursArg.split('=')[1], 10) : CONFIG.defaultHours;
  
  const storeArg = process.argv.find(a => a.startsWith('--store='));
  const TARGET_STORE = storeArg ? storeArg.split('=')[1].toUpperCase() : (process.env.STORE_TYPE || 'B');
  if (!['A', 'B'].includes(TARGET_STORE)) {
    logger.error(`❌ Invalid store [${TARGET_STORE}]. Use --store=A or --store=B.`);
    process.exit(1);
  }

  const creds = getStoreCredentials(TARGET_STORE);

  if (!creds.appKey || !creds.appSecret || !creds.accessToken || !creds.mallId) {
    logger.error(`❌ Cannot harvest. Incomplete credentials for Store [${TARGET_STORE}].`);
    process.exit(1);
  }

  const eligiblePaymentStatuses = new Set(
    (process.env[`TEMU_JIT_ELIGIBLE_ORDER_STATUSES_${TARGET_STORE}`] || '')
      .split(',')
      .map(status => status.trim().toUpperCase())
      .filter(Boolean)
  );

  logger.info('══════════════════════════════════════════════════');
  logger.info(`  💰 NIGHT HARVEST v3.5 (JIT MODE) — STORE [${TARGET_STORE}]`);
  logger.info(`  🕒 Time Window: Last ${HARVEST_HOURS} Hours | Multiplier: ${creds.multiplier}x`);
  logger.info('══════════════════════════════════════════════════');

  const now = new Date();
  const windowStart = new Date(now.getTime() - HARVEST_HOURS * 60 * 60 * 1000);
  const startTime = Math.floor(windowStart.getTime() / 1000);
  const endTime = Math.floor(now.getTime() / 1000);
  const rmbRate = parseFloat(process.env.RMB_EXCHANGE_RATE) || 7.20;

  try {
    // 🛡️ المرحلة الأولى: جمع البيانات الخارجية في الذاكرة
    const orders = await fetchAllOrders(startTime, endTime, creds);
    if (orders.length === 0) {
      logger.info(`ℹ️ No orders found in the last ${HARVEST_HOURS} hours for Store [${TARGET_STORE}].`);
      return;
    }

    logger.info(`🔍 Processing financials & JIT triggers for ${orders.length} orders...`);
    const salesRecords = [];

    for (let i = 0; i < orders.length; i++) {
      const order = orders[i];
      const orderId = order.order_id || order.orderId || order.order_sn;
      if (!orderId) continue;

      try {
        await sleep(CONFIG.rateLimitMs);
        const detailRes = await callAPI('bg.order.detail.v2.get', { order_id: String(orderId) }, creds);
        const detailKey = Object.keys(detailRes).find(k => k.includes('detail') || k.includes('order'));
        const detail = detailRes[detailKey] || detailRes;
        const skuList = detail?.sku_list || detail?.skus || detail?.items || [];
        if (!skuList.length) continue;

        await sleep(CONFIG.rateLimitMs);
        let grossRevenue = 0;
        let platformFee = 0;

        try {
          const amountRes = await callAPI('temu.order.amount.v2.query', { order_id: String(orderId) }, creds);
          const amountKey = Object.keys(amountRes).find(k => k.includes('amount') || k.includes('order'));
          const amount = amountRes[amountKey] || amountRes;
          grossRevenue = parseFloat(amount?.total_amount || amount?.gross_revenue || amount?.order_amount || 0);
          platformFee = parseFloat(amount?.platform_fee || amount?.fee || amount?.commission || 0);
        } catch {
          grossRevenue = skuList.reduce((sum, s) => 
            sum + (parseFloat(s.price || s.sku_price || 0) * parseInt(s.quantity || s.num || 1, 10)), 0);
        }

        const orderStatus = order.order_status || order.status || 'Completed';
        const paymentStatus = String(
          detail.pay_status || detail.payment_status ||
          order.pay_status || order.payment_status || ''
        ).trim().toUpperCase();
        const orderDate = parseTemuDate(order.create_time || order.created_at || order.order_time);

        const totalSkuValue = skuList.reduce((sum, s) => {
          const price = parseFloat(s.price || s.sku_price || s.goods_price || 0);
          const qty = parseInt(s.quantity || s.num || s.sku_num || 1, 10);
          return sum + (price * qty);
        }, 0) || 1;

        for (const skuItem of skuList) {
          const skuSn = skuItem.sku_sn || skuItem.external_sku || skuItem.sku_id || skuItem.sku_no;
          const quantity = parseInt(skuItem.quantity || skuItem.num || skuItem.sku_num || 1, 10);
          const skuPrice = parseFloat(skuItem.price || skuItem.sku_price || skuItem.goods_price || 0);
          if (!skuSn) continue;

          const skuValue = skuPrice * quantity;
          const valueRatio = skuValue / totalSkuValue;
          const revenueShare = grossRevenue * valueRatio;
          const feeShare = platformFee * valueRatio;
          const actualSellingPrice = quantity > 0 ? (revenueShare / quantity) : 0;
          
          salesRecords.push({
            orderId: String(orderId),
            skuSn,
            quantity,
            revenueShare,
            feeShare,
            actualSellingPrice,
            skuPrice,
            orderStatus,
            paymentStatus,
            orderDate,
            storeType: TARGET_STORE
          });
        }
      } catch (err) {
        logger.error(`Order ${orderId} processing error:`, { error: err.message });
      }
    }
    // تظهر في السجل حتى تعرف ما تكتبه في TEMU_JIT_ELIGIBLE_ORDER_STATUSES
    const seenStatuses = [...new Set(salesRecords.map(r => r.paymentStatus || '(EMPTY)'))];
    logger.info(`💳 Payment statuses returned by Temu for Store [${TARGET_STORE}]: ${seenStatuses.join(', ')}`);

    // 🛡️ المرحلة الثانية: حقن المبيعات وتوليد أوامر الشراء الفورية (JIT Auto-PO)
    const client = await pool.connect();

    let totalRevenue = 0;
    let totalProfit = 0;
    let totalCogs = 0;
    let totalFees = 0;
    let totalSynced = 0;
    const newJitAlerts = [];
    const cancelAlerts = [];

    try {
      await client.query('BEGIN');

      for (const item of salesRecords) {
        const { product: prod, variantName } = await findProduct(client, item.skuSn, item.storeType);

        let referencePrice = item.skuPrice;
        let actualStore = item.storeType;
        let source1688Url = 'Check Dashboard';
        let supplierName = '1688 JIT Supplier';

        if (prod) {
          referencePrice = parseFloat(prod.selling_price) || item.skuPrice;
          actualStore = prod.store_type || item.storeType;

          if (prod.product_details) {
            const details = typeof prod.product_details === 'string' 
              ? JSON.parse(prod.product_details) 
              : prod.product_details;
            if (details.source_url || details.url || details.link_1688) {
              source1688Url = details.source_url || details.url || details.link_1688;
            }
            if (details.supplier_name) {
              supplierName = details.supplier_name;
            }
          }
        }

        const activeMultiplier = actualStore === 'B' 
          ? (parseFloat(process.env.STORE_B_MULTIPLIER) || 3.0)
          : (parseFloat(process.env.STORE_A_MULTIPLIER) || 1.8);

        const unitCost = referencePrice > 0 ? (referencePrice / activeMultiplier) : (item.actualSellingPrice / activeMultiplier);
        const skuCogs = unitCost * item.quantity;
        
        let netProfit = item.revenueShare - item.feeShare - skuCogs;
        const lowerStatus = item.orderStatus.toLowerCase();
        const isCancelledOrRefunded = lowerStatus.includes('refund') || lowerStatus.includes('cancel');

        if (lowerStatus.includes('refund')) {
          netProfit = -item.feeShare;
        }

        await client.query(`
          INSERT INTO temu_sales (
            order_id, sku, quantity, gross_revenue, 
            platform_fee, cogs, net_profit, order_status, 
            order_date, store_type
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          ON CONFLICT (order_id, sku) DO UPDATE 
          SET quantity = EXCLUDED.quantity, 
              gross_revenue = EXCLUDED.gross_revenue,
              platform_fee = EXCLUDED.platform_fee, 
              cogs = EXCLUDED.cogs,
              net_profit = EXCLUDED.net_profit, 
              order_status = EXCLUDED.order_status,
              order_date = EXCLUDED.order_date, 
              store_type = EXCLUDED.store_type
        `, [
          item.orderId, 
          item.skuSn, 
          item.quantity, 
          item.revenueShare, 
          item.feeShare, 
          skuCogs, 
          netProfit, 
          item.orderStatus, 
          item.orderDate, 
          actualStore
        ]);

        // طلبية أُلغيت بعد إنشاء أمر الشراء: نوقفه حتى لا يُشترى أو نُنبّه إن كان قد أُرسل
        if (isCancelledOrRefunded) {
          const cancelled = await client.query(`
            UPDATE purchase_orders SET status = 'CANCELLED', updated_at = NOW()
            WHERE order_id = $1 AND order_sku = $2 AND stock_received = false
              AND status IN ('JIT_DRAFT', 'ORDERED')
            RETURNING po_number, ordered_at
          `, [item.orderId, String(item.skuSn)]);
          for (const row of cancelled.rows) {
            if (row.ordered_at) cancelAlerts.push(`${row.po_number} (Temu ${item.orderId})`);
          }
        }

        // ⚡ محرك JIT: أمر شراء لكل طلبية مدفوعة غير ملغاة، حتى لو لم يُعرف المنتج
        const paymentConfirmed = eligiblePaymentStatuses.has(item.paymentStatus);
        if (process.env.AUTO_JIT_ENABLED !== 'false' && paymentConfirmed && !isCancelledOrRefunded) {
          const cleanOrderSuffix = item.orderId.slice(-8);
          const jitPoNumber = `JIT-${actualStore}-${cleanOrderSuffix}-${item.skuSn}`.substring(0, 48);

          const poInsertRes = await client.query(`
            INSERT INTO purchase_orders (
              po_number, sku, supplier_name, quantity, unit_cost, total_cost, status, order_date,
              order_id, order_sku, variant_name, store_type, ordered_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, 'JIT_DRAFT', CURRENT_DATE, $7, $8, $9, $10, $11)
            ON CONFLICT (po_number) DO UPDATE
              SET sku = COALESCE(purchase_orders.sku, EXCLUDED.sku),
                  order_id = COALESCE(purchase_orders.order_id, EXCLUDED.order_id),
                  order_sku = COALESCE(purchase_orders.order_sku, EXCLUDED.order_sku),
                  variant_name = COALESCE(purchase_orders.variant_name, EXCLUDED.variant_name),
                  store_type = COALESCE(purchase_orders.store_type, EXCLUDED.store_type),
                  ordered_at = COALESCE(purchase_orders.ordered_at, EXCLUDED.ordered_at)
            RETURNING (xmax = 0) AS inserted
          `, [
            jitPoNumber,
            prod ? prod.sku : null,
            supplierName,
            item.quantity,
            unitCost.toFixed(2),
            skuCogs.toFixed(2),
            item.orderId,
            String(item.skuSn),
            variantName,
            actualStore,
            item.orderDate
          ]);

          if (poInsertRes.rows[0]?.inserted) {
            const unitCostRmb = (unitCost * rmbRate).toFixed(1);
            newJitAlerts.push(
              `📦 *PO:* \`${jitPoNumber}\` | *Store ${actualStore}*\n` +
              `• *SKU:* \`${item.skuSn}\` (الكمية: *${item.quantity}*)\n` +
              (prod
                ? `• *التكلفة المستهدفة:* $${unitCost.toFixed(2)} (~¥${unitCostRmb} RMB)\n` +
                  `• *الربح الصافي المتوقع:* +$${netProfit.toFixed(2)}\n` +
                  `• *رابط 1688:* ${source1688Url}`
                : `• ⚠️ *منتج غير معروف في الكتالوج — راجعه يدوياً*`)
            );
          }
        }

        totalSynced++;
        totalRevenue += item.revenueShare;
        totalProfit += netProfit;
        totalCogs += skuCogs;
        totalFees += item.feeShare;
      }

      await client.query('COMMIT');
    } catch (dbErr) {
      await client.query('ROLLBACK');
      throw dbErr;
    } finally {
      client.release();
    }

    // 📲 إرسال إشعارات JIT الفورية إلى تيليجرام
    if (newJitAlerts.length > 0) {
      logger.info(`🚨 [JIT ENGINE] Generated ${newJitAlerts.length} new Purchase Orders! Sending Telegram alert...`);
      await sendTelegramAlert(
        `🚨 *طلبية JIT جديدة — مطلوب الشراء الفوري من 1688!*\n\n` +
        newJitAlerts.join('\n\n────────────────────\n\n')
      );
    }

    if (cancelAlerts.length > 0) {
      await sendTelegramAlert(
        `⛔ *طلبيات ملغاة بعد إرسالها للمورّد — أوقف شراءها:*\n\n\`${cancelAlerts.join('\n')}\``
      );
    }

    const marginPct = totalRevenue > 0 ? ((totalProfit / totalRevenue) * 100).toFixed(1) : '0.0';
    logger.info('══════════════════════════════════════════════════');
    logger.info(`  🎉 HARVEST & JIT SYNC COMPLETED FOR [${TARGET_STORE}]`);
    logger.info(`  📦 Synced Lines:  ${totalSynced} | New JIT POs: ${newJitAlerts.length}`);
    logger.info(`  💵 Gross Revenue: $${totalRevenue.toFixed(2)}`);
    logger.info(`  👑 NET PROFIT:    $${totalProfit.toFixed(2)} (Margin: ${marginPct}%)`);
    logger.info('══════════════════════════════════════════════════');

  } catch (err) {
    logger.error('Fatal Harvest Error:', { error: err.message });
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

harvest();
