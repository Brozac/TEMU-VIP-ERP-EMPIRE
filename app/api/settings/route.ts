import { promises as fs } from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { toggleEnginePause } from '@/lib/autonomousEngine';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const dataDir = path.join(process.cwd(), 'data');
const settingsPath = path.join(dataDir, 'settings.json');

// 👑 الإعدادات الافتراضية الصارمة للإمبراطورية (تظهر أول مرة)
const DEFAULT_SETTINGS = {
  exchangeRate: 7.2,
  storeBMultiplier: 3.0,
  storeAMultiplier: 1.8,
  salesThreshold: 3,
  guillotineAgeDays: 7,
  autoHarvestHours: 24,
  autoSyncSales: true,
  autoPilotEnabled: false,
  autoJitEnabled: true,
  autoPurgeEnabled: false,
  currency: 'USD'
};

function getPublicSettings(settings: Record<string, unknown>) {
  const publicSettings = { ...settings };
  delete publicSettings.alibabaApiKey;
  delete publicSettings.geminiApiKey;
  return {
    ...publicSettings,
    aiProviders: {
      alibabaConfigured: Boolean(process.env.ALIBABA_API_KEY),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    },
  };
}

// 📥 دالة القراءة (GET) — محمية ضد الكاش والملفات التالفة
export async function GET() {
  try {
    let settings = { ...DEFAULT_SETTINGS };

    try {
      const data = await fs.readFile(settingsPath, 'utf8');
      const parsed = JSON.parse(data);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const safeSettings = { ...parsed };
        const hadLegacyKeys = Boolean(safeSettings.alibabaApiKey || safeSettings.geminiApiKey);
        delete safeSettings.alibabaApiKey;
        delete safeSettings.geminiApiKey;
        settings = { ...DEFAULT_SETTINGS, ...safeSettings };
        if (hadLegacyKeys) {
          await fs.writeFile(settingsPath, JSON.stringify(settings, null, 2), { encoding: 'utf8', mode: 0o600 });
          await fs.chmod(settingsPath, 0o600);
        }
      }
    } catch (readErr: unknown) {
      // إذا كان الملف غير موجود (ENOENT) أو تالفاً، ننشئ الملف بالإعدادات الافتراضية
      const code = readErr && typeof readErr === 'object' && 'code' in readErr ? readErr.code : undefined;
      if (code === 'ENOENT' || readErr instanceof SyntaxError) {
        await fs.mkdir(dataDir, { recursive: true });
        await fs.writeFile(settingsPath, JSON.stringify(DEFAULT_SETTINGS, null, 2), { encoding: 'utf8', mode: 0o600 });
        await fs.chmod(settingsPath, 0o600);
      } else {
        throw readErr;
      }
    }

    return NextResponse.json(getPublicSettings(settings), {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate'
      }
    });

  } catch (error: unknown) {
    console.error('❌ Error reading settings:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Failed to read system settings' }, { status: 500 });
  }
}

