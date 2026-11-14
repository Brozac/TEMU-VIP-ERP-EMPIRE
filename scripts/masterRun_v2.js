/**
 * 👑 TEMU VIP EMPIRE — MASTER ORCHESTRATOR v3.5 (Zero-Defect Edition)
 * 
 * Dynamic Multi-Store Support (Store A Radar vs Store B VIP)
 * Clean Exit & Signal Forwarding
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const logger = require('./utils/logger');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ─── 1. استخراج الإعدادات والمتغيرات بذكاء ───
const rawArgs = process.argv.slice(2);

// استخراج المتجر: الأولوية لـ CLI flag ثم ENV ثم الافتراضي B (VIP)
const storeArg = rawArgs.find(arg => arg.startsWith('--store='));
const targetStore = storeArg ? storeArg.split('=')[1].toUpperCase() : (process.env.STORE_TYPE || 'B');

// استخراج رابط السكاوت (أي مدخل يبدأ بـ http)
const scoutUrl = rawArgs.find(arg => arg.startsWith('http'));

// أوامر إضافية
const isGuillotine = rawArgs.includes('--guillotine');

// 🛡️ تتبع العملية النشطة لقتلها نظيفاً عند التوقف المفاجئ
let currentChild = null;

function runScript(scriptName, args = []) {
  return new Promise((resolve, reject) => {
    logger.info(`▶️ Running: [${scriptName}]`, { args, store: targetStore });
    
    currentChild = spawn('node', [path.join(__dirname, scriptName), ...args], { 
      stdio: 'inherit',
      env: { ...process.env, STORE_TYPE: targetStore }
    });
    
    currentChild.on('close', (code) => {
      currentChild = null;
      if (code === 0) {
        logger.info(`✅ Finished: [${scriptName}]`);
        resolve();
      } else {
        logger.error(`❌ Failed: [${scriptName}] with exit code ${code}`);
        reject(new Error(`${scriptName} failed with exit code ${code}`));
      }
    });
    
    currentChild.on('error', (err) => {
      currentChild = null;
      reject(err);
    });
  });
}

// 🛡️ اعتراض إشارات الإيقاف لتفادي تعليق السيرفر (Zombie Processes)
function handleTermination(signal) {
  logger.warn(`⚠️ Received ${signal}. Shutting down orchestrator cleanly...`);
  if (currentChild && !currentChild.killed) {
    logger.warn('Terminating running child process...');
    currentChild.kill('SIGTERM');
  }
  process.exit(1);
}

process.on('SIGINT', () => handleTermination('SIGINT'));
process.on('SIGTERM', () => handleTermination('SIGTERM'));

async function masterRun() {
  logger.info('══════════════════════════════════════════════════');
  logger.info(`  👑 MASTER ORCHESTRATOR v3.5 — ACTIVE STORE: [${targetStore}]`);
  logger.info(`  🎯 MODE: ${targetStore === 'B' ? 'VIP EMPIRE (3.0x Pricing)' : 'RADAR (Dropshipping)'}`);
  logger.info('══════════════════════════════════════════════════');

  try {
    // 1️⃣ الصياد (Scout) — يعمل فقط إذا تم إرسال رابط 1688
    if (scoutUrl) {
      logger.info(`🕵️ Scout activated with target URL`);
      // يدعم السكربتين حسب الاسم المتوفر
      const scoutScript = fs.existsSync(path.join(__dirname, '1688_scout_url.js')) ? '1688_scout_url.js' : '1688_scout.js';
      await runScript(scoutScript, [scoutUrl]); 
      await sleep(2000);
    }

    // 2️⃣ القناص (Sniper v2 - سحب الداتا وترجمتها بـ Gemini/Qwen وتطبيق 3.0x)
    logger.info('🎯 Running 1688 Sniper V2 (Data Extraction & AI Copywriting)');
    await runScript('bulk_1688_sniper_v2.js', [`--store=${targetStore}`]);
    await sleep(2000);

    // 2.5️⃣ الجسر الرابط (Master Sync - إدخال البيانات المجهزة إلى PostgreSQL)
    logger.info('🔄 Syncing AI-ready products to Database');
    await runScript('masterSync.js', [`--store=${targetStore}`]);
    await sleep(2000);

    // 3️⃣ المحاسب ومزامنة المبيعات (Sales Sync)
    const hasApiCreds = process.env.TEMU_APP_KEY && process.env.TEMU_APP_SECRET && process.env.TEMU_ACCESS_TOKEN;
    const rawExportPath = path.join(__dirname, `../data/temu_raw_export_${targetStore}.csv`);
    const hasCsv = fs.existsSync(rawExportPath);

    if (hasApiCreds) {
      logger.info(`📊 Fetching Sales via Temu Open API for Store ${targetStore}`);
      await runScript('night_harvest_v2.js', ['--hours=24', `--store=${targetStore}`]);
    } else if (hasCsv) {
      logger.info(`📊 CSV Mode: Syncing sales for Store ${targetStore}`);
      await runScript('convert.js', [targetStore]);
      await sleep(1000);
      await runScript('sync_sales.js', [targetStore]);
    } else {
      logger.warn(`⚠️ No sales source available for Store ${targetStore} (Skipping Sales Sync)`);
    }
    await sleep(2000);

    // 4️⃣ المستخرج (Export v2 - إعداد ملف الـ CSV لـ Temu Batch Upload)
    logger.info(`📦 Generating Temu Batch CSV for Store ${targetStore}`);
    await runScript('export_v2.js', [targetStore]);
    await sleep(2000);

    // 5️⃣ مفتش الجمارك (Customs Inspector - قانون Zero-Defect الصارم)
    logger.info('🛡️ Customs Inspector: Filtering defective items & empty descriptions');
    await runScript('clean_empty_descriptions.js', [targetStore]);
    await sleep(2000);

    // 6️⃣ الناشر (Publisher - النشر الآلي لـ Temu)
    if (hasApiCreds) {
      logger.info(`🚀 Publishing verified products directly to Temu Store ${targetStore}`);
      await runScript('temuApiPublisher.js', ['publish', targetStore]);
    } else {
      logger.warn(`⚠️ No API Keys found. Products prepared in: data/export_${targetStore}_CLEANED.csv for manual upload.`);
    }

    // 7️⃣ المقصلة (Guillotine - مسح المنتجات الميتة إذا طُلب)
    if (isGuillotine) {
      logger.info(`⚔️ Executing Guillotine Protocol for Store ${targetStore}`);
      await runScript('GUILLOTINE_FRIDAY_v2.js', [targetStore, '--execute']);
    }

    logger.info('══════════════════════════════════════════════════');
    logger.info(`  ✅ PIPELINE SUCCESSFUL FOR STORE [${targetStore}] — ZERO DEFECTS`);
    logger.info('══════════════════════════════════════════════════');

  } catch (error) {
    logger.error('❌ Pipeline stopped unexpectedly', { error: error.message });
    process.exit(1);
  }
}

masterRun();