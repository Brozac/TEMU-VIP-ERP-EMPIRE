import { NextResponse } from 'next/server';
import pool from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const statuses = new Set(['JIT_DRAFT', 'JIT - BUY NOW (1688)', 'ORDERED', 'INSPECTION', 'SHIPPED', 'RECEIVED', 'CANCELLED']);

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const result = await pool.query(
      `SELECT po.po_number AS id, po.sku, COALESCE(p.title, 'Supplier Item') AS name,
              po.quantity, po.unit_cost, po.total_cost, po.status, po.order_date AS date,
              po.supplier_name, po.stock_received
       FROM purchase_orders po
       LEFT JOIN products p ON p.sku = po.sku
       WHERE po.po_number = $1`,
      [id]
    );
    if (result.rowCount === 0) {
      return NextResponse.json({ error: `Purchase Order [${id}] not found` }, { status: 404 });
    }
    return NextResponse.json(result.rows[0]);
  } catch (error) {
    console.error('Purchase order lookup failed:', error);
    return NextResponse.json({ error: 'Failed to load purchase order.' }, { status: 500 });
  }
}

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
    if (!statuses.has(newStatus)) {
      return NextResponse.json({ error: 'Invalid purchase order status.' }, { status: 400 });
    }

    await client.query('BEGIN');

    // 1️⃣ جلب بيانات أمر الشراء الحالي للتحقق منه ومعرفة الـ SKU والكمية
    const poCheck = await client.query(
      `SELECT po_number, sku, quantity, status, stock_received
       FROM purchase_orders 
       WHERE po_number = $1 FOR UPDATE`,
      [poNumber]
    );

    if (poCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: `Purchase Order [${poNumber}] not found` }, { status: 404 });
    }

    const currentPO = poCheck.rows[0];
    if (currentPO.stock_received && newStatus !== 'RECEIVED') {
      await client.query('ROLLBACK');
      return NextResponse.json(
        { error: 'A received purchase order cannot be cancelled or moved backward; record a stock return separately.' },
        { status: 409 }
      );
    }

    // 2️⃣ تحديث حالة أمر الشراء
    await client.query(
      `UPDATE purchase_orders 
       SET status = $1, updated_at = CURRENT_TIMESTAMP 
       WHERE po_number = $2`,
      [newStatus, poNumber]
    );

    await client.query('COMMIT');

    return NextResponse.json({ 
      success: true, 
      message: `PO [${poNumber}] updated to ${newStatus}`,
      stockUpdated: ['RECEIVED', 'AVAILABLE'].includes(newStatus) && !currentPO.stock_received
    });

  } catch (error: unknown) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('❌ Error updating PO status:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Failed to update status' }, { status: 500 });
  } finally {
    // 🛡️ تحرير الاتصال حتماً
    client.release();
  }
}