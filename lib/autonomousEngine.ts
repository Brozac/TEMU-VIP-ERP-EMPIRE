import cron from 'node-cron';
import { execFile, spawn, type ChildProcess } from 'child_process';
import path from 'path';
import fs from 'fs';
import { createSessionToken, SESSION_COOKIE } from './auth';

interface EngineState {
  isInitialized: boolean;
  isPaused: boolean;
  isBusy: boolean;
  currentTask: string | null;
  lastRun: Record<string, string>;
  logs: string[];
}

declare global {
  var __autonomousEngineState: EngineState | undefined;
}

const state: EngineState = global.__autonomousEngineState || {
  isInitialized: false,
  isPaused: process.env.AUTO_PILOT_ENABLED !== 'true',
  isBusy: false,
  currentTask: null,
  lastRun: {},
  logs: [],
};

if (!global.__autonomousEngineState) {
  global.__autonomousEngineState = state;
}

function appendLog(message: string) {
  const timestamp = new Date().toLocaleString('en-GB', { timeZone: 'Africa/Algiers' });
  const formatted = `[${timestamp}] ${message}`;
  console.log(formatted);
  state.logs.unshift(formatted);
  if (state.logs.length > 200) state.logs.pop();

  const logDir = path.join(process.cwd(), 'logs');
  if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
  fs.appendFileSync(path.join(logDir, 'autonomous.log'), formatted + '\n');
}

function hasTemuCredentials(store: 'A' | 'B') {
  return Boolean(
    process.env.TEMU_APP_KEY &&
    process.env.TEMU_APP_SECRET &&
    (process.env[`TEMU_ACCESS_TOKEN_${store}`] || process.env.TEMU_ACCESS_TOKEN) &&
    process.env[`TEMU_MALL_ID_${store}`]
  );
}

async function sendAutomationAlert(message: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: `TEMU ERP automation alert:\n${message}` }),
    });
    if (!response.ok) appendLog(`⚠️ [ALERT FAILED] Telegram returned HTTP ${response.status}.`);
  } catch (error) {
    appendLog(`⚠️ [ALERT FAILED] ${error instanceof Error ? error.message : String(error)}`);
  }
}

function killProcessTree(child?: ChildProcess, signal: NodeJS.Signals = 'SIGTERM') {
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], (err) => {
      if (err) appendLog(`⚠️ [PROCESS CLEANUP] Could not stop PID ${child.pid}: ${err.message}`);
    });
    return;
  }

  try {
    process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
}

function runScriptAutonomous(
  taskName: string,
  scriptRelativePath: string,
  args: string[] = [],
  timeoutMs: number = 15 * 60 * 1000,
  allowWhenPaused = false
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (state.isPaused && !allowWhenPaused) {
      appendLog(`⏸️ [PAUSED] ${taskName} skipped (Engine paused by CEO).`);
      return resolve();
    }
    if (state.isBusy) {
      appendLog(`⏳ [SKIPPED] ${taskName} skipped because [${state.currentTask}] is active.`);
      return resolve();
    }

    state.isBusy = true;
    state.currentTask = taskName;
    appendLog(`🚀 [START] Executing: ${taskName}`);

    const scriptsDir = path.join(process.cwd(), 'scripts');
    const scriptPath = path.join(scriptsDir, path.basename(scriptRelativePath));
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: scriptsDir,
      env: { ...process.env, AUTONOMOUS_MODE: 'true' },
      windowsHide: true,
      detached: process.platform !== 'win32',
    });

    let forceTimer: NodeJS.Timeout | undefined;
    const timer = setTimeout(() => {
      appendLog(`⚠️ [TIMEOUT] ${taskName} exceeded ${timeoutMs / 60000}m. Killing...`);
      killProcessTree(child);
      forceTimer = setTimeout(() => {
        if (child.exitCode === null) killProcessTree(child, 'SIGKILL');
      }, 5000);
    }, timeoutMs);

    child.stdout?.on('data', (data) => {
      const line = data.toString().trim();
      if (line) appendLog(`   [${taskName}] ${line}`);
    });

    child.stderr?.on('data', (data) => {
      const errLine = data.toString().trim();
      if (errLine) appendLog(`   ❌ [${taskName} ERR] ${errLine}`);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (forceTimer) clearTimeout(forceTimer);
      state.isBusy = false;
      state.currentTask = null;
      state.lastRun[taskName] = new Date().toISOString();
      appendLog(code === 0
        ? `✅ [DONE] ${taskName} finished.`
        : `❌ [FAILED] ${taskName} exited with code ${code}.`);
      if (code === 0) resolve();
      else reject(new Error(`${taskName} exited with code ${code}`));
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      if (forceTimer) clearTimeout(forceTimer);
      state.isBusy = false;
      state.currentTask = null;
      appendLog(`💥 [CRASH] ${taskName} failed: ${err.message}`);
      reject(err);
    });
  });
}

