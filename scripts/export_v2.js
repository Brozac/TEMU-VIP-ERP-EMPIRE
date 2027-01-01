/**
 * 👑 TEMU VIP EMPIRE — EXPORT V2.5 (Batch CSV Generator)
 * 
 * Role: Exports reviewed ERP product data to CSV for mapping to Temu's current seller template.
 * Features:
 *   - Auto-creates data/ folder if missing
 *   - Dynamic Store handling (Store A Radar vs Store B VIP)
 *   - 1.4x Realistic Reference Price (Market Price)
 *   - Strict 78-char Title limit & Anti-Chinese Leakage filter
 */

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { cleanProductTitle, isJunkProduct } = require('./utils/productGuard');
const logger = require('./utils/logger');

// ─── 1. استخراج المتجر وتجهيز المسارات ───
const rawArgs = process.argv.slice(2);
const storeArg = rawArgs.find(arg => arg.startsWith('--store='));
const targetStore = storeArg ? storeArg.split('=')[1].toUpperCase() : (process.argv[2] || process.env.STORE_TYPE || 'B').toUpperCase();

const DATA_DIR = path.join(__dirname, '../data');
const todayStr = new Date().toISOString().split('T')[0];
const exportPath = path.join(DATA_DIR, `TEMU_BATCH_UPLOAD_STORE_${targetStore}_${todayStr}.csv`);

const pool = new Pool({ 
    connectionString: process.env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 10000 
});

