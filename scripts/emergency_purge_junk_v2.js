/**
 * 👑 TEMU VIP EMPIRE — EMERGENCY PURGE v3.0 (Zero-Defect Surgical Cleaner)
 * 
 * File: emergency_purge_junk_v2.js
 * Role: Cleans junk scraping artifacts & unpublishes bad listings.
 * 
 * Strategy:
 *   1. Scans target store for junk titles (icons, badges, artifacts)
 *   2. Delists/Deletes published junk from Temu using store-specific credentials
 *   3. Purges from local DB while strictly preserving financial history in temu_sales
 *   4. Cleans non-junk titles and queues them for Temu sync (temu_sync_required = true)
 * 
 * Safety: DRY-RUN by default. Pass --execute for live execution.
 */

const path = require('path');
const { Pool } = require('pg');
const axios = require('axios');
const crypto = require('crypto');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { cleanProductTitle, isJunkProduct } = require('./utils/productGuard');
const logger = require('./utils/logger');

// ─── 1. استخراج الإعدادات والمتجر ───
const rawArgs = process.argv.slice(2);
const EXECUTE = rawArgs.includes('--execute');

const storeArg = rawArgs.find(arg => arg.startsWith('--store='));
const TARGET_STORE = storeArg ? storeArg.split('=')[1].toUpperCase() : (process.env.STORE_TYPE || 'B');

const BASE_URL = process.env.TEMU_BASE_URL || 'https://openapi-b-global.temu.com/openapi/router';
const RATE_LIMIT_MS = 400;
const MAX_RETRIES = 3;

if (!process.env.DATABASE_URL) {
    logger.error('❌ DATABASE_URL is missing in .env');
    process.exit(1);
}

