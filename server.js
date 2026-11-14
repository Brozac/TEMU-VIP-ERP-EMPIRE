require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
const port = 3000;

// تفعيل CORS للسماح للوحة التحكم بالاتصال
app.use(cors());
app.use(express.json());

// 🔌 توحيد الاتصال بقاعدة البيانات باستخدام DATABASE_URL
if (!process.env.DATABASE_URL) {
    console.error("❌ [FATAL] DATABASE_URL is missing in .env file!");
    process.exit(1);
}

const pool = new Pool({
    connectionString: process.env.DATABASE_URL
});

// 1. مسار إجمالي المبيعات والأرباح (مع فلترة المتجر)
app.get('/api/dashboard/summary', async (req, res) => {
    try {
        const storeType = req.query.store ? req.query.store.toUpperCase() : 'B';

        const result = await pool.query(`
            SELECT 
                COUNT(*) as total_orders,
                COALESCE(SUM(gross_revenue), 0) as total_revenue,
                COALESCE(SUM(net_profit), 0) as total_profit
            FROM temu_sales
            WHERE order_date >= date_trunc('month', current_date)
            AND store_type = $1;
        `, [storeType]);
        
        res.json(result.rows[0]);
    } catch (err) {
        console.error('❌ Error fetching summary:', err.message);
        res.status(500).json({ error: 'Database error' });
    }
});

// 2. مسار أكثر المنتجات مبيعاً (مع حماية COALESCE)
app.get('/api/dashboard/top-products', async (req, res) => {
    try {
        const storeType = req.query.store ? req.query.store.toUpperCase() : 'B';

        const result = await pool.query(`
            SELECT 
                s.sku, 
                p.title,
                p.image_url,
                COALESCE(SUM(s.quantity), 0) as items_sold, 
                COALESCE(SUM(s.net_profit), 0) as total_profit
            FROM temu_sales s
            JOIN products p ON s.sku = p.sku
            WHERE s.store_type = $1
            GROUP BY s.sku, p.title, p.image_url
            ORDER BY items_sold DESC
            LIMIT 5;
        `, [storeType]);
        
        res.json(result.rows);
    } catch (err) {
        console.error('❌ Error fetching top products:', err.message);
        res.status(500).json({ error: 'Database error' });
    }
});

const server = app.listen(port, () => {
    console.log(`🚀 ERP API Server running at http://localhost:${port}`);
    console.log(`📊 Test Summary : http://localhost:${port}/api/dashboard/summary?store=B`);
    console.log(`🏆 Test Top 5  : http://localhost:${port}/api/dashboard/top-products?store=B`);
});

// 🛡️ الإغلاق النظيف (Graceful Shutdown) لمنع تسرب الذاكرة وتعليق السيرفر
process.on('SIGINT', async () => {
    console.log('\n🛑 Shutting down ERP API Server gracefully...');
    await pool.end(); // غلق اتصال قاعدة البيانات
    server.close(() => {
        console.log('✅ HTTP server closed. All Database connections released.');
        process.exit(0);
    });
});