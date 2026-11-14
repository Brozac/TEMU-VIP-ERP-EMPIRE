-- 👑 TEMU VIP EMPIRE — Migration: Fix temu_sales for Multi-SKU Orders (Zero-Defect)
-- File: migrations/004_fix_temu_sales_multi_sku.sql

DO $$
BEGIN
    -- فحص وجود جدول مبيعات تيمو
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'temu_sales') THEN

        -- الخطوة 1: إضافة عمود ID التسلسلي وجعله Primary Key
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'temu_sales' AND column_name = 'id') THEN
            ALTER TABLE temu_sales DROP CONSTRAINT IF EXISTS temu_sales_pkey;
            ALTER TABLE temu_sales ADD COLUMN id SERIAL PRIMARY KEY;
            RAISE NOTICE 'Added id SERIAL PRIMARY KEY to temu_sales';
        END IF;

        -- 🛡️ تنظيف مسبق: حذف أي صفوف مكررة لنفس (order_id, sku) لتفادي فشل الـ Unique Index
        DELETE FROM temu_sales a USING temu_sales b
        WHERE a.id < b.id 
          AND a.order_id = b.order_id 
          AND a.sku = b.sku;

        -- الخطوة 2: إضافة القيد الفريد المركب (order_id, sku)
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint 
            WHERE conname = 'idx_temu_sales_order_sku_unique'
        ) THEN
            ALTER TABLE temu_sales 
            ADD CONSTRAINT idx_temu_sales_order_sku_unique 
            UNIQUE (order_id, sku);

            RAISE NOTICE 'Added UNIQUE(order_id, sku) constraint to temu_sales';
        END IF;

        -- الخطوة 3: بناء الفهارس لتسريع الداشبورد والرسوم البيانية
        CREATE INDEX IF NOT EXISTS idx_temu_sales_order_date ON temu_sales(order_date DESC);
        CREATE INDEX IF NOT EXISTS idx_temu_sales_sku ON temu_sales(sku);
        CREATE INDEX IF NOT EXISTS idx_temu_sales_store ON temu_sales(store_type);
        CREATE INDEX IF NOT EXISTS idx_temu_sales_status ON temu_sales(order_status);

        RAISE NOTICE 'temu_sales table successfully migrated to v2.0 Multi-SKU schema.';

    ELSE
        -- إنشاء الجدول من الصفر إذا لم يكن موجوداً
        CREATE TABLE temu_sales (
            id SERIAL PRIMARY KEY,
            order_id VARCHAR(100) NOT NULL,
            sku VARCHAR(100) NOT NULL,
            quantity INTEGER DEFAULT 1,
            gross_revenue NUMERIC(12,2) DEFAULT 0,
            platform_fee NUMERIC(12,2) DEFAULT 0,
            cogs NUMERIC(12,2) DEFAULT 0,
            net_profit NUMERIC(12,2) DEFAULT 0,
            order_status VARCHAR(50) DEFAULT 'PROCESSING',
            order_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            store_type VARCHAR(10) DEFAULT 'B',
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            CONSTRAINT idx_temu_sales_order_sku_unique UNIQUE (order_id, sku)
        );

        CREATE INDEX idx_temu_sales_order_date ON temu_sales(order_date DESC);
        CREATE INDEX idx_temu_sales_sku ON temu_sales(sku);
        CREATE INDEX idx_temu_sales_store ON temu_sales(store_type);
        CREATE INDEX idx_temu_sales_status ON temu_sales(order_status);

        RAISE NOTICE 'Created fresh temu_sales table with v2.0 Multi-SKU schema.';
    END IF;
END $$;