import cron from 'node-cron';
import { spawn, exec } from 'child_process';
import path from 'path';
import fs from 'fs';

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

function killProcessTreeWindows(pid?: number) {
  if (!pid) return;
  exec(`taskkill /pid ${pid} /T /F`, (err) => {
    if (!err) appendLog(`🧹 [RAM GUARD] Cleaned process tree PID: ${pid}`);
  });
}

function runScriptAutonomous(
  taskName: string,
  scriptRelativePath: string,
  args: string[] = [],
  timeoutMs: number = 15 * 60 * 1000
): Promise<void> {
  return new Promise((resolve) => {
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

    const scriptPath = path.join(process.cwd(), scriptRelativePath);
    const child = spawn('node', [scriptPath, ...args], {
      cwd: process.cwd(),
      env: { ...process.env, AUTONOMOUS_MODE: 'true' },
      windowsHide: true,
    });

    const timer = setTimeout(() => {
      appendLog(`⚠️ [TIMEOUT] ${taskName} exceeded ${timeoutMs / 60000}m. Killing...`);
      killProcessTreeWindows(child.pid);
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
      killProcessTreeWindows(child.pid);
      state.isBusy = false;
      state.currentTask = null;
      state.lastRun[taskName] = new Date().toISOString();
      appendLog(`✅ [DONE] ${taskName} finished (Exit Code: ${code})`);
      resolve();
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      killProcessTreeWindows(child.pid);
      state.isBusy = false;
      state.currentTask = null;
      appendLog(`💥 [CRASH] ${taskName} failed: ${err.message}`);
      resolve();
    });
  });
}

async function syncOrdersEndpoint() {
  if (state.isPaused || state.isBusy) return;
  state.isBusy = true;
  state.currentTask = 'ORDERS_SYNC';
  try {
    appendLog('🔄 [START] Syncing Temu Orders...');
    const res = await fetch('http://localhost:3000/api/orders/sync', { method: 'POST' });
    appendLog(`✅ [DONE] Orders Sync status: ${res.status}`);
    state.lastRun['ORDERS_SYNC'] = new Date().toISOString();
  } catch (error: any) {
    appendLog(`❌ [ERR] Orders Sync failed: ${error.message}`);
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
    await runScriptAutonomous('NIGHT_HARVEST_B', 'scripts/night_harvest_v2.js', ['--hours=24', '--store=B'], 10 * 60 * 1000);
    await runScriptAutonomous('NIGHT_HARVEST_A', 'scripts/night_harvest_v2.js', ['--hours=24', '--store=A'], 10 * 60 * 1000);
    await syncOrdersEndpoint();
  });


  // 2. كل 6 ساعات (الدقيقة 05): خط الإنتاج الكامل لمتجر B VIP (3.0x)
  cron.schedule('5 */6 * * *', async () => {
    await runScriptAutonomous(
      'MASTER_PIPELINE_STORE_B',
      'scripts/masterRun_v2.js',
      ['--store=B', '--headless'],
      25 * 60 * 1000
    );
  });

  // 3. كل 6 ساعات (إزاحة 3 ساعات): خط الإنتاج الكامل لمتجر A Radar (1.8x)
  cron.schedule('5 3,9,15,21 * * *', async () => {
    await runScriptAutonomous(
      'MASTER_PIPELINE_STORE_A',
      'scripts/masterRun_v2.js',
      ['--store=A', '--headless'],
      25 * 60 * 1000
    );
  });

  // 4. كل 15 دقيقة: رفع المنتجات المعدلة إلى Temu
  cron.schedule('*/15 * * * *', async () => {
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
  });

  // 5. كل جمعة 03:00 صباحاً بتوقيت الجزائر: المقصلة الأسبوعية
  cron.schedule(
    '0 3 * * 5',
    async () => {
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
