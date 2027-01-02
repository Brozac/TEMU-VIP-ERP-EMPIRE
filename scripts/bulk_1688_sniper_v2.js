/**
 * 👑 TEMU VIP EMPIRE — 1688 SNIPER V2.5 (Dual-Engine AI & Multi-Store)
 * 
 * Sourcing: 1688 via RapidAPI
 * AI Copywriting: Alibaba Qwen-Plus (Primary) + Google Gemini (Fallback)
 * Business Rule: Store B = 3.0x Multiplier | Store A = Radar Multiplier (1.8x)
 */

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { cleanProductTitle, isJunkProduct } = require('./utils/productGuard');
const logger = require('./utils/logger');
const { sendTelegramAlert } = require('./utils/telegramAlert');
const { extractSeller, linkSupplier } = require('./utils/supplier');

const fetch = globalThis.fetch || require('node-fetch');
const pool = new Pool({ 
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000 
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const DETAILS_LOG = path.join(__dirname, '../data/product_details_log.jsonl');

// ─── 1. استخراج الإعدادات والمتجر النشط ───
const rawArgs = process.argv.slice(2);
const storeArg = rawArgs.find(arg => arg.startsWith('--store='));
let TARGET_STORE = storeArg ? storeArg.split('=')[1].toUpperCase() : (process.env.STORE_TYPE || 'B');

const CONFIG = {
  // تطبيق قانون الـ 3.0x لـ Store B وقانون الرادار لـ Store A
  multiplier: TARGET_STORE === 'B' 
    ? (parseFloat(process.env.STORE_B_MULTIPLIER) || 3.0) 
    : (parseFloat(process.env.STORE_A_MULTIPLIER) || 1.8),
  exchangeRate: parseFloat(process.env.EXCHANGE_RATE) || 7.2,
  retryAttempts: 3,
  retryDelay: 3000,
  apiDelay: 3000, // 🛡️ التأخير التكتيكي لحماية الـ Rate Limits
};

function extractString(value) {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (value && typeof value === 'object') {
    return extractString(value.value) || extractString(value.text) || 
           extractString(value.en) || extractString(value.title) || null;
  }
  return null;
}

function extractNumber(value) {
  if (typeof value === 'number' && !isNaN(value) && value > 0) return value;
  if (typeof value === 'string') {
    const cleaned = value.split('-')[0].replace(/[^0-9.]/g, '');
    const n = parseFloat(cleaned);
    if (!isNaN(n) && n > 0) return n;
  }
  return null;
}

function extractDetailsText(itemData) {
  const descCandidates = [
    itemData?.description, itemData?.desc, itemData?.detail, 
    itemData?.detailDesc, itemData?.item?.description, itemData?.item?.desc,
    itemData?.descInfo?.text, itemData?.productDescription
  ];
  let descText = '';
  for (const c of descCandidates) {
    const s = extractString(c);
    if (s) { descText = s; break; }
  }
  
  const attrCandidates = itemData?.attributes || itemData?.item?.attributes || 
                         itemData?.propertyList || itemData?.props || [];
  let specsText = '';
  if (Array.isArray(attrCandidates) && attrCandidates.length > 0) {
    specsText = attrCandidates.map(a => {
      const label = extractString(a?.name) || extractString(a?.attributeName) || extractString(a?.attrName) || extractString(a?.key);
      const value = extractString(a?.value) || extractString(a?.attributeValue) || extractString(a?.attrValue);
      return (label && value) ? `${label}: ${value}` : null;
    }).filter(Boolean).join(' | ');
  }
  return [descText, specsText].filter(Boolean).join('\n\nSPECS: ') || null;
}

// ─── 🧠 إدارة المحرك المزدوج (Dual-Engine AI) ───
let cachedGeminiModel = null;
const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash'
];

async function getWorkingGeminiModel() {
  if (cachedGeminiModel) return cachedGeminiModel;
  
  for (const modelName of GEMINI_MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1/models/${modelName}:generateContent?key=${process.env.GEMINI_API_KEY}`;
      const test = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: 'Ping' }] }] })
      });
      if (test.ok) {
        cachedGeminiModel = modelName;
        logger.info(`🎯 Cached Gemini working model: [${modelName}]`);
        return modelName;
      }
    } catch (e) {
      // تجربة الموديل التالي
    }
  }
  return null;
}

async function generateDualEngineContent(prompt) {
  // 1. المحرك الرئيسي: Alibaba Qwen
  if (process.env.ALIBABA_API_KEY) {
    try {
      const alibabaRes = await fetch('https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.ALIBABA_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: "qwen-plus",
          messages: [
            { role: "system", content: "You are an elite e-commerce copywriter. Output strictly raw JSON format without markdown blocks." },
            { role: "user", content: prompt }
          ]
        })
      });

      if (alibabaRes.ok) {
        const data = await alibabaRes.json();
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) return text;
      }
    } catch (error) {
      logger.warn('Alibaba Qwen failed, switching to Gemini Fallback...');
    }
  }

  // 2. المحرك الاحتياطي: Google Gemini
  if (process.env.GEMINI_API_KEY) {
    try {
      const modelName = await getWorkingGeminiModel();
      if (modelName) {
        const geminiUrl = `https://generativelanguage.googleapis.com/v1/models/${modelName}:generateContent?key=${process.env.GEMINI_API_KEY}`;
        const aiResponse = await fetch(geminiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
        });

        if (aiResponse.ok) {
          const aiData = await aiResponse.json();
          const text = aiData.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) return text;
        }
      }
    } catch (error) {
      logger.error('Gemini fallback failed', { error: error.message });
    }
  }

  logger.error('💀 Both AI Engines failed to respond');
  return null;
}

