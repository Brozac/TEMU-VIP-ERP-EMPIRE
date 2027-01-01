export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NEXT_PHASE !== 'phase-production-build') {
    const { readFile } = await import('node:fs/promises');
    const path = await import('node:path');
    try {
      const settingsPath = path.join(process.cwd(), 'data', 'settings.json');
      const settings = JSON.parse(await readFile(settingsPath, 'utf8'));
      const envSettings: Record<string, string> = {
        RMB_EXCHANGE_RATE: String(settings.exchangeRate),
        EXCHANGE_RATE: String(settings.exchangeRate),
        STORE_B_MULTIPLIER: String(settings.storeBMultiplier),
        STORE_A_MULTIPLIER: String(settings.storeAMultiplier),
        SALES_THRESHOLD: String(settings.salesThreshold),
        GUILLOTINE_AGE_DAYS: String(settings.guillotineAgeDays),
        AUTO_HARVEST_HOURS: String(settings.autoHarvestHours),
        AUTO_SYNC_SALES: String(settings.autoSyncSales),
        AUTO_PILOT_ENABLED: String(settings.autoPilotEnabled === true),
        AUTO_JIT_ENABLED: String(settings.autoJitEnabled !== false),
        AUTO_PURGE_ENABLED: String(settings.autoPurgeEnabled === true),
      };
      for (const [key, value] of Object.entries(envSettings)) {
        if (value !== 'undefined') process.env[key] = value;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }

    if (process.env.DATABASE_URL) {
      const { startAutonomousEngine } = await import('./lib/autonomousEngine');
      startAutonomousEngine();
    } else {
      console.error('[AUTOMATION DISABLED] DATABASE_URL is required to start scheduled ERP jobs.');
    }
  }
}
