/**
 * 👑 TEMU VIP EMPIRE — TEMU API PUBLISHER v3.5 (Single Account / Dual-Store Edition)
 * 
 * Direct Temu Open Platform Bridge
 * Architecture:
 *   - Shared Developer App Credentials (APP_KEY, APP_SECRET)
 *   - Isolated Sub-stores / Malls (Store A Radar vs Store B VIP)
 *   - Zero-Defect Pre-flight Validation
 *   - Safe Pool Queries (Zero DB Starvation)
 */

const crypto = require('crypto');
const axios = require('axios');
const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const logger = require('./utils/logger');

const BASE_URL = process.env.TEMU_BASE_URL || 'https://openapi-b-global.temu.com/openapi/router';

const CONFIG = {
  rateLimitMs: 400, // احترام معايير الـ Throttling لمنصة تيمو
  maxRetries: 3,
  batchSize: 25,
};

const pool = new Pool({ 
  connectionString: process.env.DATABASE_URL, 
  max: 5,
  idleTimeoutMillis: 10000 
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ─── 1. استخراج بيانات المتجر (حساب واحد بمخزنين) ───
function getStoreCredentials(storeType = 'B') {
  const store = storeType.toUpperCase();
  
  // المفاتيح المشتركة لتطبيق المطور (Developer App)
  const appKey = process.env.TEMU_APP_KEY;
  const appSecret = process.env.TEMU_APP_SECRET;

  // Each shop must use its own access token and Mall ID.
  const accessToken = process.env[`TEMU_ACCESS_TOKEN_${store}`];
  const mallId = process.env[`TEMU_MALL_ID_${store}`];

  return { appKey, appSecret, accessToken, mallId, store };
}

// ─── 2. توقيع الطلب (Temu MD5 Signature) ───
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

  // حقن معرف المتجر (Mall ID) إن كان متاحاً في البيئة
  if (creds.mallId && !params.mall_id) {
    params.mall_id = String(creds.mallId);
  }

  params.sign = generateSign(params, creds.appSecret);
  return params;
}

// ─── 3. استدعاء API تيمو مع إعادة المحاولة الذكية ───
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
      const backoff = Math.pow(2, retry) * 1500;
      logger.warn(`Temu API Throttled/Error. Retrying in ${backoff}ms (Attempt ${retry + 1})...`);
      await sleep(backoff);
      return callAPI(apiType, data, creds, retry + 1);
    }
    throw err;
  }
}

// ─── 4. بناء طلب إضافة منتج (temu.local.goods.v2.add) ───
async function createProductOnTemu(product, creds) {
  const skuList = product.variants.map(v => ({
    sku_sn: v.sku,
    spec: v.var1 + (v.var2 ? `,${v.var2}` : ''),
    price: String(v.price),
    market_price: String(v.marketPrice),
    stock: String(v.stock),
    weight: String(v.weight || 500),
    length: String(v.length || 15),
    width: String(v.width || 10),
    height: String(v.height || 5),
    image_url: v.imageUrl || product.mainImage
  }));

  const requestData = {
    spu_name: product.title,
    cat_id: product.categoryId || '',
    description: product.description,
    main_image_url: product.mainImage,
    image_urls: (product.images || []).slice(1, 10).join(','),
    brand: product.brand || 'Generic',
    material: product.material || 'Standard',
    origin_country: product.originCountry || 'CN',
    sku_list: JSON.stringify(skuList),
    bullet_points: JSON.stringify(product.bullets || [])
  };

  const result = await callAPI('temu.local.goods.v2.add', requestData, creds);
  const responseKey = Object.keys(result).find(k => k.includes('response') || (k.includes('goods') && k.includes('add')));
  const responseData = responseKey ? result[responseKey] : result;
  const finalData = responseData?.result || responseData;

  return {
    success: true,
    temuGoodsId: finalData?.goods_id || finalData?.goodsId,
    temuSpuId: finalData?.spu_id || finalData?.spuId,
    raw: result
  };
}

