import { NextResponse } from 'next/server';
import pool from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ─── 1. جلب بيانات منتج محدد عبر الـ SKU (GET) ───
export async function GET(
  request: Request, 
  { params }: { params: Promise<{ sku: string }> }
) {
  try {
    const resolvedParams = await params;
    const sku = decodeURIComponent(resolvedParams.sku);

    const result = await pool.query('SELECT * FROM products WHERE sku = $1', [sku]);
    
    if (result.rows.length === 0) {
      return NextResponse.json({ error: `Product [${sku}] not found` }, { status: 404 });
    }

    const product = result.rows[0];

    // ضمان تفكيك JSON المتغيرات والوصف بأمان لتفادي الشاشة البيضاء
    return NextResponse.json({
      ...product,
      selling_price: parseFloat(product.selling_price || '0').toFixed(2),
      stock_quantity: parseInt(product.stock_quantity || '0', 10),
      variants: typeof product.variants === 'string' 
        ? JSON.parse(product.variants) 
        : (product.variants || []),
      product_details: typeof product.product_details === 'string' 
        ? JSON.parse(product.product_details) 
        : (product.product_details || {})
    });

  } catch (error: any) {
    console.error(`❌ [API Product GET Error]:`, error.message);
    return NextResponse.json({ error: 'Failed to fetch product' }, { status: 500 });
  }
}

// ─── 2. تحديث بيانات المنتج والوصف والمزامنة (PUT) ───
export async function PUT(
  request: Request, 
  { params }: { params: Promise<{ sku: string }> }
) {
  try {
    const resolvedParams = await params;
    const sku = decodeURIComponent(resolvedParams.sku);
    const body = await request.json();

    const { 
      title, 
      selling_price, 
      stock_quantity, 
      variants, 
      store_type, 
      source_sku,
      product_details // 🛡️ الآن نستقبل تفاصيل الوصف المعدلة
    } = body;

    const variantsJSON = JSON.stringify(Array.isArray(variants) ? variants : []);
    const productDetailsJSON = JSON.stringify(product_details && typeof product_details === 'object' ? product_details : {});
    
    const cleanPrice = parseFloat(selling_price || '0');
    const cleanStock = parseInt(stock_quantity || '0', 10);
    const cleanStore = (store_type || 'B').toUpperCase();
    
    // قص العنوان تحت 78 حرفاً لضمان عدم رفضه من تيمو
    let cleanTitle = String(title || '').trim();
    if (cleanTitle.length > 78) {
      cleanTitle = cleanTitle.substring(0, 78).trim();
    }

    // 🚀 تحديث المنتج مع الوصف وعلم مزامنة تيمو (temu_sync_required = true)
    const result = await pool.query(
      `UPDATE products 
       SET 
         title = $1, 
         selling_price = $2, 
         stock_quantity = $3, 
         variants = $4, 
         store_type = $5, 
         source_sku = $6, 
         product_details = $7,
         temu_sync_required = true, 
         updated_at = CURRENT_TIMESTAMP 
       WHERE sku = $8`,
      [cleanTitle, cleanPrice, cleanStock, variantsJSON, cleanStore, source_sku || null, productDetailsJSON, sku]
    );

    if (result.rowCount === 0) {
      return NextResponse.json({ error: `Product [${sku}] not found` }, { status: 404 });
    }

    return NextResponse.json({ 
      success: true, 
      message: 'Product & description updated successfully and queued for Temu sync' 
    });

  } catch (error: any) {
    console.error('❌ [API Product PUT Error]:', error.message);
    return NextResponse.json({ error: 'Failed to update product' }, { status: 500 });
  }
}

// ─── 3. حذف المنتج من الكتالوج المحلي (DELETE) ───
export async function DELETE(
  request: Request, 
  { params }: { params: Promise<{ sku: string }> }
) {
  try {
    const resolvedParams = await params;
    const sku = decodeURIComponent(resolvedParams.sku);

    // 🛡️ نحذف المنتج من products فقط، مع ترك السجلات المالية في temu_sales لحماية الأرباح
    const result = await pool.query('DELETE FROM products WHERE sku = $1', [sku]);

    if (result.rowCount === 0) {
      return NextResponse.json({ error: `Product [${sku}] not found` }, { status: 404 });
    }

    console.log(`🗑️ Product [${sku}] deleted successfully from catalog.`);
    return NextResponse.json({ 
      success: true, 
      message: `Product [${sku}] removed from database.` 
    });

  } catch (error: any) {
    console.error(`❌ [API Product DELETE Error]:`, error.message);
    return NextResponse.json({ error: 'Failed to delete product' }, { status: 500 });
  }
}