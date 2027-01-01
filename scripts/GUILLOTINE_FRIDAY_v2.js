/**
 * 👑 TEMU VIP EMPIRE — THE GUILLOTINE v3.5 (JIT-Shielded Dead Stock Purger)
 * 
 * File: GUILLOTINE_FRIDAY_v2.js
 * Role: Cleans non-performing listings (< 3 sales in 7 days, older than 7 days)
 * 
 * Features:
 *   - JIT Active PO Shield: Never deletes products with open/pending Purchase Orders
 *   - Isolated Store Tokens & Mall IDs (Store A vs Store B)
 *   - Financial Protection: Never deletes historical records from temu_sales
 *   - Decoupled API calls & Telegram Friday Report
 */

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const crypto = require('crypto');
const axios = require('axios');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const logger = require('./utils/logger');
const { sendTelegramAlert } = require('./utils/telegramAlert');

// ─── 1. استخراج الإعدادات والمتجر النشط ───
const rawArgs = process.argv.slice(2);
const storeArg = rawArgs.find(arg => arg.startsWith('--store='));
const targetStore = storeArg ? storeArg.split('=')[1].toUpperCase() : (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2].toUpperCase() : 'B');
const isExecuteMode = rawArgs.includes('--execute');

const BASE_URL = process.env.TEMU_BASE_URL || 'https://openapi-b-global.temu.com/openapi/router';
const RATE_LIMIT_MS = 400;
const MAX_RETRIES = 3;
const SALES_THRESHOLD = Number.parseInt(process.env.SALES_THRESHOLD || '3', 10);
const AGE_DAYS = Number.parseInt(process.env.GUILLOTINE_AGE_DAYS || '7', 10);

if (targetStore !== 'A' && targetStore !== 'B') {
    logger.error("❌ Invalid store type! Use 'A' or 'B'.");
    process.exit(1);
}

