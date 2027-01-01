import { NextResponse } from 'next/server';
import pool from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const statuses = new Set(['JIT_DRAFT', 'JIT - BUY NOW (1688)', 'ORDERED', 'INSPECTION', 'SHIPPED', 'RECEIVED', 'CANCELLED']);

export async function GET() {
  try {
    const result = await pool.query(
      `SELECT po.po_number AS id, po.sku, COALESCE(p.title, 'Supplier Item') AS name,
              po.quantity, po.unit_cost, po.total_cost, po.status, po.order_date AS date,
              po.supplier_name, po.updated_at
       FROM purchase_orders po
       LEFT JOIN products p ON p.sku = po.sku
       ORDER BY po.order_date DESC`
    );
    return NextResponse.json(result.rows);
  } catch (error) {
    console.error('Purchase orders list failed:', error);
    return NextResponse.json({ error: 'Failed to load purchase orders.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const poNumber = typeof body.po_number === 'string' ? body.po_number.trim().toUpperCase() : '';
  const sku = typeof body.sku === 'string' ? body.sku.trim().toUpperCase() : '';
  const quantity = Number(body.quantity);
  const unitCost = Number(body.unit_cost);
  const status = typeof body.status === 'string' ? body.status.trim().toUpperCase() : 'ORDERED';
  const supplierName = typeof body.supplier_name === 'string' ? body.supplier_name.trim() : '';

  if (!poNumber || poNumber.length > 50 || !sku || sku.length > 50) {
    return NextResponse.json({ error: 'PO number and product SKU are required.' }, { status: 400 });
  }
  if (!Number.isInteger(quantity) || quantity <= 0 || !Number.isFinite(unitCost) || unitCost < 0) {
    return NextResponse.json({ error: 'Quantity must be positive; costs must be valid non-negative amounts.' }, { status: 400 });
  }
  if (!statuses.has(status)) {
    return NextResponse.json({ error: 'Invalid purchase order status.' }, { status: 400 });
  }
  const totalCost = Number((quantity * unitCost).toFixed(2));

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const product = await client.query('SELECT 1 FROM products WHERE sku = $1 FOR KEY SHARE', [sku]);
    if (product.rowCount === 0) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: `Product ${sku} was not found.` }, { status: 404 });
    }

    const result = await client.query(
      `INSERT INTO purchase_orders
         (po_number, sku, supplier_name, quantity, unit_cost, total_cost, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING po_number AS id, sku, quantity, unit_cost, total_cost, status, order_date AS date`,
      [poNumber, sku, supplierName || '1688 Supplier', quantity, unitCost, totalCost, status]
    );
    await client.query('COMMIT');
    return NextResponse.json({ success: true, purchaseOrder: result.rows[0] }, { status: 201 });
  } catch (error: unknown) {
    await client.query('ROLLBACK').catch(() => undefined);
    const code = (error as { code?: string })?.code;
    if (code === '23505') {
      return NextResponse.json({ error: `Purchase order ${poNumber} already exists.` }, { status: 409 });
    }
    console.error('Purchase order creation failed:', error);
    return NextResponse.json({ error: 'Failed to create purchase order.' }, { status: 500 });
  } finally {
    client.release();
  }
}
