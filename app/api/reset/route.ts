import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await req.json();
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const { confirmCode, store = 'ALL' } = body;
  if (typeof store !== 'string' || !['A', 'B', 'ALL'].includes(store.toUpperCase())) {
    return NextResponse.json({ error: 'Store scope must be A, B, or ALL.' }, { status: 400 });
  }

  // 🛡️ صمام الأمان: مستحيل يمسح بدون كلمة السر الصريحة
  if (confirmCode !== 'NUKE_TEMU_EMPIRE') {
    return NextResponse.json({ 
      error: 'Access Denied: Invalid nuclear confirmation code.' 
    }, { status: 403 });
  }

  const targetStore = store.toUpperCase();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    if (targetStore === 'ALL') {
      // ☢️ فرمطة شاملة وتصفير العدادات التلقائية (Fresh Start)
      console.log("☢️ [FULL NUKE] Wiping all tables and restarting identities...");
      await client.query('TRUNCATE TABLE temu_sales, products, purchase_orders RESTART IDENTITY CASCADE;');
    } else if (targetStore === 'A' || targetStore === 'B') {
      // 🎯 فرمطة مخصصة لمتجر واحد فقط (وحماية المتجر الآخر)
      console.log(`🧹 [STORE NUKE] Wiping data for Store [${targetStore}] only...`);
      await client.query('DELETE FROM temu_sales WHERE store_type = $1', [targetStore]);
      await client.query(`
        DELETE FROM purchase_orders 
        WHERE sku IN (SELECT sku FROM products WHERE store_type = $1)
      `, [targetStore]);
      await client.query('DELETE FROM products WHERE store_type = $1', [targetStore]);
    } else {
      throw new Error("Invalid store scope specified.");
    }

    await client.query('COMMIT');

    console.log(`✅ DATABASE PURGE SUCCESSFUL -> Scope: [${targetStore}]`);
    return NextResponse.json({ 
      success: true, 
      scope: targetStore,
      message: targetStore === 'ALL' ? 'Entire empire wiped clean.' : `Store ${targetStore} wiped clean.` 
    });

  } catch (error: unknown) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('❌ Purge transaction failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Failed to reset database' }, { status: 500 });
  } finally {
    client.release();
  }
}