// 📤 دالة الحفظ والتعديل (POST) — محمية ومدمجة بالكامل
export async function POST(request: NextRequest) {
  try {
    const newSettings = await request.json();

    if (!newSettings || typeof newSettings !== 'object' || Array.isArray(newSettings)) {
      return NextResponse.json({ error: 'Invalid settings payload' }, { status: 400 });
    }

    const allowedKeys = Object.keys(DEFAULT_SETTINGS);
    const unsupportedKeys = Object.keys(newSettings).filter((key) => !allowedKeys.includes(key));
    if (unsupportedKeys.length > 0) {
      return NextResponse.json({ error: `Unsupported settings: ${unsupportedKeys.join(', ')}` }, { status: 400 });
    }

    // التأكد من وجود مجلد data بشكل غير متزامن
    await fs.mkdir(dataDir, { recursive: true });

    // قراءة الإعدادات الحالية لدمجها بدقة
    let currentSettings = { ...DEFAULT_SETTINGS };
    try {
      const data = await fs.readFile(settingsPath, 'utf8');
      const parsed = JSON.parse(data);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const safeSettings = { ...parsed };
        delete safeSettings.alibabaApiKey;
        delete safeSettings.geminiApiKey;
        currentSettings = { ...currentSettings, ...safeSettings };
      }
    } catch {
      // استخدام الإعدادات الافتراضية في حال عدم وجود ملف سابق
    }

    // الدمج النظيف مع الحفاظ على القيم السابقة
    const updatedSettings = {
      ...currentSettings, 
      ...newSettings,
      updatedAt: new Date().toISOString()
    };

    const validNumbers =
      Number.isFinite(updatedSettings.exchangeRate) && updatedSettings.exchangeRate > 0 && updatedSettings.exchangeRate <= 1000 &&
      Number.isFinite(updatedSettings.storeBMultiplier) && updatedSettings.storeBMultiplier > 0 && updatedSettings.storeBMultiplier <= 100 &&
      Number.isFinite(updatedSettings.storeAMultiplier) && updatedSettings.storeAMultiplier > 0 && updatedSettings.storeAMultiplier <= 100 &&
      Number.isInteger(updatedSettings.salesThreshold) && updatedSettings.salesThreshold >= 0 && updatedSettings.salesThreshold <= 1_000_000 &&
      Number.isInteger(updatedSettings.guillotineAgeDays) && updatedSettings.guillotineAgeDays > 0 && updatedSettings.guillotineAgeDays <= 3650 &&
      Number.isInteger(updatedSettings.autoHarvestHours) && updatedSettings.autoHarvestHours > 0 && updatedSettings.autoHarvestHours <= 720;
    if (!validNumbers || typeof updatedSettings.currency !== 'string' || !/^[A-Z]{3}$/.test(updatedSettings.currency)) {
      return NextResponse.json({ error: 'One or more settings values are invalid.' }, { status: 400 });
    }
    if (typeof updatedSettings.autoSyncSales !== 'boolean' ||
        typeof updatedSettings.autoPilotEnabled !== 'boolean' ||
        typeof updatedSettings.autoJitEnabled !== 'boolean' ||
        typeof updatedSettings.autoPurgeEnabled !== 'boolean') {
      return NextResponse.json({ error: 'Automation settings must be enabled or disabled.' }, { status: 400 });
    }

    await fs.writeFile(settingsPath, JSON.stringify(updatedSettings, null, 2), { encoding: 'utf8', mode: 0o600 });
    await fs.chmod(settingsPath, 0o600);
    process.env.RMB_EXCHANGE_RATE = String(updatedSettings.exchangeRate);
    process.env.EXCHANGE_RATE = String(updatedSettings.exchangeRate);
    process.env.STORE_B_MULTIPLIER = String(updatedSettings.storeBMultiplier);
    process.env.STORE_A_MULTIPLIER = String(updatedSettings.storeAMultiplier);
    process.env.SALES_THRESHOLD = String(updatedSettings.salesThreshold);
    process.env.GUILLOTINE_AGE_DAYS = String(updatedSettings.guillotineAgeDays);
    process.env.AUTO_HARVEST_HOURS = String(updatedSettings.autoHarvestHours);
    process.env.AUTO_SYNC_SALES = String(updatedSettings.autoSyncSales);
    process.env.AUTO_PILOT_ENABLED = String(updatedSettings.autoPilotEnabled);
    process.env.AUTO_JIT_ENABLED = String(updatedSettings.autoJitEnabled);
    process.env.AUTO_PURGE_ENABLED = String(updatedSettings.autoPurgeEnabled);
    await toggleEnginePause(!updatedSettings.autoPilotEnabled, false);

    console.log('⚙️ System settings updated successfully.');
    return NextResponse.json({ success: true, settings: getPublicSettings(updatedSettings) });

  } catch (error: unknown) {
    console.error('❌ Error saving settings:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Failed to persist settings' }, { status: 500 });
  }
}