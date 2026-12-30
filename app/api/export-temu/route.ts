import { NextResponse } from 'next/server';
import pool from '@/lib/db';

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
  const client = await pool.connect();
  try {
    // 🚀 التعديل هنا: إضافة شرط (store_type = 'B') لضمان تصدير منتجات النخبة فقط
    // واستعمال URL لاحتمالية السماح بتمرير نوع متجر مستقبلاً، مع جعل B هو الأساسي
    const { searchParams } = new URL(request.url);
    const storeType = searchParams.get('store') || 'B'; 

    const result = await client.query(`
      SELECT * FROM products 
      WHERE (stock_quantity > 0 OR variants::text != '[]') 
      AND store_type = $1 
      ORDER BY created_at DESC
    `, [storeType]);
    
    const products: ExportProduct[] = result.rows;

    // ── الأعمدة القياسية المعتمدة في منصات البيع (Temu / Shopify Standard) ──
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
          const stock = Number(v.stock) || 0;
          
          if (stock > 0) { // تصدير المتغيرات المتوفرة فقط
            csvContent += `${csvCell(p.sku)},${variantSku},${title},${variantName},${csvCell(price)},${csvCell(stock)},${image}\n`;
          }
        });
      } else {
        // إذا كان منتجاً عادياً بدون متغيرات
        if (p.stock_quantity > 0) {
          csvContent += `${csvCell(p.sku)},${csvCell(`${p.sku}-01`)},${title},"Default",${csvCell(p.selling_price)},${csvCell(p.stock_quantity)},${image}\n`;
        }
      }
    });

    // إرسال الملف للمتصفح كملف قابل للتحميل
    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="temu_VIP_catalog_${storeType}.csv"`,
      },
    });
  } catch (error) {
    console.error('Export Error:', error);
    return NextResponse.json({ error: 'Failed to generate export file' }, { status: 500 });
  } finally {
    client.release();
  }
}