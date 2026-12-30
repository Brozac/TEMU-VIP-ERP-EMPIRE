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
  isPaused: false,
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
  timeoutMs: number = 15 * 60 * 1000
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (state.isPaused) {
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

async function syncOrdersEndpoint() {
  if (state.isPaused || state.isBusy) return;
  if (process.env.AUTO_SYNC_SALES === 'false') {
    appendLog('⏸️ [SKIPPED] Scheduled sales synchronization is disabled in System Settings.');
    return;
  }
  state.isBusy = true;
  state.currentTask = 'ORDERS_SYNC';
  try {
    appendLog('🔄 [START] Syncing Temu Orders...');
    const res = await fetch('http://localhost:3000/api/orders/sync', {
      method: 'POST',
      headers: { Cookie: `${SESSION_COOKIE}=${createSessionToken()}` },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    appendLog(`✅ [DONE] Orders Sync status: ${res.status}`);
    state.lastRun['ORDERS_SYNC'] = new Date().toISOString();
  } catch (error: unknown) {
    appendLog(`❌ [ERR] Orders Sync failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    state.isBusy = false;
    state.currentTask = null;
  }
}

export function startAutonomousEngine() {
  if (state.isInitialized) return;
  state.isInitialized = true;
  appendLog('👑 TEMU VIP ERP AUTONOMOUS ENGINE INITIALIZED (ZERO-TOUCH)');

  // 1. كل 30 دقيقة: الحصاد للمتجرين B و A ومزامنة الطلبيات
  cron.schedule('*/30 * * * *', async () => {
    try {
      if (process.env.AUTO_SYNC_SALES !== 'false') {
        const harvestHours = process.env.AUTO_HARVEST_HOURS || '24';
        await runScriptAutonomous('NIGHT_HARVEST_B', 'scripts/night_harvest_v2.js', [`--hours=${harvestHours}`, '--store=B'], 10 * 60 * 1000);
        await runScriptAutonomous('NIGHT_HARVEST_A', 'scripts/night_harvest_v2.js', [`--hours=${harvestHours}`, '--store=A'], 10 * 60 * 1000);
        await syncOrdersEndpoint();
      } else {
        appendLog('⏸️ [SKIPPED] Automated sales and order sync is disabled in System Settings.');
      }
    } catch (error) {
      appendLog(`❌ [SCHEDULE FAILED] Sales harvest: ${(error as Error).message}`);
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
    }
  });

  // 4. كل 15 دقيقة: رفع المنتجات المعدلة إلى Temu
  cron.schedule('*/15 * * * *', async () => {
    try {
      await runScriptAutonomous(
        'TEMU_API_PUBLISHER_B',
        'scripts/temuApiPublisher.js',
        ['publish', 'B'],
        10 * 60 * 1000
      );
      await runScriptAutonomous(
        'TEMU_API_PUBLISHER_A',
        'scripts/temuApiPublisher.js',
        ['publish', 'A'],
        10 * 60 * 1000
      );
    } catch (error) {
      appendLog(`❌ [SCHEDULE FAILED] Temu publisher: ${(error as Error).message}`);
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
          ['B', '--execute'],
          10 * 60 * 1000
        );
        await runScriptAutonomous(
          'GUILLOTINE_FRIDAY_A',
          'scripts/GUILLOTINE_FRIDAY_v2.js',
          ['A', '--execute'],
          10 * 60 * 1000
        );
      } catch (error) {
        appendLog(`❌ [SCHEDULE FAILED] Weekly cleanup: ${(error as Error).message}`);
      }
    },
    { timezone: 'Africa/Algiers' }
  );
}

export function toggleEnginePause(pause: boolean) {
  state.isPaused = pause;
  appendLog(pause ? '⏸️ [CEO OVERRIDE] Autonomous Engine PAUSED.' : '▶️ [CEO OVERRIDE] Autonomous Engine RESUMED.');
  return getEngineStatus();
}

export function getEngineStatus() {
  return {
    isInitialized: state.isInitialized,
    isPaused: state.isPaused,
    isBusy: state.isBusy,
    currentTask: state.currentTask,
    lastRun: state.lastRun,
    recentLogs: state.logs.slice(0, 50),
  };
}
