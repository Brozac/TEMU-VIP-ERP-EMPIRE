import { NextResponse } from 'next/server';
import pool from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PUT(
  request: Request, 
  { params }: { params: Promise<{ id: string }> }
) {
  const client = await pool.connect();

  try {
    const resolvedParams = await params;
    const poNumber = resolvedParams.id;
    
    const body = await request.json();
    const rawStatus = body.status;

    if (!rawStatus) {
      return NextResponse.json({ error: 'Status is required' }, { status: 400 });
    }

    const newStatus = String(rawStatus).trim().toUpperCase();

    await client.query('BEGIN');

    // 1️⃣ جلب بيانات أمر الشراء الحالي للتحقق منه ومعرفة الـ SKU والكمية
    const poCheck = await client.query(
      `SELECT po_number, sku, quantity, status 
       FROM purchase_orders 
       WHERE po_number = $1 FOR UPDATE`,
      [poNumber]
    );

    if (poCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: `Purchase Order [${poNumber}] not found` }, { status: 404 });
    }

    const currentPO = poCheck.rows[0];
    const previousStatus = (currentPO.status || '').toUpperCase();

    // 2️⃣ تحديث حالة أمر الشراء
    await client.query(
      `UPDATE purchase_orders 
       SET status = $1, updated_at = CURRENT_TIMESTAMP 
       WHERE po_number = $2`,
      [newStatus, poNumber]
    );

    // 3️⃣ 🌟 الأتمتة الذكية لسلسلة التوريد (Supply Chain Hook):
    // إذا تغيرت الحالة إلى RECEIVED ولم تكن مستلمة من قبل، نزيد الستوك تلقائياً
    if (newStatus === 'RECEIVED' && previousStatus !== 'RECEIVED') {
      const addedQty = parseInt(currentPO.quantity || '0', 10);
      
      if (addedQty > 0 && currentPO.sku) {
        await client.query(
          `UPDATE products 
           SET 
             stock_quantity = COALESCE(stock_quantity, 0) + $1,
             temu_sync_required = true,
             updated_at = CURRENT_TIMESTAMP 
           WHERE sku = $2`,
          [addedQty, currentPO.sku]
        );
        console.log(`📦 [STOCK INGESTED] +${addedQty} units added to SKU: ${currentPO.sku} and queued for Temu sync.`);
      }
    }

    await client.query('COMMIT');

    return NextResponse.json({ 
      success: true, 
      message: `PO [${poNumber}] updated to ${newStatus}`,
      stockUpdated: newStatus === 'RECEIVED' && previousStatus !== 'RECEIVED'
    });

  } catch (error: any) {
    await client.query('ROLLBACK');
    console.error('❌ Error updating PO status:', error.message);
    return NextResponse.json({ error: 'Failed to update status' }, { status: 500 });
  } finally {
    // 🛡️ تحرير الاتصال حتماً
    client.release();
  }
}