async function syncOrdersEndpoint(store: 'A' | 'B') {
  if (state.isPaused || state.isBusy) return;
  if (process.env.AUTO_SYNC_SALES === 'false') {
    appendLog('⏸️ [SKIPPED] Scheduled sales synchronization is disabled in System Settings.');
    return;
  }
  state.isBusy = true;
  state.currentTask = 'ORDERS_SYNC';
  try {
    appendLog(`🔄 [START] Syncing Temu Orders for Store ${store}...`);
    const internalUrl = process.env.ERP_INTERNAL_URL || `http://127.0.0.1:${process.env.PORT || '3000'}`;
    const res = await fetch(`${internalUrl}/api/orders/sync`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE}=${createSessionToken()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ store }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    appendLog(`✅ [DONE] Orders Sync for Store ${store}: ${res.status}`);
    state.lastRun[`ORDERS_SYNC_${store}`] = new Date().toISOString();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    appendLog(`❌ [ERR] Orders Sync failed: ${message}`);
    await sendAutomationAlert(`Order synchronization failed for Store ${store}. Check autonomous.log.`);
  } finally {
    state.isBusy = false;
    state.currentTask = null;
  }
}

export function startAutonomousEngine() {
  if (state.isInitialized) return;
  state.isPaused = process.env.AUTO_PILOT_ENABLED !== 'true';
  state.isInitialized = true;
  appendLog(state.isPaused
    ? '👑 AUTONOMOUS ENGINE INITIALIZED — SCHEDULED AUTOPILOT IS PAUSED UNTIL ENABLED IN SETTINGS.'
    : '👑 TEMU VIP ERP AUTONOMOUS ENGINE INITIALIZED.');

  // 1. كل 30 دقيقة: الحصاد للمتجرين B و A ومزامنة الطلبيات
  cron.schedule('*/30 * * * *', async () => {
    try {
      const autoJitEnabled = process.env.AUTO_JIT_ENABLED !== 'false';
      const autoSyncSalesEnabled = process.env.AUTO_SYNC_SALES !== 'false';
      if (!autoJitEnabled && (!autoSyncSalesEnabled || state.isPaused)) {
        appendLog('⏸️ [SKIPPED] Scheduled sales harvest is disabled.');
        return;
      }

      const harvestHours = process.env.AUTO_HARVEST_HOURS || '24';
      for (const store of ['B', 'A'] as const) {
        if (!hasTemuCredentials(store)) {
          appendLog(`⏭️ [SKIPPED] Store ${store} sales harvest: Temu app key, secret, store token, and mall ID must be configured.`);
          continue;
        }
        const runJitWhilePaused = autoJitEnabled;
        await runScriptAutonomous(
          `${autoJitEnabled ? 'JIT_HARVEST' : 'NIGHT_HARVEST'}_${store}`,
          'scripts/night_harvest_v2.js',
          [`--hours=${harvestHours}`, `--store=${store}`],
          10 * 60 * 1000,
          runJitWhilePaused
        );
        if (autoSyncSalesEnabled && !state.isPaused) await syncOrdersEndpoint(store);
      }
    } catch (error) {
      appendLog(`❌ [SCHEDULE FAILED] Sales harvest: ${(error as Error).message}`);
      await sendAutomationAlert('Scheduled sales harvest failed. Check autonomous.log.');
    }
  });


  // 2. كل 6 ساعات (الدقيقة 05): خط الإنتاج الكامل لمتجر B VIP (3.0x)
  cron.schedule('5 */6 * * *', async () => {
    try {
      await runScriptAutonomous(
        'MASTER_PIPELINE_STORE_B',
        'scripts/masterRun_v2.js',
        ['--store=B', '--headless'],
        25 * 60 * 1000
      );
    } catch (error) {
      appendLog(`❌ [SCHEDULE FAILED] Store B pipeline: ${(error as Error).message}`);
      await sendAutomationAlert('Scheduled Store B pipeline failed. Check autonomous.log.');
    }
  });

  // 3. كل 6 ساعات (إزاحة 3 ساعات): خط الإنتاج الكامل لمتجر A Radar (1.8x)
  cron.schedule('5 3,9,15,21 * * *', async () => {
    try {
      await runScriptAutonomous(
        'MASTER_PIPELINE_STORE_A',
        'scripts/masterRun_v2.js',
        ['--store=A', '--headless'],
        25 * 60 * 1000
      );
    } catch (error) {
      appendLog(`❌ [SCHEDULE FAILED] Store A pipeline: ${(error as Error).message}`);
      await sendAutomationAlert('Scheduled Store A pipeline failed. Check autonomous.log.');
    }
  });

  // 4. كل 15 دقيقة: رفع المنتجات المعدلة إلى Temu
  cron.schedule('*/15 * * * *', async () => {
    try {
      for (const store of ['B', 'A'] as const) {
        if (!hasTemuCredentials(store)) {
          appendLog(`⏭️ [SKIPPED] Store ${store} publisher: Temu app key, secret, store token, and mall ID must be configured.`);
          continue;
        }
        await runScriptAutonomous(
          `TEMU_API_PUBLISHER_${store}`,
          'scripts/temuApiPublisher.js',
          ['publish', store],
          10 * 60 * 1000
        );
      }
    } catch (error) {
      appendLog(`❌ [SCHEDULE FAILED] Temu publisher: ${(error as Error).message}`);
      await sendAutomationAlert('Scheduled Temu publishing failed. Check autonomous.log.');
    }
  });

  // 5. كل جمعة 03:00 صباحاً بتوقيت الجزائر: المقصلة الأسبوعية
  cron.schedule(
    '0 3 * * 5',
    async () => {
      try {
        await runScriptAutonomous(
          'GUILLOTINE_FRIDAY_B',
          'scripts/GUILLOTINE_FRIDAY_v2.js',
          process.env.AUTO_PURGE_ENABLED === 'true' ? ['B', '--execute'] : ['B'],
          10 * 60 * 1000
        );
        await runScriptAutonomous(
          'GUILLOTINE_FRIDAY_A',
          'scripts/GUILLOTINE_FRIDAY_v2.js',
          process.env.AUTO_PURGE_ENABLED === 'true' ? ['A', '--execute'] : ['A'],
          10 * 60 * 1000
        );
      } catch (error) {
        appendLog(`❌ [SCHEDULE FAILED] Weekly cleanup: ${(error as Error).message}`);
        await sendAutomationAlert('Scheduled weekly cleanup failed. Check autonomous.log.');
      }
    },
    { timezone: 'Africa/Algiers' }
  );
}