function appendDetailsLog(entry) {
  try {
    fs.mkdirSync(path.dirname(DETAILS_LOG), { recursive: true });
    fs.appendFileSync(DETAILS_LOG, JSON.stringify(entry) + '\n', 'utf8');
  } catch (e) {}
}

// استخراج البيانات مع حماية الـ Retries
async function fetch1688WithRetry(productId) {
  const endpoint = `https://alibaba-1688-api.p.rapidapi.com/api/1688/get-item-detail/v1?itemId=${productId}`;
  for (let attempt = 1; attempt <= CONFIG.retryAttempts; attempt++) {
    try {
      const res = await fetch(endpoint, {
        headers: { 
          'x-rapidapi-key': process.env.RAPIDAPI_KEY, 
          'x-rapidapi-host': 'alibaba-1688-api.p.rapidapi.com' 
        }
      });
      if (res.ok) return await res.json();
      if (res.status === 429) {
        logger.warn(`RapidAPI 429 Rate Limit hit. Backing off ${CONFIG.retryDelay * attempt}ms...`);
        await sleep(CONFIG.retryDelay * attempt);
      } else {
        throw new Error(`RapidAPI status: ${res.status}`);
      }
    } catch (err) {
      if (attempt === CONFIG.retryAttempts) throw err;
      await sleep(CONFIG.retryDelay);
    }
  }
  return null;
}

// SKU من معرّف العرض كاملاً. المنتجات المستوردة سابقاً تحتفظ برمزها القديم لتفادي التكرار.
function resolveSku(productId) {
  try {
    for (const line of fs.readFileSync(DETAILS_LOG, 'utf8').split('\n')) {
      if (!line.includes(productId)) continue;
      const entry = JSON.parse(line);
      const id = String(entry.url).match(/(?:offer\/|itemId=|offerId=)(\d+)/)?.[1];
      if (id === productId && entry.sku) return entry.sku;
    }
  } catch (e) {
    if (e.code !== 'ENOENT') logger.warn('Could not read product log', { error: e.message });
  }
  return `1688-${productId}`;
}

// ترجع false فقط عند فشل مؤقت يستحق إعادة المحاولة
function setStore(store) {
  TARGET_STORE = store;
  CONFIG.multiplier = store === 'B'
    ? (parseFloat(process.env.STORE_B_MULTIPLIER) || 3.0)
    : (parseFloat(process.env.STORE_A_MULTIPLIER) || 1.8);
}

const failed = (error) => ({ status: 'retry', error });

// المورّد يأتي من 1688 مع المنتج. فشل الربط لا يُسقط المنتج المحفوظ
async function attachSupplier(sku, data) {
  try {
    const seller = extractSeller(data);
    if (seller) return await linkSupplier(pool, sku, seller);
    // نحتفظ بآخر رد بلا بائع لمعرفة أسماء الحقول الفعلية
    fs.mkdirSync(path.dirname(DETAILS_LOG), { recursive: true });
    fs.writeFileSync(path.join(path.dirname(DETAILS_LOG), '1688_no_seller.json'), JSON.stringify(data, null, 2));
    logger.warn(`No seller found in 1688 response for ${sku}. Saved to data/1688_no_seller.json`);
  } catch (error) {
    logger.warn('Supplier link failed', { sku, error: error.message });
  }
}

