/**
 * 👑 TEMU VIP EMPIRE — CSV Converter v2.0
 * 
 * File: convert_v2.js
 * Role: Converts raw Temu CSV export to system-compatible JSONL
 * 
 * Expected CSV format from Temu Seller Center:
 *   order_id, order_date, sku, quantity, gross_revenue, platform_fee, order_status
 *   OR
 *   order_id, order_date, product_name, sku, quantity, unit_price, total_amount, platform_fee, order_status
 * 
 * Output: data/temu_export_%%STORE%%.jsonl
 *   Each line: { order_id, sku, quantity, gross_revenue, platform_fee, order_status, date }
 * 
 * Usage:
 *   node convert_v2.js [STORE_TYPE]
 *   node convert_v2.js B
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');

const targetStore = (process.argv[2] || 'B').toUpperCase();
const inputPath = path.join(__dirname, `../data/temu_raw_export_${targetStore}.csv`);
const outputPath = path.join(__dirname, `../data/temu_export_${targetStore}.jsonl`);

if (!fs.existsSync(inputPath)) {
    console.error(`❌ [FATAL] Input file not found: ${inputPath}`);
    console.error('   Please place your Temu export CSV in the data/ folder.');
    process.exit(1);
}

function parseCSVLine(line) {
    // Simple CSV parser (handles quoted fields with commas)
    const result = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const char = line[i];

        if (char === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i++; // Skip escaped quote
            } else {
                inQuotes = !inQuotes;
            }
        } else if (char === ',' && !inQuotes) {
            result.push(current.trim());
            current = '';
        } else {
            current += char;
        }
    }
    result.push(current.trim());
    return result;
}

function detectColumnMapping(headers) {
    /**
     * Auto-detect CSV column mapping
     * Supports multiple Temu export formats
     */
    const lowerHeaders = headers.map(h => h.toLowerCase().trim().replace(/\s+/g, '_'));

    const mapping = {
        order_id: -1,
        order_date: -1,
        sku: -1,
        quantity: -1,
        gross_revenue: -1,
        platform_fee: -1,
        order_status: -1,
        product_name: -1,
        unit_price: -1,
        total_amount: -1
    };

    // Try to match each header
    lowerHeaders.forEach((h, idx) => {
        if (h.includes('order') && (h.includes('id') || h.includes('sn') || h.includes('number'))) mapping.order_id = idx;
        if (h.includes('date') || h.includes('time') || h.includes('created')) mapping.order_date = idx;
        if (h.includes('sku') || h.includes('sku_sn') || h.includes('product_code')) mapping.sku = idx;
        if (h.includes('quantity') || h.includes('qty') || h.includes('num')) mapping.quantity = idx;
        if (h.includes('gross') || h.includes('revenue') || h.includes('total') || h.includes('amount')) mapping.gross_revenue = idx;
        if (h.includes('fee') || h.includes('commission') || h.includes('platform') || h.includes('service')) mapping.platform_fee = idx;
        if (h.includes('status') || h.includes('state')) mapping.order_status = idx;
        if (h.includes('name') || h.includes('title')) mapping.product_name = idx;
        if (h.includes('unit') || h.includes('price') && !h.includes('total')) mapping.unit_price = idx;
        if (h.includes('total') && h.includes('amount')) mapping.total_amount = idx;
    });

    // Fallback: if gross_revenue not found, try total_amount
    if (mapping.gross_revenue === -1 && mapping.total_amount !== -1) {
        mapping.gross_revenue = mapping.total_amount;
    }

    return mapping;
}

