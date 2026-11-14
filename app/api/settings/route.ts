import { promises as fs } from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';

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
  currency: 'USD'
};

// 📥 دالة القراءة (GET) — محمية ضد الكاش والملفات التالفة
export async function GET() {
  try {
    let settings = { ...DEFAULT_SETTINGS };

    try {
      const data = await fs.readFile(settingsPath, 'utf8');
      const parsed = JSON.parse(data);
      if (parsed && typeof parsed === 'object') {
        settings = { ...DEFAULT_SETTINGS, ...parsed };
      }
    } catch (readErr: any) {
      // إذا كان الملف غير موجود (ENOENT) أو تالفاً، ننشئ الملف بالإعدادات الافتراضية
      if (readErr.code === 'ENOENT' || readErr instanceof SyntaxError) {
        await fs.mkdir(dataDir, { recursive: true });
        await fs.writeFile(settingsPath, JSON.stringify(DEFAULT_SETTINGS, null, 2), 'utf8');
      } else {
        throw readErr;
      }
    }

    return NextResponse.json(settings, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate'
      }
    });

  } catch (error: any) {
    console.error('❌ Error reading settings:', error.message);
    return NextResponse.json({ error: 'Failed to read system settings' }, { status: 500 });
  }
}

// 📤 دالة الحفظ والتعديل (POST) — محمية ومدمجة بالكامل
export async function POST(request: NextRequest) {
  try {
    const newSettings = await request.json();

    if (!newSettings || typeof newSettings !== 'object') {
      return NextResponse.json({ error: 'Invalid settings payload' }, { status: 400 });
    }

    // التأكد من وجود مجلد data بشكل غير متزامن
    await fs.mkdir(dataDir, { recursive: true });

    // قراءة الإعدادات الحالية لدمجها بدقة
    let currentSettings = { ...DEFAULT_SETTINGS };
    try {
      const data = await fs.readFile(settingsPath, 'utf8');
      const parsed = JSON.parse(data);
      if (parsed && typeof parsed === 'object') {
        currentSettings = { ...currentSettings, ...parsed };
      }
    } catch (e) {
      // استخدام الإعدادات الافتراضية في حال عدم وجود ملف سابق
    }

    // الدمج النظيف مع الحفاظ على القيم السابقة
    const updatedSettings = { 
      ...currentSettings, 
      ...newSettings,
      updatedAt: new Date().toISOString()
    };

    // كتابة الملف بشكل نظيف وآمن في الويندوز
    await fs.writeFile(settingsPath, JSON.stringify(updatedSettings, null, 2), 'utf8');

    console.log('⚙️ System settings updated successfully.');
    return NextResponse.json({ success: true, settings: updatedSettings });

  } catch (error: any) {
    console.error('❌ Error saving settings:', error.message);
    return NextResponse.json({ error: 'Failed to persist settings' }, { status: 500 });
  }
}