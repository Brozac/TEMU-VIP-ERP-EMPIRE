/**
 * 👑 TEMU VIP EMPIRE — Sales Sync v2.0
 * 
 * File: sync_temu_sales_v2.js
 * Role: Reads JSONL from convert_v2.js and upserts into PostgreSQL
 * 
 * Schema: temu_sales (id SERIAL, UNIQUE(order_id, sku), multi-SKU support)
 * 
 * Features:
 *   - Supports multi-SKU per order (v2 schema)
 *   - Proportional revenue/fee distribution
 *   - COGS calculation: Store B = selling_price / 3
 *   - Fill-gaps mode (for hybrid: only inserts missing records)
 *   - Idempotent: ON CONFLICT (order_id, sku) DO UPDATE
 * 
 * Usage:
 *   node sync_temu_sales_v2.js [STORE_TYPE]
 *   node sync_temu_sales_v2.js B
 *   node sync_temu_sales_v2.js B --fill-gaps-only
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { Pool } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

// ─── CONFIG ───
const targetStore = (process.argv[2] || 'B').toUpperCase();
const FILL_GAPS_ONLY = process.argv.includes('--fill-gaps-only');
const STORE_B_MULTIPLIER = 3.0;

if (targetStore !== 'A' && targetStore !== 'B') {
    console.error("❌ [FATAL] Invalid store type! Use 'A' or 'B'.");
    process.exit(1);
}

if (!process.env.DATABASE_URL) {
    console.error('❌ [FATAL] DATABASE_URL is missing.');
    process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });

// ─── MAIN SYNC ───
async function syncTemuSales() {
    console.log(`\n📊 [SALES SYNC v2.0] Store ${targetStore}`);
    console.log(`   Mode: ${FILL_GAPS_ONLY ? 'FILL GAPS ONLY (Hybrid)' : 'FULL SYNC'}\n`);

    const salesFilePath = path.join(__dirname, `../data/temu_export_${targetStore}.jsonl`);

    if (!fs.existsSync(salesFilePath)) {
        console.error(`❌ [FATAL] Sales file not found: ${salesFilePath}`);
        console.error('   Run convert_v2.js first, or check the data/ folder.');
        process.exit(1);
    }

    const client = await pool.connect();
    let processed = 0;
    let inserted = 0;
    let updated = 0;
    let skipped = 0;
    let errors = 0;

    try {
        // Load product map for COGS calculation
        console.log('  📦 Loading product catalog...');
        const productsResult = await client.query(
            'SELECT sku, selling_price, store_type, title FROM products WHERE store_type = $1',
            [targetStore]
        );
        const productsMap = new Map();
        productsResult.rows.forEach(row => {
            productsMap.set(row.sku, {
                selling_price: parseFloat(row.selling_price),
                store_type: row.store_type,
                title: row.title
            });
        });
        console.log(`     Loaded ${productsMap.size} products.\n`);

        // Group records by order_id for proportional distribution
        const orderGroups = new Map();

        const fileStream = fs.createReadStream(salesFilePath, { encoding: 'utf8' });
        const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

        for await (const line of rl) {
            if (!line.trim()) continue;
            try {
                const order = JSON.parse(line);
                const orderId = order.order_id;
                if (!orderGroups.has(orderId)) {
                    orderGroups.set(orderId, []);
                }
                orderGroups.get(orderId).push(order);
            } catch {
                skipped++;
            }
        }

        console.log(`  📄 Processing ${orderGroups.size} unique orders...\n`);

        await client.query('BEGIN');

        for (const [orderId, records] of orderGroups) {
            // Calculate total order value for proportional distribution
            const totalValue = records.reduce((sum, r) => {
                const unitPrice = parseFloat(r.gross_revenue || 0) / (parseInt(r.quantity) || 1);
                return sum + (unitPrice * (parseInt(r.quantity) || 1));
            }, 0) || 1;

            const totalGross = records.reduce((sum, r) => sum + parseFloat(r.gross_revenue || 0), 0);
            const totalFee = records.reduce((sum, r) => sum + parseFloat(r.platform_fee || 0), 0);

            for (const order of records) {
                const sku = order.sku;
                const quantity = parseInt(order.quantity) || 1;

                if (!sku) {
                    skipped++;
                    continue;
                }

            // Lookup product for COGS
                const product = productsMap.get(sku);
                
                // سعر البيع الفعلي (المقسم على الكمية لتجنب تكرار ضرب الكمية لاحقاً)
                let actualSellingPrice = parseFloat(order.gross_revenue || 0) / quantity;
                
                let dbPrice = 0;
                let storeType = targetStore;

                if (product) {
                    dbPrice = product.selling_price;
                    storeType = product.store_type || targetStore;
                } else {
                    console.log(`     ⚠️  SKU ${sku} not in DB. Using CSV price as fallback.`);
                }

                // Proportional distribution
                const skuValue = actualSellingPrice * quantity;
                const valueRatio = skuValue / totalValue;
                const revenueShare = totalGross * valueRatio;
                const feeShare = totalFee * valueRatio;

                // 🛡️ COGS Calculation (The Fix)
                // نستخدم سعر قاعدة البيانات كمرجع أساسي، وإذا لم يوجد نستخدم السعر الفعلي
                const referencePrice = dbPrice > 0 ? dbPrice : (actualSellingPrice > 0 ? actualSellingPrice : 0);
                const unitCost = storeType === 'B' ? (referencePrice / STORE_B_MULTIPLIER) : referencePrice;
                const skuCogs = unitCost * quantity;
                
                const netProfit = revenueShare - feeShare - skuCogs;

                // Check if record exists (for fill-gaps mode)
                if (FILL_GAPS_ONLY) {
                    const existing = await client.query(
                        'SELECT 1 FROM temu_sales WHERE order_id = $1 AND sku = $2',
                        [orderId, sku]
                    );
                    if (existing.rows.length > 0) {
                        skipped++;
                        continue;
                    }
                }

                // Upsert
                const result = await client.query(`
                    INSERT INTO temu_sales (
                        order_id, sku, quantity, gross_revenue, platform_fee,
                        cogs, net_profit, order_status, order_date, store_type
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
                    RETURNING xmax;
                `, [
                    orderId, sku, quantity, revenueShare, feeShare,
                    skuCogs, netProfit, order.order_status || 'completed',
                    new Date(order.date), storeType
                ]);

                // xmax = 0 means INSERT, > 0 means UPDATE
                if (result.rows[0].xmax === '0') {
                    inserted++;
                } else {
                    updated++;
                }

                processed++;

                const titleDisplay = product ? ` | "${product.title.substring(0, 25)}..."` : '';
                console.log(`     ✅ ${sku} x${quantity} | Rev: $${revenueShare.toFixed(2)} | Net: $${netProfit.toFixed(2)}${titleDisplay}`);
            }
        }

        await client.query('COMMIT');

        // Summary
        const totalRevenue = await client.query(
            'SELECT COALESCE(SUM(gross_revenue), 0) as rev, COALESCE(SUM(net_profit), 0) as profit FROM temu_sales WHERE store_type = $1',
            [targetStore]
        );

        console.log('\n═══════════════════════════════════════════════════════════════');
        console.log(`  ✅ SALES SYNC v2.0 COMPLETE — Store ${targetStore}`);
        console.log('═══════════════════════════════════════════════════════════════');
        console.log(`  📊 Orders processed:  ${orderGroups.size}`);
        console.log(`  ✅ Inserted:          ${inserted}`);
        console.log(`  🔄 Updated:           ${updated}`);
        console.log(`  ➖ Skipped:           ${skipped}`);
        console.log(`  ❌ Errors:            ${errors}`);
        console.log('───────────────────────────────────────────────────────────────');
        console.log(`  💰 Total Revenue:     $${parseFloat(totalRevenue.rows[0].rev).toFixed(2)}`);
        console.log(`  💵 Total Net Profit:  $${parseFloat(totalRevenue.rows[0].profit).toFixed(2)}`);
        console.log('═══════════════════════════════════════════════════════════════\n');

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('\n  ❌ [FATAL] Sync failed:', error.message);
        console.error(error.stack);
        process.exitCode = 1;
    } finally {
        client.release();
        await pool.end();
    }
}

syncTemuSales();