export async function toggleEnginePause(pause: boolean, persist = true) {
  if (persist) {
    const settingsPath = path.join(process.cwd(), 'data', 'settings.json');
    let settings: Record<string, unknown> = {};
    try {
      const currentSettings = JSON.parse(await fs.promises.readFile(settingsPath, 'utf8'));
      if (currentSettings && typeof currentSettings === 'object' && !Array.isArray(currentSettings)) {
        settings = currentSettings;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }

    await fs.promises.mkdir(path.dirname(settingsPath), { recursive: true });
    await fs.promises.writeFile(
      settingsPath,
      JSON.stringify({ ...settings, autoPilotEnabled: !pause, updatedAt: new Date().toISOString() }, null, 2),
      { encoding: 'utf8', mode: 0o600 }
    );
    await fs.promises.chmod(settingsPath, 0o600);
  }

  process.env.AUTO_PILOT_ENABLED = String(!pause);
  state.isPaused = pause;
  appendLog(pause ? '⏸️ [CEO OVERRIDE] Autonomous Engine PAUSED.' : '▶️ [CEO OVERRIDE] Autonomous Engine RESUMED.');
  return getEngineStatus();
}

export function getEngineStatus() {
  return {
    isInitialized: state.isInitialized,
    isPaused: state.isPaused,
    autoPilotEnabled: !state.isPaused,
    autoJitEnabled: process.env.AUTO_JIT_ENABLED !== 'false',
    autoPurgeEnabled: process.env.AUTO_PURGE_ENABLED === 'true',
    isBusy: state.isBusy,
    currentTask: state.currentTask,
    lastRun: state.lastRun,
    recentLogs: state.logs.slice(0, 50),
  };
}
