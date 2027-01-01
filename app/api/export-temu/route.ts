import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import type { PoolClient } from 'pg';

interface ProductVariant {
  name?: unknown;
  priceUSD?: number | string;
  stock?: number | string;
}

interface ExportProduct {
  sku: string;
  title: string;
  image_url: string | null;
  variants: ProductVariant[] | null;
  selling_price: number | string;
  stock_quantity: number;
}

function csvCell(value: unknown) {
  const text = String(value ?? '');
  const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  let client: PoolClient | undefined;
  try {
    // 🚀 التعديل هنا: إضافة شرط (store_type = 'B') لضمان تصدير منتجات النخبة فقط
    // واستعمال URL لاحتمالية السماح بتمرير نوع متجر مستقبلاً، مع جعل B هو الأساسي
    const { searchParams } = new URL(request.url);
    const storeType = (searchParams.get('store') || 'B').toUpperCase();
    if (storeType !== 'A' && storeType !== 'B') {
      return NextResponse.json({ error: 'Store must be A or B.' }, { status: 400 });
    }

    const jitListingEnabled =
      process.env.TEMU_FULFILLMENT_MODEL === 'FULLY_MANAGED' &&
      process.env[`TEMU_JIT_LISTING_ENABLED_${storeType}`] === 'true';
    const jitListingStock = Number.parseInt(process.env[`TEMU_JIT_LISTING_STOCK_${storeType}`] || '99', 10);
    if (jitListingEnabled && (!Number.isInteger(jitListingStock) || jitListingStock <= 0)) {
      return NextResponse.json({ error: `TEMU_JIT_LISTING_STOCK_${storeType} must be a positive whole number.` }, { status: 500 });
    }

    client = await pool.connect();
    const result = await client.query(`
      SELECT * FROM products 
      WHERE store_type = $1 AND is_active = true
      ORDER BY created_at DESC
    `, [storeType]);
    
    const products: ExportProduct[] = result.rows;

    // ERP review-export columns; map them to the current Temu seller template before upload.
    let csvContent = "Parent SKU,Variant SKU,Product Title,Variant Name,Price (USD),Stock,Image URL\n";

    products.forEach(p => {
      // تنظيف العناوين من الفواصل لتجنب تكسر ملف الـ CSV
      const title = csvCell(p.title);
      const image = csvCell(p.image_url);

      // إذا كان للمنتج متغيرات (ألوان/مقاسات)
      if (p.variants && Array.isArray(p.variants) && p.variants.length > 0) {
        p.variants.forEach((v: ProductVariant, index: number) => {
          const variantSku = csvCell(`${p.sku}-V${index + 1}`);
          const variantName = csvCell(v.name);
          const price = v.priceUSD || p.selling_price;
          const variantStock = Number(v.stock) || 0;
          const realStock = variantStock > 0 ? variantStock : Number(p.stock_quantity) || 0;
          const stock = realStock > 0 ? realStock : (jitListingEnabled ? jitListingStock : 0);
          
          csvContent += `${csvCell(p.sku)},${variantSku},${title},${variantName},${csvCell(price)},${csvCell(stock)},${image}\n`;
        });
      } else {
        const realStock = Number(p.stock_quantity) || 0;
        const stock = realStock > 0 ? realStock : (jitListingEnabled ? jitListingStock : 0);
        csvContent += `${csvCell(p.sku)},${csvCell(`${p.sku}-01`)},${title},"Default",${csvCell(p.selling_price)},${csvCell(stock)},${image}\n`;
      }
    });

    // إرسال الملف للمتصفح كملف قابل للتحميل
    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="temu_erp_catalog_${storeType}.csv"`,
      },
    });
  } catch (error) {
    console.error('Export Error:', error);
    return NextResponse.json({ error: 'Failed to generate export file' }, { status: 500 });
  } finally {
    client?.release();
  }
}