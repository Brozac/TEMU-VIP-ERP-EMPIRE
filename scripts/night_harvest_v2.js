/**
 * 👑 TEMU VIP EMPIRE — NIGHT HARVEST v3.0 (Zero-Defect Financial Sync)
 * 
 * Role: Fetches settled orders, calculates COGS, platform fees, and real NET PROFIT.
 * Architecture:
 *   - Shared Developer App Credentials (APP_KEY, APP_SECRET)
 *   - Dedicated Store Tokens & Mall IDs (Store A vs Store B)
 *   - Zero Long-Transaction: External API calls decoupled from Postgres execution.
 *   - Real Multiplier Cost Model (Store B 3.0x vs Store A 1.8x)
 */

const { Pool } = require('pg');
const axios = require('axios');
const crypto = require('crypto');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const logger = require('./utils/logger');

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
  const accessToken = process.env[`TEMU_ACCESS_TOKEN_${store}`] || process.env.TEMU_ACCESS_TOKEN;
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

// تطبيع التواريخ لتفادي أخطاء الألفية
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

// ─── 5. المحرك المالي الرئيسي (Harvest Pipeline) ───
async function harvest() {
  const hoursArg = process.argv.find(a => a.startsWith('--hours='));
  const HARVEST_HOURS = hoursArg ? parseInt(hoursArg.split('=')[1], 10) : CONFIG.defaultHours;
  
  const storeArg = process.argv.find(a => a.startsWith('--store='));
  const TARGET_STORE = storeArg ? storeArg.split('=')[1].toUpperCase() : (process.env.STORE_TYPE || 'B');

  const creds = getStoreCredentials(TARGET_STORE);

  if (!creds.appKey || !creds.appSecret || !creds.accessToken) {
    logger.error(`❌ Cannot harvest. Incomplete credentials for Store [${TARGET_STORE}].`);
    process.exit(1);
  }

  logger.info('══════════════════════════════════════════════════');
  logger.info(`  💰 NIGHT HARVEST v3.0 ACTIVE — STORE [${TARGET_STORE}]`);
  logger.info(`  🕒 Time Window: Last ${HARVEST_HOURS} Hours | Multiplier: ${creds.multiplier}x`);
  logger.info('══════════════════════════════════════════════════');

  const now = new Date();
  const windowStart = new Date(now.getTime() - HARVEST_HOURS * 60 * 60 * 1000);
  const startTime = Math.floor(windowStart.getTime() / 1000);
  const endTime = Math.floor(now.getTime() / 1000);

  try {
    // 🛡️ المرحلة الأولى: جمع البيانات الخارجية في الذاكرة (بدون حجز الداتابيز)
    const orders = await fetchAllOrders(startTime, endTime, creds);
    if (orders.length === 0) {
      logger.info(`ℹ️ No orders found in the last ${HARVEST_HOURS} hours for Store [${TARGET_STORE}].`);
      return;
    }

    logger.info(`🔍 Processing financials for ${orders.length} orders...`);
    const salesRecords = [];
    let skippedCount = 0;

    for (let i = 0; i < orders.length; i++) {
      const order = orders[i];
      const orderId = order.order_id || order.orderId || order.order_sn;
      if (!orderId) { skippedCount++; continue; }

      try {
        await sleep(CONFIG.rateLimitMs);
        const detailRes = await callAPI('bg.order.detail.v2.get', { order_id: String(orderId) }, creds);
        const detailKey = Object.keys(detailRes).find(k => k.includes('detail') || k.includes('order'));
        const detail = detailRes[detailKey] || detailRes;
        const skuList = detail?.sku_list || detail?.skus || detail?.items || [];
        if (!skuList.length) { skippedCount++; continue; }

        await sleep(CONFIG.rateLimitMs);
        let grossRevenue = 0;
        let platformFee = 0;

        try {
          const amountRes = await callAPI('temu.order.amount.v2.query', { order_id: String(orderId) }, creds);
          const amountKey = Object.keys(amountRes).find(k => k.includes('amount') || k.includes('order'));
          const amount = amountRes[amountKey] || amountRes;
          grossRevenue = parseFloat(amount?.total_amount || amount?.gross_revenue || amount?.order_amount || 0);
          platformFee = parseFloat(amount?.platform_fee || amount?.fee || amount?.commission || 0);
        } catch (amountErr) {
          grossRevenue = skuList.reduce((sum, s) => 
            sum + (parseFloat(s.price || s.sku_price || 0) * parseInt(s.quantity || s.num || 1, 10)), 0);
        }

        const orderStatus = order.order_status || order.status || 'Completed';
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
          
          // حفظ البيانات في المصفوفة لمعالجتها لاحقاً دفعة واحدة
          salesRecords.push({
            orderId: String(orderId),
            skuSn,
            quantity,
            revenueShare,
            feeShare,
            actualSellingPrice,
            skuPrice,
            orderStatus,
            orderDate,
            storeType: TARGET_STORE
          });
        }
      } catch (err) {
        logger.error(`Order ${orderId} processing error:`, { error: err.message });
        skippedCount++;
      }
    }

    // 🛡️ المرحلة الثانية: حقن البيانات في PostgreSQL في عملية واحدة سريعة جداً (Fast Commit)
    logger.info(`💾 Ingesting ${salesRecords.length} sales line items into Database...`);
    const client = await pool.connect();

    let totalRevenue = 0;
    let totalProfit = 0;
    let totalCogs = 0;
    let totalFees = 0;
    let totalSynced = 0;

    try {
      await client.query('BEGIN');

      for (const item of salesRecords) {
        // جلب التكلفة المرجعية من قاعدة بيانات المنتجات
        const prodRes = await client.query(
          'SELECT selling_price, store_type FROM products WHERE sku = $1',
          [item.skuSn]
        );

        let referencePrice = item.skuPrice;
        let actualStore = item.storeType;

        if (prodRes.rows.length > 0) {
          referencePrice = parseFloat(prodRes.rows[0].selling_price) || item.skuPrice;
          actualStore = prodRes.rows[0].store_type || item.storeType;
        }

        // 🛡️ حساب التكلفة الصافية بناءً على مضاعف المتجر الحقيقي (Store B: 3.0x | Store A: 1.8x)
        const activeMultiplier = actualStore === 'B' 
          ? (parseFloat(process.env.STORE_B_MULTIPLIER) || 3.0)
          : (parseFloat(process.env.STORE_A_MULTIPLIER) || 1.8);

        const unitCost = referencePrice > 0 ? (referencePrice / activeMultiplier) : (item.actualSellingPrice / activeMultiplier);
        const skuCogs = unitCost * item.quantity;
        
        // الأرباح الصافية الحقيقية بعد الرسوم والتكلفة
        let netProfit = item.revenueShare - item.feeShare - skuCogs;
        
        // إذا كانت الطلبية مسترجعة (Refunded)، يتم تسجيل الأرباح كخسارة لرسوم المنصة فقط
        if (item.orderStatus.toLowerCase().includes('refund')) {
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

    const marginPct = totalRevenue > 0 ? ((totalProfit / totalRevenue) * 100).toFixed(1) : '0.0';
    logger.info('══════════════════════════════════════════════════');
    logger.info(`  🎉 HARVEST COMPLETED SUCCESSFULLY FOR [${TARGET_STORE}]`);
    logger.info(`  📦 Synced Lines:  ${totalSynced} items`);
    logger.info(`  💵 Gross Revenue: $${totalRevenue.toFixed(2)}`);
    logger.info(`  🏭 Total COGS:    $${totalCogs.toFixed(2)}`);
    logger.info(`  🏷️ Platform Fees: $${totalFees.toFixed(2)}`);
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