async function convert() {
    console.log(`\n📁 [CONVERT v2.0] Store ${targetStore}`);
    console.log(`   Input:  ${inputPath}`);
    console.log(`   Output: ${outputPath}\n`);

    const fileStream = fs.createReadStream(inputPath, { encoding: 'utf8' });
    const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

    let lineNum = 0;
    let headers = [];
    let mapping = null;
    let converted = 0;
    let skipped = 0;
    let orderMap = new Map(); // Group by order_id for multi-SKU detection

    for await (const line of rl) {
        lineNum++;

        if (lineNum === 1) {
            headers = parseCSVLine(line);
            mapping = detectColumnMapping(headers);

            console.log(`   📊 Detected columns: ${headers.join(' | ')}`);
            console.log(`   🗺️  Mapping: order_id=${mapping.order_id}, sku=${mapping.sku}, qty=${mapping.quantity}, revenue=${mapping.gross_revenue}, fee=${mapping.platform_fee}, status=${mapping.order_status}, date=${mapping.order_date}\n`);

            if (mapping.order_id === -1 || mapping.sku === -1) {
                console.error('❌ [FATAL] Could not detect required columns (order_id, sku)');
                console.error('   Expected headers: order_id, sku, quantity, gross_revenue, platform_fee');
                process.exit(1);
            }
            continue;
        }

        if (!line.trim()) continue;

        const fields = parseCSVLine(line);
        // Cleanup functions
        const cleanNumber = (val) => {
            if (!val) return 0;
            // Remove currency symbols, commas, and spaces, keep minus sign and decimal
            return parseFloat(String(val).replace(/[^\d.-]/g, '')) || 0;
        };
        const orderId = fields[mapping.order_id] || '';
        const sku = fields[mapping.sku] || '';
        const quantity = parseInt(fields[mapping.quantity] || '1') || 1;
        const grossRevenue = parseFloat(fields[mapping.gross_revenue] || '0') || 0;
        const platformFee = parseFloat(fields[mapping.platform_fee] || '0') || 0;
        const status = fields[mapping.order_status] || 'completed';
        const dateStr = fields[mapping.order_date] || new Date().toISOString();

        if (!orderId || !sku) {
            skipped++;
            continue;
        }

        // Parse date (handles multiple formats)
        let orderDate;
        try {
            orderDate = new Date(dateStr);
            if (isNaN(orderDate.getTime())) {
                // Try common Temu formats
                const formats = [
                    /(\d{4}-\d{2}-\d{2})/,           // 2026-09-01
                    /(\d{2}\/\d{2}\/\d{4})/,          // 09/01/2026
                    /(\d{2}-\d{2}-\d{4})/,            // 01-09-2026
                ];
                for (const fmt of formats) {
                    const match = dateStr.match(fmt);
                    if (match) {
                        orderDate = new Date(match[1]);
                        break;
                    }
                }
            }
        } catch {
            orderDate = new Date();
        }

        const record = {
            order_id: orderId,
            sku: sku,
            quantity: quantity,
            gross_revenue: grossRevenue,
            platform_fee: platformFee,
            order_status: status,
            date: orderDate.toISOString(),
            store_type: targetStore,
            source: 'csv_export'
        };

        // Group by order_id for multi-SKU tracking
        if (!orderMap.has(orderId)) {
            orderMap.set(orderId, []);
        }
        orderMap.get(orderId).push(record);

        converted++;
    }

    // Write JSONL
    const outputDir = path.dirname(outputPath);
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }

    const outputStream = fs.createWriteStream(outputPath, { flags: 'w' });

    for (const [orderId, records] of orderMap) {
        for (const record of records) {
            outputStream.write(JSON.stringify(record) + '\n');
        }
    }

    outputStream.end();

    // Wait for stream to finish
    await new Promise((resolve, reject) => {
        outputStream.on('finish', resolve);
        outputStream.on('error', reject);
    });

    // Stats
    const multiSkuOrders = Array.from(orderMap.values()).filter(r => r.length > 1).length;

    console.log('═══════════════════════════════════════════════════════════════');
    console.log('  ✅ CONVERT COMPLETE');
    console.log(`  📄 Lines read:     ${lineNum - 1}`);
    console.log(`  ✅ Converted:      ${converted}`);
    console.log(`  ⚠️  Skipped:       ${skipped}`);
    console.log(`  📦 Unique orders:  ${orderMap.size}`);
    console.log(`  🔀 Multi-SKU:      ${multiSkuOrders} orders`);
    console.log(`  💾 Output:         ${outputPath}`);
    console.log('═══════════════════════════════════════════════════════════════\n');
}

convert().catch(err => {
    console.error('❌ [FATAL] Conversion failed:', err.message);
    process.exit(1);
});