// هروب الحقول وحمايتها داخل CSV (RFC-4180 Compliant)
function escapeCSV(text) {
    if (text === null || text === undefined || text === '') return '""';
    const raw = String(text)
        .replace(/(\r\n|\n|\r)/gm, ' ') // استبدال فواصل الأسطر بمسافة لتجنب كسر الصفوف
        .trim();
    const cleanStr = (/^[\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw)
        .replace(/"/g, '""');           // حماية علامات التنصيص
    return `"${cleanStr}"`;
}

const chineseRegex = /[\u4e00-\u9fa5]/;

async function generateTemuBatchCSV() {
    logger.info('══════════════════════════════════════════════════');
    logger.info(`  📦 CSV EXPORTER ACTIVE — TARGET STORE: [${targetStore}]`);
    logger.info(`  📄 Destination: ${path.basename(exportPath)}`);
    logger.info('══════════════════════════════════════════════════');

    // التأكد من وجود مجلد data/ لتفادي كراش السيرفر
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    const client = await pool.connect();
    try {
        const query = `
            SELECT sku, spu_id, title, selling_price, stock_quantity, 
                   image_url, variants, product_details
            FROM products 
            WHERE store_type = $1 AND is_active = true
            ORDER BY created_at DESC
        `;
        const { rows: products } = await client.query(query, [targetStore]);

        if (products.length === 0) {
            logger.warn(`⚠️ No active ERP products found for Store [${targetStore}].`);
            return;
        }

        logger.info(`🔍 Processing ${products.length} products for export...`);
        const jitListingEnabled =
              process.env.TEMU_FULFILLMENT_MODEL === 'FULLY_MANAGED' &&
              process.env[`TEMU_JIT_LISTING_ENABLED_${targetStore}`] === 'true';
        const jitListingStock = parseInt(process.env[`TEMU_JIT_LISTING_STOCK_${targetStore}`] || '99', 10);
        if (jitListingEnabled && (!Number.isInteger(jitListingStock) || jitListingStock <= 0)) {
              throw new Error(`TEMU_JIT_LISTING_STOCK_${targetStore} must be a positive whole number.`);
        }

        const spuMap = new Map();
        let skippedDefects = 0;

        for (const p of products) {
            // 🛡️ فحص الزيرو ديفكت
            if (isJunkProduct(p.title) || chineseRegex.test(p.title)) {
                skippedDefects++;
                continue;
            }

            let spuId = p.spu_id;
            if (!spuId) {
                const parts = p.sku.split('-');
                spuId = parts.length > 1 ? `SPU-${parts[1]}` : `SPU-${p.sku}`;
            }

            let title = cleanProductTitle(p.title);
            if (title.length > 78) title = title.substring(0, 78).trim();

            if (!spuMap.has(spuId)) {
                spuMap.set(spuId, {
                    spuId,
                    title,
                    basePrice: parseFloat(p.selling_price) || 10.0,
                    images: [],
                    description: '',
                    bullets: [],
                    variants: []
                });
            }

            const spu = spuMap.get(spuId);
            let details = {};
            if (p.product_details) {
                details = typeof p.product_details === 'string' ? JSON.parse(p.product_details) : p.product_details;
            }

            // البحث عن أفضل وصف متوفر
            const actualDesc = (details.clean_description || details.description || '').trim();
            if (!spu.description && actualDesc) {
                // منع تسريب الصينية في الوصف
                if (!chineseRegex.test(actualDesc)) {
                    spu.description = actualDesc.length > 1990 ? actualDesc.substring(0, 1990) + '...' : actualDesc;
                }
            }
            
            // استخراج النقاط التسويقية (Bullets)
            if (details.specs && Array.isArray(details.specs) && spu.bullets.length === 0) {
                spu.bullets = details.specs
                    .map(s => `${s.label || ''}: ${s.value || ''}`)
                    .filter(b => b.length > 3)
                    .slice(0, 5);
            }

            if (details.images && details.images.length > 0) {
                spu.images = details.images;
            } else if (p.image_url) {
                spu.images = [p.image_url];
            }

            // تجهيز المتغيرات (Variants)
            let vars = [];
            try { 
                vars = typeof p.variants === 'string' ? JSON.parse(p.variants) : (p.variants || []); 
            } catch(e) {}
            
            if (vars.length > 0) {
                vars.forEach((v, index) => {
                    const variantStock = Number(v.stock);
                    const physicalStock = variantStock > 0 ? variantStock : Number(p.stock_quantity);
                    spu.variants.push({
                        sku: `${p.sku}-${index + 1}`,
                        price: parseFloat(v.priceUSD || p.selling_price).toFixed(2),
                        stock: physicalStock > 0 ? physicalStock : (jitListingEnabled ? jitListingStock : 0),
                        var1: v.name || 'Standard Edition'
                    });
                });
            } else {
                spu.variants.push({
                    sku: p.sku,
                    price: parseFloat(p.selling_price).toFixed(2),
                    stock: Number(p.stock_quantity) > 0 ? Number(p.stock_quantity) : (jitListingEnabled ? jitListingStock : 0),
                    var1: 'Standard Edition'
                });
            }
        }

        // بناء ملف الـ CSV
        const headers = [
            'SPU_ID', 'SKU', 'Product Name', 'List Price', 
            'Market Price', 'Stock', 'Main Image URL', 
            'Variation 1', 'Description', 'Bullet Point 1'
        ];

        let csvLines = [headers.map(h => escapeCSV(h)).join(',')];
        let totalRows = 0;

        for (const [, spu] of spuMap) {
            // 🛡️ سعر مرجعي معقول للشطب (1.4x)
            const marketPrice = (spu.basePrice * 1.4).toFixed(2);
            const mainImg = spu.images[0] || '';
            const bullet1 = spu.bullets[0] || '';

            for (const v of spu.variants) {
                const row = [
                    escapeCSV(spu.spuId),
                    escapeCSV(v.sku),
                    escapeCSV(spu.title),
                    v.price,
                    marketPrice,
                    v.stock,
                    escapeCSV(mainImg),
                    escapeCSV(v.var1),
                    escapeCSV(spu.description),
                    escapeCSV(bullet1)
                ];
                csvLines.push(row.join(','));
                totalRows++;
            }
        }

        fs.writeFileSync(exportPath, csvLines.join('\r\n'), 'utf8');

        logger.info('══════════════════════════════════════════════════');
        logger.info(`  ✅ ERP CATALOG CSV GENERATION COMPLETE`);
        logger.info(`  🎯 SPU Groups:    ${spuMap.size}`);
        logger.info(`  📊 Total Rows:    ${totalRows}`);
        logger.info(`  🛡️ Dropped Junk:  ${skippedDefects}`);
        logger.info(`  💾 Export Saved:  ${path.basename(exportPath)}`);
        logger.info('══════════════════════════════════════════════════\n');

    } catch (error) {
        logger.error('❌ Failed to generate Temu Batch CSV:', { error: error.message });
        process.exitCode = 1;
    } finally {
        client.release();
        await pool.end();
    }
}

generateTemuBatchCSV();