const pool = new Pool({ 
    connectionString: process.env.DATABASE_URL, 
    max: 5,
    idleTimeoutMillis: 10000 
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ─── 2. استخراج بيانات المتجر بدقة ───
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

async function callAPI(apiType, data, creds, retry = 0) {
    if (!creds.appKey || !creds.appSecret || !creds.accessToken || !creds.mallId) {
        throw new Error(`Temu API credentials not configured for Store [${creds.store}]`);
    }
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
        if (retry < MAX_RETRIES && (!err.response || err.response.status === 429 || err.response.status >= 500)) {
            const backoff = Math.pow(2, retry) * 1200;
            logger.warn(`API retry in ${backoff}ms (Attempt ${retry + 1})...`);
            await sleep(backoff);
            return callAPI(apiType, data, creds, retry + 1);
        }
        throw err;
    }
}

async function delistFromTemu(goodsId, creds) {
    return callAPI('bg.local.goods.sale.status.set', { goods_id: String(goodsId), status: '0' }, creds);
}

async function deleteFromTemu(goodsId, creds) {
    return callAPI('temu.local.goods.delete', { goods_id: String(goodsId) }, creds);
}

// ─── 3. محرك الجراحة والتطهير ───
async function emergencyPurge() {
    logger.info('══════════════════════════════════════════════════');
    logger.info(`  🧹 EMERGENCY PURGE v3.0 ACTIVE — STORE: [${TARGET_STORE}]`);
    logger.info(`  ⚙️ Mode: ${EXECUTE ? '🔴 LIVE EXECUTION' : '🟡 DRY-RUN (Preview Only)'}`);
    logger.info('══════════════════════════════════════════════════');

    const toDelete = [];
    const toClean = [];
    const apiResults = [];

    try {
        // فلترة المنتجات بحسب المتجر المستهدف
        let query = `
            SELECT sku, title, temu_goods_id, store_type 
            FROM products 
        `;
        const params = [];

        if (TARGET_STORE !== 'ALL') {
            query += ` WHERE store_type = $1 `;
            params.push(TARGET_STORE);
        }
        query += ` ORDER BY created_at DESC;`;

        const { rows: products } = await pool.query(query, params);
        logger.info(`🔍 Scanned ${products.length} products in Store [${TARGET_STORE}].\n`);

        for (const p of products) {
            if (isJunkProduct(p.title)) {
                toDelete.push(p);
                continue;
            }
            const cleaned = cleanProductTitle(p.title);
            if (cleaned !== p.title) {
                toClean.push({ ...p, newTitle: cleaned });
            }
        }

        // ─── تقرير المسح الأولي ───
        logger.info(`🗑️ Junk products to DELETE: ${toDelete.length}`);
        toDelete.slice(0, 10).forEach(p => {
            const apiStatus = p.temu_goods_id ? ` [Temu ID: ${p.temu_goods_id}]` : ' [Local Only]';
            logger.info(`   - [${p.sku}] "${p.title.substring(0, 45)}..."${apiStatus}`);
        });
        if (toDelete.length > 10) logger.info(`   ... and ${toDelete.length - 10} more`);

        logger.info(`\n✏️ Titles to CLEAN & SYNC: ${toClean.length}`);
        toClean.slice(0, 5).forEach(p => logger.info(`   - [${p.sku}] "${p.title.substring(0, 30)}..." ➡️ "${p.newTitle.substring(0, 30)}..."`));

        if (!EXECUTE) {
            logger.warn('\n⚠️ DRY-RUN COMPLETE: No changes made. Pass --execute to fire the purge.');
            return;
        }

        if (toDelete.length === 0 && toClean.length === 0) {
            logger.info('\n✅ Nothing to do. Database is 100% clean.');
            return;
        }

        // 🛡️ المرحلة الأولى: حذف المنتجات من Temu API في الذاكرة أولاً
        const withTemuId = toDelete.filter(p => p.temu_goods_id);
        const failedApiSkus = new Set();

        if (withTemuId.length > 0) {
            logger.info(`\n🔥 Phase 1: Calling Temu API delist for ${withTemuId.length} junk products...`);

            for (let i = 0; i < withTemuId.length; i++) {
                const p = withTemuId[i];
                const creds = getStoreCredentials(p.store_type || TARGET_STORE);

                logger.info(`[${i + 1}/${withTemuId.length}] Purging SKU: ${p.sku} (Store: ${creds.store})`);

                try {
                    await sleep(RATE_LIMIT_MS);
                    await delistFromTemu(p.temu_goods_id, creds);

                    try {
                        await sleep(RATE_LIMIT_MS);
                        await deleteFromTemu(p.temu_goods_id, creds);
                        logger.info(`   ✅ Deleted from Temu permanently`);
                        apiResults.push({ sku: p.sku, status: 'deleted' });
                    } catch (delErr) {
                        logger.warn(`   ⚠️ Delisted (soft delete) only: ${delErr.message.substring(0, 50)}`);
                        apiResults.push({ sku: p.sku, status: 'delisted_only' });
                    }
                } catch (err) {
                    logger.error(`   ❌ Temu API Delist Failed: ${err.message.substring(0, 80)}`);
                    logger.info(`   🛡️ Keeping in DB for safety.`);
                    apiResults.push({ sku: p.sku, status: 'api_failed', error: err.message });
                    failedApiSkus.add(p.sku);
                }
            }
        }

        // 🛡️ المرحلة الثانية: تنظيف وتحديث قاعدة البيانات بسرعة فائقة
        const finalDeleteList = toDelete.filter(p => !failedApiSkus.has(p.sku));

        logger.info(`\n🗑️ Phase 2: Updating local database (${finalDeleteList.length} deletes, ${toClean.length} cleanups)...`);
        
        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            // 🛡️ حذف السلع الخردة من products فقط دون المساس بـ temu_sales
            for (const p of finalDeleteList) {
                await client.query('DELETE FROM products WHERE sku = $1', [p.sku]);
            }

            // 🚀 تحديث العناوين وتفعيل علم مزامنتها مع Temu
            for (const p of toClean) {
                await client.query(`
                    UPDATE products 
                    SET title = $1, 
                        temu_sync_required = true, 
                        updated_at = CURRENT_TIMESTAMP 
                    WHERE sku = $2
                `, [p.newTitle, p.sku]);
            }

            await client.query('COMMIT');
        } catch (dbErr) {
            await client.query('ROLLBACK');
            throw dbErr;
        } finally {
            client.release();
        }

        // ─── الحصيلة النهائية ───
        logger.info('══════════════════════════════════════════════════');
        logger.info('  🎉 EMERGENCY PURGE COMPLETED SUCCESSFULLY');
        logger.info(`  🗑️ Local DB Purged:     ${finalDeleteList.length} products`);
        logger.info(`  ✏️ Titles Refined:      ${toClean.length} (Queued for Temu sync)`);
        logger.info(`  💰 Financial History:   100% PRESERVED in temu_sales`);
        
        const apiDeleted = apiResults.filter(r => r.status === 'deleted').length;
        const apiDelisted = apiResults.filter(r => r.status === 'delisted_only').length;
        const apiFailed = apiResults.filter(r => r.status === 'api_failed').length;
        
        logger.info(`  📡 Temu API Deleted:    ${apiDeleted}`);
        logger.info(`  ⚠️ Temu API Delisted:   ${apiDelisted}`);
        logger.info(`  🛡️ Temu API Failed:     ${apiFailed} (Retained in DB)`);
        logger.info('══════════════════════════════════════════════════\n');

    } catch (error) {
        logger.error('💀 Fatal Purge Error:', { error: error.message });
        process.exitCode = 1;
    }
}

// ─── التنفيذ المباشر والإغلاق النظيف ───
if (require.main === module) {
    (async () => {
        try {
            await emergencyPurge();
        } catch (e) {
            logger.error('Unhandled CLI Error:', { error: e.message });
            process.exitCode = 1;
        } finally {
            await pool.end(); 
        }
    })();
}

module.exports = { emergencyPurge };