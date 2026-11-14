import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const { confirmCode, store = 'ALL' } = body;

  // 🛡️ صمام الأمان: مستحيل يمسح بدون كلمة السر الصريحة
  if (confirmCode !== 'NUKE_TEMU_EMPIRE') {
    return NextResponse.json({ 
      error: 'Access Denied: Invalid nuclear confirmation code.' 
    }, { status: 403 });
  }

  const client = await pool.connect();
  const targetStore = store.toUpperCase();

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
      await client.query('DELETE FROM products WHERE store_type = $1', [targetStore]);
      // أوامر الشراء خاصة بـ B عادة، نحذف التابع للمتجر فقط
      await client.query(`
        DELETE FROM purchase_orders 
        WHERE sku IN (SELECT sku FROM products WHERE store_type = $1)
      `, [targetStore]);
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

  } catch (error: any) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('❌ Purge transaction failed:', error.message);
    return NextResponse.json({ error: 'Failed to reset database', details: error.message }, { status: 500 });
  } finally {
    client.release();
  }
}