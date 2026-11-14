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

const manualScoutUrl = rawArgs.find(arg => arg.startsWith('http'));
const isHeadless = rawArgs.includes('--headless');
const isGuillotine = rawArgs.includes('--guillotine');

const AUTO_NICHES = {
  B: [
    'https://1688.com', // Smart Home VIP
    'https://1688.com', // Car Tech Gadgets
    'https://1688.com', // Premium Kitchen Tools
    'https://1688.com', // Desk Setup & Organizers
  ],
  A: [
    'https://1688.com', // Everyday Trending Gadgets
    'https://1688.com', // Mobile Accessories
    'https://1688.com', // Pet Accessories
    'https://1688.com', // Beauty & Grooming Tools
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

  const list = AUTO_NICHES[store] || AUTO_NICHES.B;
  const idx = (state[store] || 0) % list.length;
  state[store] = idx + 1;

  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
  return list[idx];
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
    const hasApiCreds = process.env.TEMU_APP_KEY && process.env.TEMU_APP_SECRET && (storeToken || process.env.TEMU_ACCESS_TOKEN);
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

    logger.info(`📦 Generating Temu Batch CSV for Store ${targetStore}`);
    await runScript('export_v2.js', [targetStore]);
    await sleep(2000);

    logger.info('🛡️ Customs Inspector: Filtering defective items & empty descriptions');
    await runScript('clean_empty_descriptions.js', [targetStore]);
    await sleep(2000);

    if (hasApiCreds) {
      logger.info(`🚀 Publishing verified products directly to Temu Store ${targetStore}`);
      await runScript('temuApiPublisher.js', ['publish', targetStore]);
    } else {
      logger.warn(`⚠️ No API Keys found. Products prepared in: data/export_${targetStore}_CLEANED.csv for manual upload.`);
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