// ─── 5. محرك النشر الجماعي (Batch Publisher) ───
async function publishBatch(storeType = 'B', limit = null) {
  const targetStore = storeType.toUpperCase();
  const creds = getStoreCredentials(targetStore);

  if (process.env.TEMU_FULFILLMENT_MODEL !== 'FULLY_MANAGED') {
    logger.error('❌ Publishing is blocked unless TEMU_FULFILLMENT_MODEL=FULLY_MANAGED.');
    return { published: 0, failed: 0, skipped: true };
  }

  if (process.env[`TEMU_JIT_LISTING_ENABLED_${targetStore}`] !== 'true') {
    logger.error(`❌ Temu listing is disabled for Store ${targetStore}. Confirm JIT activation and seller eligibility, then set TEMU_JIT_LISTING_ENABLED_${targetStore}=true to publish.`);
    return { published: 0, failed: 0, skipped: true };
  }

  const jitListingStock = Number.parseInt(process.env[`TEMU_JIT_LISTING_STOCK_${targetStore}`] || '99', 10);
  if (!Number.isInteger(jitListingStock) || jitListingStock <= 0) {
    throw new Error(`TEMU_JIT_LISTING_STOCK_${targetStore} must be a positive whole number.`);
  }

  // تحقق آمن من المفاتيح دون كسر النظام عند الاستيراد
  if (!creds.appKey || !creds.appSecret || !creds.accessToken || !creds.mallId) {
    logger.error(`❌ Credentials incomplete for Store [${targetStore}]. Check TEMU_APP_KEY, TEMU_APP_SECRET, and TEMU_ACCESS_TOKEN_${targetStore}.`);
    return { published: 0, failed: 0, skipped: true };
  }

  logger.info(`🚀 Starting Batch Publisher for Store [${targetStore}] (Limit: ${limit || 'ALL'})`);
  if (creds.mallId) logger.info(`🏪 Active Mall ID: [${creds.mallId}]`);

  const published = [];
  const failed = [];
  const rejectedZeroDefect = [];

  // جلب السلع المؤهلة للنشر
  let query = `
    SELECT p.sku, p.title, p.selling_price, p.stock_quantity, p.image_url, 
           p.variants, p.product_details, p.category_id, p.spu_id
    FROM products p
    WHERE p.store_type = $1 
      AND p.is_active = true 
      -- goods.add للمنتجات الجديدة فقط: إعادة إرساله لمنتج منشور تنشئ قائمة مكررة
      AND p.temu_goods_id IS NULL
      AND p.temu_published_at IS NULL
    ORDER BY p.sku DESC
  `;
  const params = [targetStore];
  if (limit) { query += ` LIMIT $2`; params.push(limit); }

  const result = await pool.query(query, params);
  const products = result.rows;
  logger.info(`📦 Candidates in DB: ${products.length} products`);

  if (products.length === 0) return { published: 0, failed: 0 };

  const chineseRegex = /[\u4e00-\u9fa5]/;
  const spuMap = new Map();

  // تجميع السلع وفحص الزيرو ديفكت الصارم قبل ضرب الـ API
  for (const p of products) {
    let details = {};
    if (p.product_details) {
      details = typeof p.product_details === 'string' ? JSON.parse(p.product_details) : p.product_details;
    }

    const description = (details.description || '').trim();
    
    // 🛡️ فحص الزيرو ديفكت
    if (!description || description.length < 25 || !p.image_url || chineseRegex.test(p.title) || chineseRegex.test(description)) {
      rejectedZeroDefect.push(p.sku);
      continue;
    }

    const spuId = p.spu_id || `SPU-${p.sku}`;
    if (!spuMap.has(spuId)) {
      let finalTitle = p.title;
      // لا يتجاوز 78 حرفاً
      if (finalTitle.length > 78) finalTitle = finalTitle.substring(0, 78).trim();

      spuMap.set(spuId, {
        spuId,
        title: finalTitle,
        categoryId: p.category_id || '',
        mainImage: p.image_url,
        images: details.images || [],
        description: description.substring(0, 2000),
        bullets: (details.specs || []).map(s => `${s.label}: ${s.value}`).slice(0, 5),
        brand: 'Generic',
        material: '',
        originCountry: 'CN',
        variants: []
      });
    }

    const spu = spuMap.get(spuId);
    let varList = [];
    if (p.variants && p.variants !== '[]') {
      try { varList = typeof p.variants === 'string' ? JSON.parse(p.variants) : p.variants; } catch (e) {}
    }

    const sellPrice = parseFloat(p.selling_price) || 10.0;
    // 🛡️ سعر مرجعي منطقي (1.4x) لتفادي رفض المنصة
    const realisticMarketPrice = (sellPrice * 1.4).toFixed(2);

    spu.variants.push({
      sku: p.sku,
      var1: varList[0]?.name || 'Standard',
      var2: '',
      price: sellPrice.toFixed(2),
      marketPrice: realisticMarketPrice,
      stock: Number(p.stock_quantity) > 0 ? Number(p.stock_quantity) : jitListingStock,
      weight: details.weight || 450,
      length: details.package_length || 15,
      width: details.package_width || 10,
      height: details.package_height || 5,
      imageUrl: p.image_url,
      dbId: p.sku
    });
  }

  if (rejectedZeroDefect.length > 0) {
    logger.warn(`🚫 Pre-flight: Dropped ${rejectedZeroDefect.length} defective products from publish queue.`);
  }

  // إرسال الـ SPUs مع تحرير فوري للداتابيز
  let idx = 0;
  for (const [, spu] of spuMap) {
    idx++;
    logger.info(`📡 Publishing SPU [${idx}/${spuMap.size}]: ${spu.title.substring(0, 45)}...`);
    try {
      await sleep(CONFIG.rateLimitMs);
      const createResult = await createProductOnTemu(spu, creds);

      // تحديث فوري للمنتجات المنشورة بنجاح
      for (const v of spu.variants) {
        await pool.query(`
          UPDATE products 
          SET temu_goods_id = $1, 
              temu_published_at = NOW(), 
              temu_sync_required = false, 
              temu_last_error = NULL
          WHERE sku = $2
        `, [createResult.temuGoodsId, v.dbId]);
      }

      published.push({ spuId: spu.spuId, goodsId: createResult.temuGoodsId });
      logger.info(`✅ Success! Published to Store [${targetStore}] (Goods ID: ${createResult.temuGoodsId})`);
    } catch (error) {
      logger.error(`❌ Publish failed for SPU ${spu.spuId}:`, { error: error.message });
      for (const v of spu.variants) {
        await pool.query(`
          UPDATE products 
          SET temu_last_error = $1, 
              temu_sync_required = true 
          WHERE sku = $2
        `, [error.message.substring(0, 500), v.dbId]);
      }
      failed.push({ spuId: spu.spuId, error: error.message });
    }
  }

  logger.info('══════════════════════════════════════════════════');
  logger.info(`  🏁 PUBLISH MISSION COMPLETE — STORE [${targetStore}]`);
  logger.info(`  ✅ Uploaded to Temu: ${published.length}`);
  logger.info(`  ❌ Failed Uploads:   ${failed.length}`);
  logger.info(`  🛡️ Dropped Defects:  ${rejectedZeroDefect.length}`);
  logger.info('══════════════════════════════════════════════════');

  return { published: published.length, failed: failed.length, rejected: rejectedZeroDefect.length };
}

