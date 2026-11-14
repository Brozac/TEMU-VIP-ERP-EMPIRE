/**
 * 👑 TEMU VIP EMPIRE — MASTER SYNC v2.5 (Zero-Defect Database Bridge)
 * 
 * Role: Syncs AI-refined products into PostgreSQL with strict Currency Conversion.
 * Features: Auto-Archive, Multi-Store SKU prefixing, Safe Price Calculation.
 */

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const crypto = require('crypto');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { cleanProductTitle, isJunkProduct } = require('./utils/productGuard');
const logger = require('./utils/logger');

const pool = new Pool({ 
    connectionString: process.env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 10000 
});

// ─── 1. استخراج الإعدادات والمتجر ───
const rawArgs = process.argv.slice(2);
const storeArg = rawArgs.find(arg => arg.startsWith('--store='));
const TARGET_STORE = storeArg ? storeArg.split('=')[1].toUpperCase() : (process.env.STORE_TYPE || 'B');

const CONFIG = {
    multiplier: TARGET_STORE === 'B' 
        ? (parseFloat(process.env.STORE_B_MULTIPLIER) || 3.0) 
        : (parseFloat(process.env.STORE_A_MULTIPLIER) || 1.8),
    exchangeRate: parseFloat(process.env.EXCHANGE_RATE) || 7.2,
    skuPrefix: TARGET_STORE === 'B' ? 'VIP' : 'RADAR'
};

const RAW_OUTPUT_DIR = path.join(__dirname, '..', 'temu_output');
const AI_READY_DIR = path.join(__dirname, '..', 'temu_output', 'ai_ready');
const ARCHIVE_DIR = path.join(__dirname, '..', 'temu_output', 'archive');

function extractPriceRMB(rawPriceStr) {
    if (!rawPriceStr) return 10.0;
    const cleaned = String(rawPriceStr).split('-')[0].replace(/[^0-9.]/g, '');
    const num = parseFloat(cleaned);
    return (!isNaN(num) && num > 0) ? num : 10.0;
}