async function processUrl(url, { autoSupplier = true } = {}) {
  const match = url.match(/offer\/(\d+)\.html/) || url.match(/itemId=(\d+)/) || url.match(/offerId=(\d+)/);
  const productId = match ? match[1] : null;
  if (!productId) {
    logger.warn('Invalid 1688 URL skipped', { url });
    return { status: 'rejected', error: 'Invalid 1688 URL' };
  }

  logger.info(`🎯 Sniping product [${productId}] for Store [${TARGET_STORE}]`);
  
  try {
    const data = await fetch1688WithRetry(productId);
    if (!data) return failed('1688 API rate limit');

    const itemData = data.data || data.result || data.item || data;
    const rawTitle = extractString(itemData.title) || extractString(itemData.subject) || extractString(itemData.name);
    // بلا عنوان حقيقي لا نترك الـ AI يخترع منتجاً
    if (!rawTitle) return failed('1688 API returned no product title');
    const rawDetailsText = extractDetailsText(itemData);
    
    let priceRMB = extractNumber(itemData?.item?.price) ?? 
                   extractNumber(itemData?.price?.priceModel?.currentPrices?.[0]?.price) ??
                   extractNumber(itemData?.mainPic?.offerInfoModel?.price) ??
                   extractNumber(itemData?.priceInfo?.price) ??
                   extractNumber(itemData?.priceRanges?.[0]?.price) ??
                   extractNumber(itemData?.skuList?.[0]?.price);
    // لا نخترع سعراً: سعر خاطئ يعني بيعاً بالخسارة
    if (priceRMB === null) return failed('1688 API returned no price');

    // 🛡️ حساب التكلفة وسعر البيع بناءً على المتجر والـ Multiplier
    const costInUSD = priceRMB / CONFIG.exchangeRate;
    const sellingPriceUSD = Number((costInUSD * CONFIG.multiplier).toFixed(2));
    
    // مورّد محظور: لا ندخل منتجاته للكتالوج
    const seller = extractSeller(itemData);
    if (seller) {
      const blocked = await pool.query(
        `SELECT 1 FROM suppliers WHERE status = 'blocked' AND (source_key = $1 OR name = $2)`,
        [seller.key, seller.name]
      );
      if (blocked.rows.length) return { status: 'rejected', error: 'Supplier is blocked' };
    }

    const generatedSKU = resolveSku(productId);
    const spuId = `SPU-${generatedSKU}`;
    const imageUrl = extractString(itemData?.pic_url) || 
                     extractString(itemData?.mainPic?.offerImgList?.[0]) || 
                     extractString(itemData?.images?.[0]) || '';

    const rawSkus = itemData?.skuList || itemData?.item?.skuList || itemData?.skuInfos || itemData?.skuArray || [];
    let variants = [];
    if (Array.isArray(rawSkus) && rawSkus.length > 0) {
      variants = rawSkus.map(sku => ({
        name: extractString(sku.skuName) || extractString(sku.name) || extractString(sku.properties) || 'Standard',
        priceUSD: Number((((extractNumber(sku.price) || extractNumber(sku.salePrice) || priceRMB) / CONFIG.exchangeRate) * CONFIG.multiplier).toFixed(2)),
        stock: extractNumber(sku.canBookCount) || extractNumber(sku.quantity) || extractNumber(sku.stock) || 0
      }));
    } else {
      variants = [{ name: 'Default', priceUSD: sellingPriceUSD, stock: 99 }];
    }

    let finalTitle = String(rawTitle).substring(0, 78);
    let productDetails = { description: null, specs: [], raw_details_text: rawDetailsText, source_url: url };

    // ==========================================
    // طلب صياغة العنوان والوصف من الـ AI
    // ==========================================
    const prompt = `You are an elite e-commerce copywriter. Rewrite to English. Return RAW JSON ONLY.
CRITICAL TEMU RULES:
1. "seo_title": High-converting title, STRICTLY UNDER 80 CHARACTERS. No buzzwords.
2. "clean_description": Exactly 2 short persuasive paragraphs highlighting benefits.
3. "specs": Array of key attributes.

Raw Title: "${rawTitle}"
Raw Details: "${(rawDetailsText || '').substring(0, 800)}"

JSON Format:
{
  "seo_title": "Catchy title under 80 chars",
  "clean_description": "Paragraph 1.\\n\\nParagraph 2.",
  "specs": [{"label":"Material","value":"..."}]
}`;

    const aiTextRaw = await generateDualEngineContent(prompt);

    if (aiTextRaw) {
      let aiText = aiTextRaw.replace(/```json/gi, '').replace(/```/g, '').trim();
      try {
        const parsed = JSON.parse(aiText);
        if (parsed.seo_title) {
          // 🛡️ قص العنوان بدقة تحت 80 حرف دون تشويه
          finalTitle = String(parsed.seo_title).replace(/"/g, '').trim();
          if (finalTitle.length > 78) finalTitle = finalTitle.substring(0, 78).trim();
        }
        if (parsed.clean_description) productDetails.description = String(parsed.clean_description).trim();
        if (Array.isArray(parsed.specs)) {
          productDetails.specs = parsed.specs
            .filter(s => s?.label && s?.value)
            .map(s => ({ label: String(s.label).trim(), value: String(s.value).trim() }));
        }
      } catch (e) { 
        logger.warn('AI JSON Parse warning, keeping safe title', { productId }); 
      }
    }

    // بلا وصف = فشل الـ AI: نترك الرابط للمحاولة القادمة بدل حفظ منتج ناقص
    if (!productDetails.description) {
      logger.warn('No AI description, link kept for retry', { productId });
      return failed('AI did not return a description');
    }

    if (isJunkProduct(finalTitle)) {
      logger.info('❌ Junk/Defective product filtered out', { title: finalTitle });
      return { status: 'rejected', error: 'Filtered by product guard' };
    }
    finalTitle = cleanProductTitle(finalTitle);

    // 🛡️ استعلام الحفظ المباشر في PostgreSQL (Auto-released)
    await pool.query(`
      INSERT INTO products (
        sku, spu_id, title, category, selling_price, 
        stock_quantity, image_url, variants, store_type, 
        is_active, product_details
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      ON CONFLICT (sku) DO UPDATE SET 
        selling_price = EXCLUDED.selling_price, 
        title = EXCLUDED.title, 
        image_url = EXCLUDED.image_url, 
        variants = EXCLUDED.variants, 
        store_type = EXCLUDED.store_type, 
        product_details = EXCLUDED.product_details, 
        spu_id = EXCLUDED.spu_id, 
        is_active = EXCLUDED.is_active
    `, [
      generatedSKU, 
      spuId, 
      finalTitle, 
      '1688 Bulk Import', 
      sellingPriceUSD, 
      0, 
      imageUrl, 
      JSON.stringify(variants), 
      TARGET_STORE, // 🛡️ الآن مربوط 100% بالمتجر المستهدف
      true, 
      JSON.stringify(productDetails)
    ]);

    if (autoSupplier) await attachSupplier(generatedSKU, itemData);

    appendDetailsLog({ sku: generatedSKU, url, title: finalTitle, store: TARGET_STORE, timestamp: new Date().toISOString() });
    logger.info(`✅ [SAVED] SKU: ${generatedSKU} | Store: ${TARGET_STORE} | Price: $${sellingPriceUSD} (${CONFIG.multiplier}x)`);
    return { status: 'done', sku: generatedSKU };
    
  } catch (error) { 
    logger.error('Failed to snipe product', { productId, error: error.message }); 
    return failed(error.message);
  }
}

async function runBulkSniper() {
  const filePath = path.join(__dirname, '../data/links.txt');
  if (!fs.existsSync(filePath)) {
    logger.error('links.txt not found');
    return;
  }
  
  const links = fs.readFileSync(filePath, 'utf-8')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.length > 10);
  
  if (links.length === 0) {
    logger.info('links.txt is empty. No missions to run.');
    return;
  }

  logger.info(`🚀 Starting Bulk Sniper for Store [${TARGET_STORE}] with ${links.length} targets`);
  
  // تهيئة جداول الـ Database مرة واحدة
  await pool.query(`
    ALTER TABLE products ADD COLUMN IF NOT EXISTS product_details JSONB;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS spu_id VARCHAR(100);
    ALTER TABLE products ADD COLUMN IF NOT EXISTS category_id VARCHAR(50);
    ALTER TABLE products ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS temu_goods_id VARCHAR(100);
    ALTER TABLE products ADD COLUMN IF NOT EXISTS temu_published_at TIMESTAMP WITH TIME ZONE;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS temu_sync_required BOOLEAN DEFAULT false;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS temu_last_error TEXT;
  `);

  const failedLinks = [];
  for (let i = 0; i < links.length; i++) {
    if ((await processUrl(links[i])).status === 'retry') failedLinks.push(links[i]);
    // 🛡️ تطبيق قانون الحماية التكتيكية (3 ثوانٍ بين كل عملية)
    if (i < links.length - 1) await sleep(CONFIG.apiDelay);
  }
  
  // تنظيف ملف الروابط بعد إتمام المهمة
  fs.writeFileSync(filePath, failedLinks.map(l => `${l}\n`).join(''), 'utf8');
  logger.info(`🧹 links.txt updated: ${links.length - failedLinks.length} done, ${failedLinks.length} kept for retry.`);
  if (failedLinks.length === links.length) throw new Error('Every product failed. Check RAPIDAPI_KEY and AI keys.');
}

