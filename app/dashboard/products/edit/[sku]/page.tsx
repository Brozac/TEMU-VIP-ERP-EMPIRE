import EditProductForm from '@/components/EditProductForm';
import pool from '@/lib/db';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ sku: string }>;
}

export default async function EditProductPage({ params }: PageProps) {
  const resolvedParams = await params;
  
  // 🛡️ فك تشفير الـ SKU لضمان مطابقته مع الداتابيز حتى لو احتوى على رموز خاصة
  const rawSku = resolvedParams.sku;
  const sku = decodeURIComponent(rawSku);

  let product = null;

  try {
    // 🛡️ استخدام pool.query مباشرة لضمان Auto-release للاتصال
    const result = await pool.query('SELECT * FROM products WHERE sku = $1', [sku]);
    product = result.rows[0] || null;
  } catch (error: any) {
    console.error(`❌ [DB Error] Failed to fetch product [${sku}]:`, error.message);
  }

  // 🛑 حالة عدم العثور على المنتج (محمية ومنسقة مع الـ Sidebar)
  if (!product) {
    return (
      <div className="p-8 bg-gray-50 min-h-screen ml-64 flex flex-col items-center justify-center text-center" dir="ltr">
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-200 max-w-md w-full">
          <span className="text-5xl mb-4 block">🔍</span>
          <h2 className="text-xl font-bold text-gray-800 mb-2">Product Not Found</h2>
          <p className="text-gray-500 text-sm mb-6">
            No product exists with SKU: <code className="bg-gray-100 px-2 py-1 rounded text-red-500 font-mono">{sku}</code>
          </p>
          <Link 
            href="/dashboard/products"
            className="inline-flex items-center justify-center px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-sm transition-all"
          >
            ← Back to Products Catalog
          </Link>
        </div>
      </div>
    );
  }

  // 🛡️ تطبيع البيانات قبل إرسالها إلى الـ Client Component لتفادي مشاكل الـ Parsing
  const sanitizedProduct = {
    ...product,
    selling_price: parseFloat(product.selling_price || '0').toFixed(2),
    stock_quantity: parseInt(product.stock_quantity || '0', 10),
    variants: typeof product.variants === 'string' 
      ? JSON.parse(product.variants) 
      : (product.variants || []),
    product_details: typeof product.product_details === 'string' 
      ? JSON.parse(product.product_details) 
      : (product.product_details || {}),
    created_at: product.created_at ? new Date(product.created_at).toISOString() : null,
    updated_at: product.updated_at ? new Date(product.updated_at).toISOString() : null,
  };

  return (
    <div className="p-8 bg-gray-50 min-h-screen ml-64" dir="ltr">
      <div className="max-w-5xl mx-auto">
        {/* شريط رجوع سريع */}
        <div className="mb-6 flex items-center justify-between">
          <Link 
            href="/dashboard/products"
            className="text-sm font-semibold text-gray-500 hover:text-indigo-600 transition-colors flex items-center gap-1.5"
          >
            <span>←</span> Back to Inventory
          </Link>
          <span className="text-xs font-mono bg-gray-200 text-gray-700 px-2.5 py-1 rounded-md">
            SKU: {product.sku}
          </span>
        </div>

        {/* الكومبوننت التفاعلي للتعديل */}
        <EditProductForm initialProduct={sanitizedProduct} />
      </div>
    </div>
  );
}