async function masterSync() {
    logger.info('══════════════════════════════════════════════════');
    logger.info(`  🔄 MASTER SYNC INGESTION — STORE [${TARGET_STORE}]`);
    logger.info(`  💰 Multiplier: ${CONFIG.multiplier}x | RMB Rate: ${CONFIG.exchangeRate}`);
    logger.info('══════════════════════════════════════════════════');

    if (!fs.existsSync(AI_READY_DIR)) {
        logger.warn(`⚠️ Directory not found: ${AI_READY_DIR}. Skipping sync.`);
        process.exit(0);
    }

    const aiFiles = fs.readdirSync(AI_READY_DIR).filter(f => f.startsWith('AI_READY_') && f.endsWith('.json'));
    if (aiFiles.length === 0) {
        logger.info('ℹ️ No AI_READY files to process.');
        process.exit(0);
    }

    // تجهيز مجلد الأرشيف
    if (!fs.existsSync(ARCHIVE_DIR)) fs.mkdirSync(ARCHIVE_DIR, { recursive: true });

    const client = await pool.connect();
    let totalSynced = 0;
    let totalDefectsRejected = 0;

    try {
        await client.query('BEGIN');

        for (const aiFile of aiFiles) {
            const aiFilePath = path.join(AI_READY_DIR, aiFile);
            const rawFileName = aiFile.replace('AI_READY_', '');
            const rawFilePath = path.join(RAW_OUTPUT_DIR, rawFileName);

            let aiProducts = [];
            let rawProducts = [];

            try {
                aiProducts = JSON.parse(fs.readFileSync(aiFilePath, 'utf8'));
                if (fs.existsSync(rawFilePath)) {
                    rawProducts = JSON.parse(fs.readFileSync(rawFilePath, 'utf8'));
                }
            } catch (err) {
                logger.error(`❌ Corrupted JSON in file: ${aiFile}`, { error: err.message });
                continue;
            }

            const rawProductMap = {};
            rawProducts.forEach(r => {
                const key = r.url || r.name || r.itemId || r.offerId;
                if (key) rawProductMap[key] = r;
            });

            for (const aiP of aiProducts) {
                const lookupKey = aiP.url || aiP.original_title;
                const rawP = rawProductMap[lookupKey];

                // 🛡️ حساب السعر بالدولار بدقة مع قسمة اليوان
                let priceRMB = 10.0;
                if (rawP?.offers?.price) {
                    priceRMB = extractPriceRMB(rawP.offers.price);
                } else if (rawP?.price) {
                    priceRMB = extractPriceRMB(rawP.price);
                } else if (aiP.price) {
                    priceRMB = extractPriceRMB(aiP.price);
                }

                const costInUSD = priceRMB / CONFIG.exchangeRate;
                const finalPriceUSD = Number((costInUSD * CONFIG.multiplier).toFixed(2));

                const rawTitle = aiP.ai_seo_title || aiP.original_title || '';
                
                // 🛡️ تطبيق قانون الزيرو غلطة على العنوان
                if (isJunkProduct(rawTitle)) {
                    logger.warn('🚫 [DEFECT REJECTED] Junk title detected', { title: rawTitle });
                    totalDefectsRejected++;
                    continue;
                }
                
                let title = cleanProductTitle(rawTitle);
                if (title.length > 78) title = title.substring(0, 78).trim();

                const description = String(aiP.ai_description || aiP.description || '').trim();
                
                // 🛡️ تطبيق قانون الزيرو غلطة على الوصف (ممنوع دخول وصف فارغ)
                if (!description || description.length < 20) {
                    logger.warn('🚫 [DEFECT REJECTED] Empty/Invalid description', { title });
                    totalDefectsRejected++;
                    continue;
                }

                // 🛡️ تجهيز المتغيرات (Variants) مع تحويل الأسعار
                let finalVariants = [];
                if (rawP?.skuList && Array.isArray(rawP.skuList) && rawP.skuList.length > 0) {
                    finalVariants = rawP.skuList.map(sku => {
                        const skuRmb = extractPriceRMB(sku.price || sku.salePrice) || priceRMB;
                        const skuCostUSD = skuRmb / CONFIG.exchangeRate;
                        return {
                            name: sku.skuName || sku.name || sku.properties || 'Standard Edition',
                            priceUSD: Number((skuCostUSD * CONFIG.multiplier).toFixed(2)),
                            stock: parseInt(sku.canBookCount || sku.quantity || sku.stock || 99, 10)
                        };
                    });
                }

                if (finalVariants.length === 0) {
                    finalVariants = [{ name: 'Standard Edition', priceUSD: finalPriceUSD, stock: 99 }];
                }

                const details = {
                    description: description,
                    specs: (aiP.ai_bullet_points || []).map((bp, i) => ({ label: `Feature ${i + 1}`, value: String(bp) })),
                    images: aiP.image ? [aiP.image] : (rawP?.images || [])
                };

                // تجزئة معرف فريد للمنتج
                const urlHash = crypto.createHash('md5').update(lookupKey || title).digest('hex').substring(0, 8).toUpperCase();
                const sku = `${CONFIG.skuPrefix}-${urlHash}`;
                const spuId = `SPU-${urlHash}`;
                const imageUrl = aiP.image || rawP?.pic_url || '';

                await client.query(`
                    INSERT INTO products (
                        sku, spu_id, title, selling_price, stock_quantity,
                        image_url, variants, store_type, is_active, product_details
                    )
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                    ON CONFLICT (sku) DO UPDATE SET 
                        selling_price = EXCLUDED.selling_price, 
                        title = EXCLUDED.title, 
                        image_url = EXCLUDED.image_url,
                        variants = EXCLUDED.variants, 
                        store_type = EXCLUDED.store_type,
                        product_details = EXCLUDED.product_details,
                        is_active = EXCLUDED.is_active
                `, [
                    sku, 
                    spuId, 
                    title, 
                    finalPriceUSD, 
                    0, 
                    imageUrl, 
                    JSON.stringify(finalVariants), 
                    TARGET_STORE, 
                    true, 
                    JSON.stringify(details)
                ]);

                totalSynced++;
            }

            // 🛡️ نقل الملفات للأرشيف بعد الانتهاء منها
            fs.renameSync(aiFilePath, path.join(ARCHIVE_DIR, `${Date.now()}_${aiFile}`));
            if (fs.existsSync(rawFilePath)) {
                fs.renameSync(rawFilePath, path.join(ARCHIVE_DIR, `${Date.now()}_${rawFileName}`));
            }
        }

        await client.query('COMMIT');
        logger.info(`\n🎉 [SYNC SUCCESS] Ingested: ${totalSynced} items | Rejected: ${totalDefectsRejected} defects`);
        
    } catch (error) {
        await client.query('ROLLBACK');
        logger.error('💀 [TRANSACTION FAILED] Master sync failed and rolled back', { error: error.message });
        process.exit(1);
    } finally {
        client.release();
        await pool.end();
    }
}

masterSync();