import pool from './db';

// ─── 1. إحصائيات الداشبورد العلوية (مفصولة حسب المتجر) ───
export async function getDashboardStats(storeType: string = 'B') {
  const store = storeType.toUpperCase();
  try {
    const query = `
      SELECT 
        COALESCE(SUM(gross_revenue), 0) as total_revenue,
        COALESCE(SUM(net_profit), 0) as total_profit,
        COUNT(*) FILTER (WHERE LOWER(order_status) IN ('refunded', 'cancelled')) as refunds
      FROM temu_sales
      WHERE store_type = $1;
    `;
    const res = await pool.query(query, [store]);
    const row = res.rows[0] || {};
    
    return {
      grossRevenue: parseFloat(row.total_revenue || 0).toFixed(2),
      netProfit: parseFloat(row.total_profit || 0).toFixed(2),
      refundCount: parseInt(row.refunds, 10) || 0
    };
  } catch (error) {
    console.error(`❌ [DB Error - getDashboardStats(${store})]:`, error);
    return { grossRevenue: "0.00", netProfit: "0.00", refundCount: 0 };
  }
}

// ─── 2. بيانات المنحنى البياني (استثناء حاسم للمرتجعات والملغاة) ───
export async function getChartData(storeType: string = 'B') {
  const store = storeType.toUpperCase();
  try {
    const query = `
      SELECT 
        order_date::date as raw_date,
        TO_CHAR(order_date, 'MM-DD') as date,
        COALESCE(SUM(net_profit), 0) as profit,
        COALESCE(SUM(gross_revenue), 0) as revenue
      FROM temu_sales
      WHERE order_date >= current_date - interval '7 days'
        AND store_type = $1
        AND LOWER(order_status) NOT IN ('refunded', 'cancelled')
      GROUP BY order_date::date, TO_CHAR(order_date, 'MM-DD')
      ORDER BY raw_date ASC;
    `;
    const res = await pool.query(query, [store]);
    return res.rows.map(row => ({
      date: row.date,
      profit: parseFloat(row.profit || 0),
      revenue: parseFloat(row.revenue || 0)
    }));
  } catch (error) {
    console.error(`❌ [DB Error - getChartData(${store})]:`, error);
    return [];
  }
}

// ─── 3. تنبيهات نقص المخزون (خاصة بـ Store B النشطة فقط) ───
export async function getInventoryAlerts(storeType: string = 'B') {
  const store = storeType.toUpperCase();
  if (store === 'A') return []; // 🛡️ Dropshipping Radar لا يتتبع المخزون المحلي

  try {
    const query = `
      SELECT 
        p.sku, 
        p.title as name, 
        COALESCE(SUM(s.quantity), 0)::int as total_sold,
        COALESCE(p.stock_quantity, 0) as available_stock,
        p.source_sku
      FROM products p
      LEFT JOIN temu_sales s ON p.sku = s.sku AND LOWER(s.order_status) NOT IN ('refunded', 'cancelled')
      WHERE p.store_type = $1 
        AND p.is_active = true
      GROUP BY p.sku, p.title, p.stock_quantity, p.source_sku
      HAVING COALESCE(p.stock_quantity, 0) < 10
      ORDER BY available_stock ASC
      LIMIT 5;
    `;
    const res = await pool.query(query, [store]);
    return res.rows;
  } catch (error) {
    console.error(`❌ [DB Error - getInventoryAlerts(${store})]:`, error);
    return [];
  }
}

// ─── 4. استدعاء الكتالوج الكامل مع فك المتغيرات والحد الآمن ───
export async function getProductsList(storeType?: string) {
  try {
    let query = `
      SELECT 
        p.sku, 
        p.title, 
        p.image_url, 
        p.variants, 
        p.selling_price as current_price, 
        COALESCE(p.stock_quantity, 0) as stock, 
        p.store_type, 
        p.source_sku,
        p.temu_goods_id,
        p.temu_sync_required,
        (SELECT name FROM suppliers WHERE suppliers.id = p.supplier_id) as supplier_name,
        COALESCE(SUM(s.quantity), 0)::int as total_sold,
        MAX(s.order_date) as last_sold_date
      FROM products p
      LEFT JOIN temu_sales s ON p.sku = s.sku AND LOWER(s.order_status) NOT IN ('refunded', 'cancelled')
      WHERE p.is_active = true
    `;
    
    const params: any[] = [];
    if (storeType) {
      query += ` AND p.store_type = $1 `;
      params.push(storeType.toUpperCase());
    }

    query += `
      GROUP BY p.sku, p.title, p.image_url, p.variants, p.selling_price, p.stock_quantity, p.store_type, p.source_sku, p.temu_goods_id, p.temu_sync_required, p.supplier_id
      ORDER BY total_sold DESC, p.created_at DESC
      LIMIT 500; -- رفع الحد لضمان ظهور الكتالوج كاملاً
    `;

    const res = await pool.query(query, params);
    
    return res.rows.map(row => ({
      ...row,
      current_price: parseFloat(row.current_price || 0).toFixed(2),
      total_sold: parseInt(row.total_sold || 0, 10),
      last_sold_date: row.last_sold_date ? new Date(row.last_sold_date).toLocaleDateString() : 'N/A'
    }));
  } catch (error) {
    console.error("❌ [DB Error - getProductsList]:", error);
    return [];
  }
}

// ─── 5. أوامر الشراء وسلسلة التوريد (Purchase Orders) ───
export async function getPurchaseOrders() {
  try {
    const query = `
      SELECT 
        po.po_number as id,
        po.sku,
        COALESCE(p.title, 'Supplier Item') as name,
        po.quantity,
        po.total_cost,
        po.status,
        TO_CHAR(po.order_date, 'YYYY-MM-DD') as date
      FROM purchase_orders po
      LEFT JOIN products p ON po.sku = p.sku
      ORDER BY po.order_date DESC;
    `;
    const res = await pool.query(query);
    
    return res.rows.map(row => ({
      ...row,
      total_cost: parseFloat(row.total_cost || 0).toFixed(2)
    }));
  } catch (error) {
    console.error("❌ [DB Error - getPurchaseOrders]:", error);
    return [];
  }
}

// ─── 6. المنتجات الـ 5 الأكثر ربحية ومبيعاً (VIP Profit Driven) ───
export async function getTopProducts(storeType: string = 'B', limit: number = 5) {
  const store = storeType.toUpperCase();
  try {
    const query = `
      SELECT 
        s.sku, 
        p.title,
        p.image_url,
        COALESCE(SUM(s.quantity), 0)::int as items_sold, 
        COALESCE(SUM(s.net_profit), 0)::numeric(10,2) as total_profit
      FROM temu_sales s
      JOIN products p ON s.sku = p.sku
      WHERE s.store_type = $1
        AND p.is_active = true
        AND LOWER(s.order_status) NOT IN ('refunded', 'cancelled')
      GROUP BY s.sku, p.title, p.image_url
      ORDER BY total_profit DESC
      LIMIT $2;
    `;
    const res = await pool.query(query, [store, limit]);
    return res.rows;
  } catch (error) {
    console.error(`❌ [DB Error - getTopProducts(${store})]:`, error);
    return [];
  }
}