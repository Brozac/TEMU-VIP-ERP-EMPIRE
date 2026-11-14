import { NextRequest, NextResponse } from 'next/server';
import { Pool } from 'pg';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const pool = new Pool({ 
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 10000 
});

export async function GET(req: NextRequest) {
  const store = (req.nextUrl.searchParams.get('store') || 'B').toUpperCase();
  const rawSearch = req.nextUrl.searchParams.get('search') || '';
  const search = rawSearch.trim();

  try {
    let query = `
      SELECT 
        s.order_id, 
        s.sku, 
        s.quantity, 
        s.gross_revenue, 
        s.net_profit, 
        s.order_status, 
        s.order_date,
        COALESCE(p.title, 'Unlinked Product') as title, 
        p.image_url
      FROM temu_sales s
      LEFT JOIN products p ON s.sku = p.sku
      WHERE s.store_type = $1
    `;
    const params: any[] = [store];

    // إضافة الفلترة بالبحث إذا تم إدخال نص صالح
    if (search) {
      query += ` AND (s.order_id ILIKE $2 OR s.sku ILIKE $2 OR p.title ILIKE $2)`;
      params.push(`%${search}%`);
    }

    query += ` ORDER BY s.order_date DESC LIMIT 100;`;

    // 🛡️ استخدام pool.query مباشرة يمنع تسريب الاتصالات نهائياً (Auto Release Guaranteed)
    const { rows } = await pool.query(query, params);

    // تنسيق الأرقام لتفادي مشاكل NaN أو النصوص في الواجهة
    const formattedOrders = rows.map(order => ({
      ...order,
      gross_revenue: parseFloat(order.gross_revenue || '0').toFixed(2),
      net_profit: parseFloat(order.net_profit || '0').toFixed(2),
      quantity: parseInt(order.quantity || '1', 10),
      order_date: order.order_date ? new Date(order.order_date).toISOString() : null
    }));

    return NextResponse.json(formattedOrders);
  } catch (error) {
    console.error("❌ API Error [orders]:", (error as Error).message);
    return NextResponse.json({ error: "Failed to fetch orders from database" }, { status: 500 });
  }
}