const pool = new Pool({ 
    connectionString: process.env.DATABASE_URL, 
    max: 5,
    idleTimeoutMillis: 10000 
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ─── 2. استخراج مفاتيح المتجر ───
function getStoreCredentials(storeType = 'B') {
    const store = storeType.toUpperCase();
    const appKey = process.env.TEMU_APP_KEY;
    const appSecret = process.env.TEMU_APP_SECRET;
    const accessToken = process.env[`TEMU_ACCESS_TOKEN_${store}`];
    const mallId = process.env[`TEMU_MALL_ID_${store}`];
    return { appKey, appSecret, accessToken, mallId, store };
}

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

function buildRequestPayload(apiType, businessData, creds) {
    const timestamp = Math.floor(Date.now() / 1000);
    const params = {
        type: apiType,
        app_key: creds.appKey,
        access_token: creds.accessToken,
        timestamp: String(timestamp),
        data_type: 'JSON',
        ...businessData
    };

    if (creds.mallId && !params.mall_id) {
        params.mall_id = String(creds.mallId);
    }

    params.sign = generateSign(params, creds.appSecret);
    return params;
}

async function callTemuAPI(apiType, businessData, creds, retryCount = 0) {
    if (!creds.appKey || !creds.appSecret || !creds.accessToken || !creds.mallId) {
        throw new Error(`Temu API credentials not set for Store [${creds.store}].`);
    }

    const payload = buildRequestPayload(apiType, businessData, creds);

    try {
        const response = await axios.post(BASE_URL, payload, {
            headers: { 'Content-Type': 'application/json' },
            timeout: 30000
        });

        const result = response.data;
        if (result.error_response) {
            const err = result.error_response;
            throw new Error(`Temu API Error [${err.error_code}]: ${err.error_msg}`);
        }
        return result;
    } catch (error) {
        if (retryCount < MAX_RETRIES && (!error.response || error.response.status >= 500 || error.response.status === 429)) {
            const backoff = Math.pow(2, retryCount) * 1200;
            logger.warn(`API retry in ${backoff}ms (Attempt ${retryCount + 1})...`);
            await sleep(backoff);
            return callTemuAPI(apiType, businessData, creds, retryCount + 1);
        }
        throw error;
    }
}

async function delistFromTemu(goodsId, creds) {
    return callTemuAPI('bg.local.goods.sale.status.set', { goods_id: String(goodsId), status: '0' }, creds);
}

async function deleteFromTemu(goodsId, creds) {
    return callTemuAPI('temu.local.goods.delete', { goods_id: String(goodsId) }, creds);
}
// ─── محرك المقصلة الرئيسي (محمي بدرع JIT) ───
async function runGuillotine() {
    const creds = getStoreCredentials(targetStore);
    const DATA_DIR = path.join(__dirname, '../data');
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

    const exportPath = path.join(DATA_DIR, `TEMU_EXECUTION_LIST_STORE_${targetStore}_${new Date().toISOString().split('T')[0]}.csv`);

    logger.info('══════════════════════════════════════════════════');
    logger.info(`  🪓 THE GUILLOTINE v3.5 (JIT-SHIELDED) — STORE [${targetStore}]`);
    logger.info(`  ⚙️ Execution Mode: ${isExecuteMode ? 'LIVE PURGE (Executing Deletions)' : 'DRY RUN (Simulation Only)'}`);
    logger.info(`  🎯 Target: Age > ${AGE_DAYS} days, Sales < ${SALES_THRESHOLD}, & Zero Active JIT POs`);
    logger.info('══════════════════════════════════════════════════');

    const client = await pool.connect();

    try {
        // 1. مسح قاعدة البيانات مع استثناء المنتجات التي لديها أوامر شراء JIT نشطة
        const query = `
            SELECT 
                p.sku, 
                p.title,
                p.temu_goods_id,
                COALESCE(SUM(CASE WHEN s.order_date >= CURRENT_DATE - INTERVAL '7 days' AND s.order_status != 'Refunded' THEN s.quantity ELSE 0 END), 0)::int as sales_last_7_days,
                MAX(s.order_date) as last_sale_date
            FROM products p
            LEFT JOIN temu_sales s ON p.sku = s.sku
            WHERE p.created_at <= CURRENT_DATE - INTERVAL '${AGE_DAYS} days'
              AND p.store_type = $1
              AND p.is_active = true
              AND NOT EXISTS (
                  SELECT 1 FROM purchase_orders po 
                  WHERE po.sku = p.sku 
                    AND UPPER(po.status) NOT IN ('RECEIVED', 'AVAILABLE', 'CANCELLED')
              )
            GROUP BY p.sku, p.title, p.temu_goods_id
            HAVING 
                COALESCE(SUM(CASE WHEN s.order_date >= CURRENT_DATE - INTERVAL '7 days' AND s.order_status != 'Refunded' THEN s.quantity ELSE 0 END), 0) < $2
            ORDER BY sales_last_7_days ASC;
        `;

        const result = await client.query(query, [targetStore, SALES_THRESHOLD]);
        const deadProducts = result.rows;

        if (deadProducts.length === 0) {
            logger.info(`🛡️ Zero dead products found in Store [${targetStore}]. Catalog is highly optimized (JIT-protected).`);
            return;
        }

        logger.info(`⚠️ Found ${deadProducts.length} dead products eligible for termination.`);

        const withTemuId = deadProducts.filter(p => p.temu_goods_id);
        const withoutTemuId = deadProducts.filter(p => !p.temu_goods_id);

        logger.info(`   📡 Live on Temu: ${withTemuId.length}`);
        logger.info(`   📝 Local DB only: ${withoutTemuId.length}`);

        if (!isExecuteMode) {
            logger.warn('⚠️ DRY RUN MODE: No deletions performed. Pass --execute to fire the guillotine.');
            return;
        }

        const executionLog = [];
        let apiDeleted = 0;
        let apiFailed = 0;
        let dbPurged = 0;
        const failedApiSkus = new Set();

        // 🛡️ المرحلة الأولى: حذف المنتجات من Temu API خارج أي Transaction
        if (withTemuId.length > 0 && (!creds.appKey || !creds.appSecret || !creds.accessToken || !creds.mallId)) {
            logger.error(`Temu credentials are incomplete for Store [${targetStore}]; retaining all ${withTemuId.length} linked products locally.`);
            for (const p of withTemuId) failedApiSkus.add(p.sku);
        }

        if (withTemuId.length > 0 && creds.appKey && creds.appSecret && creds.accessToken) {
            logger.info('🔥 Phase 1: Calling Temu API Delist & Deletion...');

            for (let i = 0; i < withTemuId.length; i++) {
                const p = withTemuId[i];
                logger.info(`[${i + 1}/${withTemuId.length}] Purging SKU: ${p.sku} (Goods ID: ${p.temu_goods_id})`);

                try {
                    await sleep(RATE_LIMIT_MS);
                    await delistFromTemu(p.temu_goods_id, creds);

                    try {
                        await sleep(RATE_LIMIT_MS);
                        await deleteFromTemu(p.temu_goods_id, creds);
                        logger.info(`✅ Temu listing permanently deleted`);
                    } catch (delErr) {
                        logger.warn(`Delisted, permanent delete skipped: ${delErr.message.substring(0, 50)}`);
                        failedApiSkus.add(p.sku);
                    }

                    if (!failedApiSkus.has(p.sku)) apiDeleted++;
                } catch (apiErr) {
                    logger.error(`❌ Temu API Deletion Failed for ${p.sku}: ${apiErr.message}`);
                    apiFailed++;
                    failedApiSkus.add(p.sku);
                }
            }
        }

        // 🛡️ المرحلة الثانية: تنظيف قاعدة البيانات المحلية (مع حماية temu_sales)
        const productsToDelete = [
            ...withTemuId.filter(p => !failedApiSkus.has(p.sku)),
            ...withoutTemuId
        ];

        logger.info(`🗑️ Phase 2: Purging ${productsToDelete.length} items from local database...`);

        await client.query('BEGIN');
        for (const p of productsToDelete) {
            await client.query('DELETE FROM products WHERE sku = $1', [p.sku]);
            dbPurged++;

            executionLog.push({
                sku: p.sku,
                title: p.title,
                sales_last_7_days: p.sales_last_7_days,
                temu_goods_id: p.temu_goods_id,
                status: p.temu_goods_id ? 'api_deleted_and_db_purged' : 'db_purged_only',
                timestamp: new Date().toISOString()
            });
        }
        await client.query('COMMIT');

        // 3. تصدير تقرير المقصلة
        const headers = "SKU,Product_Title,Sales_Last_7_Days,Temu_Goods_ID,Status,Timestamp,Store\n";
        const rows = executionLog.map(p => 
            `${p.sku},"${(p.title || '').replace(/"/g, '""')}",${p.sales_last_7_days},${p.temu_goods_id || 'N/A'},${p.status},${p.timestamp},STORE_${targetStore}`
        ).join("\n");

        fs.writeFileSync(exportPath, headers + rows, 'utf8');

        // 4. إرسال تقرير المقصلة إلى تيليجرام
        await sendTelegramAlert(
            `🪓 *تقرير المقصلة الأسبوعية (Store ${targetStore})*\n` +
            `• *المنتجات الميتة المحذوفة:* ${dbPurged}\n` +
            `• *حُذفت من Temu API:* ${apiDeleted}\n` +
            `• *حماية JIT & المبيعات:* 100% نشطة`
        );

        logger.info('══════════════════════════════════════════════════');
        logger.info(`  ✅ THE GUILLOTINE PROTOCOL EXECUTED`);
        logger.info(`  🎯 Dead Products:   ${deadProducts.length}`);
        logger.info(`  📡 Temu API Purged: ${apiDeleted}`);
        logger.info(`  ⚠️ API Failures:    ${apiFailed}`);
        logger.info(`  🗑️ Local DB Purged: ${dbPurged}`);
        logger.info(`  🛡️ JIT POs Shield:  100% PROTECTED`);
        logger.info(`  💰 Financial Sales: 100% PRESERVED in temu_sales`);
        logger.info(`  📄 Audit Report:    ${path.basename(exportPath)}`);
        logger.info('══════════════════════════════════════════════════\n');

    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        logger.error('💀 Fatal Guillotine jam:', { error: error.message });
        process.exitCode = 1;
    } finally {
        client.release();
        await pool.end();
    }
}

runGuillotine();
