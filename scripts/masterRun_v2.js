/**
 * 👑 TEMU VIP EMPIRE — MASTER ORCHESTRATOR v4.0 (Zero-Touch Autonomous Edition)
 * 
 * Dynamic Multi-Store Support (Store A Radar vs Store B VIP)
 * Auto-Niche Rotator when running in Autonomous Mode without manual URL
 * Clean Exit, Signal Forwarding & Telegram Reporting
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const logger = require('./utils/logger');
const { sendTelegramAlert } = require('./utils/telegramAlert');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const rawArgs = process.argv.slice(2);

const storeArg = rawArgs.find(arg => arg.startsWith('--store='));
const targetStore = storeArg ? storeArg.split('=')[1].toUpperCase() : (process.env.STORE_TYPE || 'B');
if (!['A', 'B'].includes(targetStore)) {
  throw new Error(`Invalid store [${targetStore}]. Use --store=A or --store=B.`);
}

const manualScoutUrl = rawArgs.find(arg => arg.startsWith('http'));
const isHeadless = rawArgs.includes('--headless');
const isGuillotine = rawArgs.includes('--guillotine');

// 🎯 قاموس النيتشات الذكي (اكتب أي كلمة صينية أو إنجليزية وسيحولها النظام تلقائياً إلى رابط بحث 1688 مرتب بالأكثر مبيعاً)
const NICHE_KEYWORDS = {
  // 👑 Store B (VIP Empire - 3.0x): سلع عالية القيمة، تقنية، ديكور فاخر، وأدوات ذكية
  B: [
    '智能家居',         // Smart Home Devices (أجهزة المنزل الذكي)
    '车载黑科技',       // Car Tech Gadgets (إكسسوارات السيارات الذكية)
    '创意厨房神器',     // Premium Kitchen Tools (أدوات المطبخ المبتكرة)
    '办公桌收纳神器',   // Desk Setup & Organizers (تنظيم المكتب والسيت أب)
    '户外露营装备',     // Outdoor & Camping Gear (معدات التخييم والرحلات)
    '咖啡器具套装',     // Coffee & Espresso Accessories (أدوات القهوة المختصة)
    '智能健康按摩仪',   // Smart Massagers & Wellness (أجهزة التدليك والعناية)
    '浴室高级收纳架',   // Luxury Bathroom Organizers (منظمات الحمام الفاخرة)
  ],

  // ⚡ Store A (Radar Dropship - 1.8x): سلع تريندي، استهلاكية سريعة الدوران
  A: [
    '百货日用品创意',   // Trending Everyday Gadgets (أدوات يومية مبتكرة)
    '手机配件创意',     // Mobile & MagSafe Accessories (إكسسوارات الهواتف)
    '宠物智能用品',     // Pet Accessories & Toys (مستلزمات الحيوانات الأليفة)
    '美妆工具收纳',     // Beauty & Makeup Tools (أدوات التجميل)
    '儿童益智玩具',     // Educational Kids Toys (ألعاب تعليمية للأطفال)
    '家居清洁神器',     // Home Cleaning Gadgets (أدوات التنظيف الذكية)
  ]
};

function getNextAutoUrl(store) {
  const stateFile = path.join(__dirname, '../data/niche_rotator.json');
  let state = { A: 0, B: 0 };
  try {
    if (fs.existsSync(stateFile)) {
      state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    }
  } catch {}

  const list = NICHE_KEYWORDS[store] || NICHE_KEYWORDS.B;
  const idx = (state[store] || 0) % list.length;
  const keyword = list[idx];
  state[store] = idx + 1;

  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));

  logger.info(`🎯 [AUTO-NICHE] Selected Keyword #${idx + 1}/${list.length} for Store ${store}: "${keyword}"`);
  
  // البحث في 1688 مع الترتيب حسب الأكثر مبيعاً (sortType=va_sales)
  return `https://s.1688.com/selloffer/offer_search.htm?keywords=${encodeURIComponent(keyword)}&sortType=va_sales`;
}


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
        const err = new Error(`${scriptName} failed with exit code ${code}`);
        err.exitCode = code;
        reject(err);
      }
    });
    
    currentChild.on('error', (err) => {
      currentChild = null;
      reject(err);
    });
  });
}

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
  const startTime = Date.now();
  logger.info('══════════════════════════════════════════════════');
  logger.info(`  👑 MASTER ORCHESTRATOR v4.0 — ACTIVE STORE: [${targetStore}]`);
  logger.info(`  🎯 MODE: ${targetStore === 'B' ? 'VIP EMPIRE (3.0x Pricing)' : 'RADAR (1.8x Pricing)'}`);
  logger.info(`  🤖 EXECUTION: ${isHeadless ? 'AUTONOMOUS HEADLESS' : 'COMMANDER MANUAL'}`);
  logger.info('══════════════════════════════════════════════════');

  try {
    const effectiveScoutUrl = manualScoutUrl || (isHeadless ? getNextAutoUrl(targetStore) : null);

    if (effectiveScoutUrl) {
      logger.info(`🕵️ Scout activated with URL: ${effectiveScoutUrl}`);
      const scoutScript = fs.existsSync(path.join(__dirname, '1688_scout_url.js')) ? '1688_scout_url.js' : '1688_scout.js';
      const scoutArgs = isHeadless ? [effectiveScoutUrl, '--headless'] : [effectiveScoutUrl];
      await runScript(scoutScript, scoutArgs); 
      await sleep(2000);
    }

    logger.info('🎯 Running 1688 Sniper V2 (Data Extraction & AI Copywriting)');
    await runScript('bulk_1688_sniper_v2.js', [`--store=${targetStore}`]);
    await sleep(2000);

    logger.info('🔄 Syncing AI-ready products to Database');
    await runScript('masterSync.js', [`--store=${targetStore}`]);
    await sleep(2000);

    const storeToken = targetStore === 'A' ? process.env.TEMU_ACCESS_TOKEN_A : process.env.TEMU_ACCESS_TOKEN_B;
    const storeMallId = targetStore === 'A' ? process.env.TEMU_MALL_ID_A : process.env.TEMU_MALL_ID_B;
    const hasApiCreds = process.env.TEMU_APP_KEY && process.env.TEMU_APP_SECRET && storeToken && storeMallId;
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

    logger.info(`📦 Generating ERP catalog CSV for Store ${targetStore}`);
    await runScript('export_v2.js', [targetStore]);
    await sleep(2000);

    logger.info('🛡️ Customs Inspector: Filtering defective items & empty descriptions');
    await runScript('clean_empty_descriptions.js', [targetStore]);
    await sleep(2000);

    const sellerJitEnabled =
      process.env.TEMU_FULFILLMENT_MODEL === 'FULLY_MANAGED' &&
      process.env[`TEMU_JIT_LISTING_ENABLED_${targetStore}`] === 'true';
    if (hasApiCreds && sellerJitEnabled) {
      logger.info(`🚀 Publishing reviewed products to Temu Store ${targetStore}`);
      await runScript('temuApiPublisher.js', ['publish', targetStore]);
    } else {
      logger.warn(`⚠️ Direct publishing is disabled or store API credentials are incomplete. Review the generated CSV and map it to Temu's current seller upload template.`);
    }

    if (isGuillotine) {
      logger.info(`⚔️ Executing Guillotine Protocol for Store ${targetStore}`);
      await runScript('GUILLOTINE_FRIDAY_v2.js', [targetStore, '--execute']);
    }

    const durationSec = Math.round((Date.now() - startTime) / 1000);
    logger.info('══════════════════════════════════════════════════');
    logger.info(`  ✅ PIPELINE SUCCESSFUL FOR STORE [${targetStore}] (${durationSec}s) — ZERO DEFECTS`);
    logger.info('══════════════════════════════════════════════════');

    if (isHeadless) {
      await sendTelegramAlert(
        `✅ *اكتملت الوردية الآلية بنجاح*\n• *المتجر:* Store ${targetStore} (${targetStore === 'B' ? 'VIP 3.0x' : 'Radar 1.8x'})\n• *المدة:* ${durationSec} ثانية\n• *الحالة:* Zero-Defect Verified`
      );
    }

  } catch (error) {
    logger.error('❌ Pipeline stopped unexpectedly', { error: error.message });
    if (isHeadless && error.exitCode !== 2) {
      await sendTelegramAlert(
        `🛑 *توقف خط الإنتاج الآلي (Store ${targetStore})*\n• *السبب:* \`${error.message}\``
      );
    }
    process.exit(1);
  }
}

masterRun();
