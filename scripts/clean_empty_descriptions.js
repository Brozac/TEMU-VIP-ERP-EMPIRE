/**
 * 👑 TEMU VIP EMPIRE — CSV Customs Inspector v3.0 (Zero-Defect Edition)
 * 
 * Role: Quality checks for ERP catalog CSV exports before seller-template mapping.
 * Checks: 
 *   - Multiline description integrity
 *   - Zero Chinese characters (Anti-Chinese text leakage)
 *   - Max 80 chars title enforcement
 *   - Dynamic column index resolution
 */

const fs = require('fs');
const path = require('path');
const logger = require('./utils/logger');

const DATA_DIR = path.join(__dirname, '../data');

// استخراج المتجر النشط من المدخلات
const rawArgs = process.argv.slice(2);
const storeArg = rawArgs.find(arg => arg.startsWith('--store='));
const TARGET_STORE = storeArg ? storeArg.split('=')[1].toUpperCase() : (process.argv[2] || process.env.STORE_TYPE || 'B');

// ─── 1. البحث الذكي عن ملف الـ CSV التابع للمتجر ───
function getLatestCsvFile(store) {
    if (!fs.existsSync(DATA_DIR)) return null;

    const files = fs.readdirSync(DATA_DIR)
        .filter(f => f.endsWith('.csv') && !f.includes('_CLEANED'))
        .filter(f => f.includes(`STORE_${store}`) || f.includes(`_${store}.csv`));
    
    if (files.length === 0) return null;

    files.sort((a, b) => {
        return fs.statSync(path.join(DATA_DIR, b)).mtime.getTime() - 
               fs.statSync(path.join(DATA_DIR, a)).mtime.getTime();
    });

    return path.join(DATA_DIR, files[0]);
}

// ─── 2. محلل CSV متقدم (RFC-4180) يدعم الأسطر المتعددة والفواصل ───
function parseCsvRows(text) {
    const rows = [];
    let currentRow = [];
    let currentField = '';
    let insideQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const nextChar = text[i + 1];

        if (char === '"') {
            if (insideQuotes && nextChar === '"') {
                currentField += '"';
                i++; // تجاوز علامة الاقتباس المزدوجة المحمية
            } else {
                insideQuotes = !insideQuotes;
            }
        } else if (char === ',' && !insideQuotes) {
            currentRow.push(currentField);
            currentField = '';
        } else if ((char === '\r' || char === '\n') && !insideQuotes) {
            if (char === '\r' && nextChar === '\n') i++;
            currentRow.push(currentField);
            if (currentRow.length > 1 || (currentRow.length === 1 && currentRow[0] !== '')) {
                rows.push(currentRow);
            }
            currentRow = [];
            currentField = '';
        } else {
            currentField += char;
        }
    }
    if (currentField || currentRow.length > 0) {
        currentRow.push(currentField);
        rows.push(currentRow);
    }
    return rows;
}

// ─── 3. إعادة بناء سطر CSV نظيف ───
function formatCsvRow(fields) {
    return fields.map(field => {
        const str = String(field ?? '');
        if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
            return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
    }).join(',');
}