// ─── 6. مزامنة المخزون (Stock Sync) ───
async function syncStock(storeType = 'B') {
  const targetStore = storeType.toUpperCase();
  const creds = getStoreCredentials(targetStore);
  if (!creds.appKey || !creds.appSecret || !creds.accessToken || !creds.mallId) {
    logger.error(`❌ Credentials incomplete for Store [${targetStore}]; stock sync skipped.`);
    return;
  }

  logger.info(`🔄 Syncing live inventory for Store [${targetStore}]`);
  const result = await pool.query(`
    SELECT sku, temu_goods_id, stock_quantity FROM products
    WHERE store_type = $1 AND temu_goods_id IS NOT NULL AND temu_sync_required = true
  `, [targetStore]);

  for (const item of result.rows) {
    try {
      await sleep(CONFIG.rateLimitMs);
      await callAPI('bg.local.goods.stock.edit', {
        stock_data: JSON.stringify([{
          goodsId: String(item.temu_goods_id),
          skuStockTargetList: [{ skuId: item.sku, stockTarget: Number(item.stock_quantity) }]
        }])
      }, creds);

      await pool.query(`UPDATE products SET temu_sync_required = false WHERE sku = $1`, [item.sku]);
      logger.info(`✅ Stock updated -> SKU: ${item.sku} [Qty: ${item.stock_quantity}]`);
    } catch (err) {
      logger.error(`❌ Stock update failed -> SKU: ${item.sku}`, { error: err.message });
    }
  }
}

// ─── 7. أدوات الحذف وإلغاء القوائم ───
async function delistFromTemu(goodsId, storeType = 'B') {
  const creds = getStoreCredentials(storeType);
  return callAPI('bg.local.goods.sale.status.set', { goods_id: String(goodsId), status: '0' }, creds);
}

async function deleteFromTemu(goodsId, storeType = 'B') {
  const creds = getStoreCredentials(storeType);
  return callAPI('temu.local.goods.delete', { goods_id: String(goodsId) }, creds);
}

// ─── 8. التنفيذ عبر سطر الأوامر (CLI Entrypoint) ───
if (require.main === module) {
  const command = process.argv[2] || 'publish';
  const storeType = (process.argv[3] || process.env.STORE_TYPE || 'B').toUpperCase();
  const limit = process.argv[4] ? parseInt(process.argv[4], 10) : null;

  (async () => {
    try {
      switch (command) {
        case 'publish': 
          await publishBatch(storeType, limit); 
          break;
        case 'stock': 
          await syncStock(storeType); 
          break;
        default: 
          console.log('Usage: node temuApiPublisher.js [publish|stock] [A|B] [limit]');
      }
    } catch (e) {
      logger.error('Fatal CLI Error in Publisher:', { error: e.message });
      process.exitCode = 1;
    } finally {
      await pool.end();
    }
  })();
}

module.exports = { publishBatch, syncStock, delistFromTemu, deleteFromTemu };