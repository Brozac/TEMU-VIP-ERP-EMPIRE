import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const store = request.nextUrl.searchParams.get('store');
  if (store && !['A', 'B'].includes(store.toUpperCase())) {
    return NextResponse.json({ error: 'Store must be A or B.' }, { status: 400 });
  }

  try {
    const result = await pool.query(
      `SELECT sku, title, category, selling_price, stock_quantity, image_url, variants,
              store_type, source_sku, product_details, is_active, temu_goods_id,
              temu_sync_required, created_at, updated_at
       FROM products
       WHERE ($1::text IS NULL OR store_type = $1)
       ORDER BY created_at DESC
       LIMIT 500`,
      [store ? store.toUpperCase() : null]
    );
    return NextResponse.json(result.rows);
  } catch (error) {
    console.error('Products list failed:', error);
    return NextResponse.json({ error: 'Failed to load products.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const sku = typeof body.sku === 'string' ? body.sku.trim().toUpperCase() : '';
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const storeType = typeof body.store_type === 'string' ? body.store_type.toUpperCase() : 'B';
  const price = Number(body.selling_price);
  const stock = Number(body.stock_quantity ?? 0);
  const details = body.product_details && typeof body.product_details === 'object' && !Array.isArray(body.product_details)
    ? body.product_details as Record<string, unknown>
    : {};
  const description = typeof details.description === 'string' ? details.description.trim() : '';

  if (!sku || sku.length > 50 || !title || title.length > 78) {
    return NextResponse.json({ error: 'SKU is required (max 50 characters) and title must be 1–78 characters.' }, { status: 400 });
  }
  if (!Number.isFinite(price) || price <= 0 || !Number.isInteger(stock) || stock < 0) {
    return NextResponse.json({ error: 'Price must be positive and stock must be a non-negative integer.' }, { status: 400 });
  }
  if (!['A', 'B'].includes(storeType)) {
    return NextResponse.json({ error: 'Store must be A or B.' }, { status: 400 });
  }
  if (description.length < 25) {
    return NextResponse.json({ error: 'Product description must contain at least 25 characters.' }, { status: 400 });
  }

  const variants = Array.isArray(body.variants) ? body.variants : [];
  const sourceSku = typeof body.source_sku === 'string' && body.source_sku.trim() ? body.source_sku.trim() : null;

  try {
    const result = await pool.query(
      `INSERT INTO products
         (sku, title, category, selling_price, stock_quantity, image_url, variants,
          store_type, source_sku, product_details, is_active, temu_sync_required)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10::jsonb, true, true)
       RETURNING sku, title, selling_price, stock_quantity, store_type`,
      [
        sku,
        title,
        typeof body.category === 'string' ? body.category.trim() : null,
        price,
        stock,
        typeof body.image_url === 'string' ? body.image_url.trim() : null,
        JSON.stringify(variants),
        storeType,
        sourceSku,
        JSON.stringify(details),
      ]
    );
    return NextResponse.json({ success: true, product: result.rows[0] }, { status: 201 });
  } catch (error: unknown) {
    const code = (error as { code?: string })?.code;
    if (code === '23505') {
      return NextResponse.json({ error: `SKU ${sku} already exists.` }, { status: 409 });
    }
    console.error('Product creation failed:', error);
    return NextResponse.json({ error: 'Failed to create product.' }, { status: 500 });
  }
}