// ─── 4. فحص الجمارك والفلترة الصارمة ───
function inspectAndCleanCsv() {
    logger.info('══════════════════════════════════════════════════');
    logger.info(`  🛡️ CUSTOMS INSPECTOR ACTIVE — STORE [${TARGET_STORE}]`);
    logger.info('══════════════════════════════════════════════════');
    
    const latestCsv = getLatestCsvFile(TARGET_STORE);
    if (!latestCsv) {
        logger.error(`❌ No CSV found for Store [${TARGET_STORE}] in data/ folder.`);
        process.exit(1);
    }

    logger.info(`📄 Inspecting file: [${path.basename(latestCsv)}]`);
    
    const rawContent = fs.readFileSync(latestCsv, 'utf8');
    const rows = parseCsvRows(rawContent);
    
    if (rows.length < 2) {
        logger.error(`⚠️ CSV file is empty or missing headers.`);
        process.exit(1);
    }

    const headers = rows[0];
    
    // العثور على الأعمدة الحساسة ديناميكياً
    const descColIdx = headers.findIndex(h => /desc/i.test(h));
    const titleColIdx = headers.findIndex(h => /title|name/i.test(h));
    const skuColIdx = headers.findIndex(h => /sku/i.test(h));
    const priceColIdx = headers.findIndex(h => /price/i.test(h));

    if (descColIdx === -1) {
        logger.error(`❌ Fatal: Could not find 'Description' column in CSV headers!`);
        process.exit(1);
    }

    const validRows = [headers];
    let removedEmptyDesc = 0;
    let removedChineseLeak = 0;
    let removedTitleOverlimit = 0;
    let keptCount = 0;

    const chineseRegex = /[\u4e00-\u9fa5]/; // كشف الكلمات الصينية

    for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        const sku = skuColIdx !== -1 ? row[skuColIdx] : `ROW_${i}`;
        const title = titleColIdx !== -1 ? (row[titleColIdx] || '').trim() : '';
        const description = (row[descColIdx] || '').trim();
        const price = priceColIdx !== -1 ? parseFloat(row[priceColIdx]) : 1.0;

        // 🛡️ فحص رقم 1: خلو الوصف
        if (!description || description.length < 25) {
            removedEmptyDesc++;
            logger.warn(`   🚫 [REJECTED] Empty/Short description -> SKU: ${sku}`);
            continue;
        }

        // 🛡️ فحص رقم 2: منع تسريب الحروف الصينية (بروتوكول الصين)
        if (chineseRegex.test(title) || chineseRegex.test(description)) {
            removedChineseLeak++;
            logger.warn(`   🚫 [REJECTED] Chinese characters detected -> SKU: ${sku}`);
            continue;
        }

        // 🛡️ فحص رقم 3: قانون الـ 80 حرف للعنوان
        if (title.length > 80) {
            // تصحيح تلقائي أو رفض
            row[titleColIdx] = title.substring(0, 78).trim();
            removedTitleOverlimit++;
        }

        // 🛡️ فحص رقم 4: سلامة السعر
        if (isNaN(price) || price <= 0) {
            logger.warn(`   🚫 [REJECTED] Invalid price ($${price}) -> SKU: ${sku}`);
            continue;
        }

        validRows.push(row);
        keptCount++;
    }

    // ─── 5. الحفظ النظيف ───
    const cleanedOutputName = latestCsv.replace('.csv', '_CLEANED.csv');
    const finalCsvString = validRows.map(r => formatCsvRow(r)).join('\r\n');
    
    fs.writeFileSync(cleanedOutputName, finalCsvString, 'utf8');

    // حفظ نسخة موحدة لسهولة سحبها من الناشر الآلي (Publisher)
    const standardCleanedPath = path.join(DATA_DIR, `TEMU_BATCH_${TARGET_STORE}_READY.csv`);
    fs.writeFileSync(standardCleanedPath, finalCsvString, 'utf8');

    logger.info('══════════════════════════════════════════════════');
    logger.info(`  ✅ CUSTOMS VERIFICATION COMPLETE`);
    logger.info(`  📦 ERP rows passing local checks: ${keptCount}`);
    logger.info(`  🗑️ Empty Desc:       ${removedEmptyDesc} dropped`);
    logger.info(`  🇨🇳 Chinese Text:      ${removedChineseLeak} dropped`);
    logger.info(`  ✂️ Titles Trimmed:    ${removedTitleOverlimit} auto-fixed`);
    logger.info(`  💾 Reviewed ERP export: ${path.basename(cleanedOutputName)}`);
    logger.info('══════════════════════════════════════════════════\n');

    if (keptCount === 0) {
        logger.error(`❌ Zero valid products remaining after inspection. Aborting upload.`);
        process.exit(1);
    }
}

inspectAndCleanCsv();