const MAX_ATTEMPTS = 3;

// وضع الطابور: يعالج روابط لوحة التحكم ويسجل حالة كل رابط
async function runQueue() {
  const { rows } = await pool.query(`
    SELECT product_id, url, store_type, attempts, supplier_id FROM import_queue
    WHERE status = 'pending' AND (attempts = 0 OR updated_at < NOW() - INTERVAL '5 minutes')
    ORDER BY created_at LIMIT 20`);
  let consecutiveFailures = 0;

  for (const [i, job] of rows.entries()) {
    setStore(job.store_type);
    const sku = resolveSku(job.product_id);
    const existing = await pool.query('SELECT supplier_id FROM products WHERE sku = $1', [sku]);
    let fetched = true;
    let result;
    if (!existing.rows.length) {
      result = await processUrl(job.url, { autoSupplier: !job.supplier_id });
    } else if (!existing.rows[0].supplier_id && !job.supplier_id) {
      // منتج قديم بلا مورّد: نجلب بائعه فقط دون المساس ببياناته
      try {
        const data = await fetch1688WithRetry(job.product_id);
        if (data) await attachSupplier(sku, data.data || data.result || data.item || data);
        result = data ? { status: 'duplicate', sku } : failed('1688 API rate limit');
      } catch (error) {
        result = failed(error.message);
      }
    } else {
      fetched = false;
      result = { status: 'duplicate', sku };
    }

    // ربط المنتج بالمورّد المختار وقت الاستيراد
    if (job.supplier_id && result.sku) {
      await pool.query('UPDATE products SET supplier_id = $1 WHERE sku = $2', [job.supplier_id, result.sku]);
    }

    const attempts = job.attempts + 1;
    const status = result.status !== 'retry' ? result.status : attempts >= MAX_ATTEMPTS ? 'failed' : 'pending';
    await pool.query(
      `UPDATE import_queue SET status = $2, attempts = $3, sku = $4, error = $5, updated_at = NOW()
       WHERE product_id = $1`,
      [job.product_id, status, attempts, result.sku || null, result.error || null]
    );
    if (status === 'failed') await sendTelegramAlert(`⚠️ 1688 import failed: ${job.product_id} (${result.error})`);

    // قاطع الدارة: 3 إخفاقات متتالية تعني عطلاً في API وليس في الروابط
    consecutiveFailures = result.status === 'retry' ? consecutiveFailures + 1 : 0;
    if (consecutiveFailures >= 3) {
      logger.error('Import queue paused after 3 consecutive failures', { error: result.error });
      break;
    }
    if (i < rows.length - 1 && fetched) await sleep(CONFIG.apiDelay);
  }
}

(rawArgs.includes('--queue') ? runQueue() : runBulkSniper())
  .then(async () => {
    await pool.end();
    logger.info('🏁 Sniper completed all operations cleanly.');
    process.exit(0);
  })
  .catch(async (err) => {
    logger.error('💀 Fatal Sniper Error:', { error: err.message });
    await pool.end();
    process.exit(1);
  });