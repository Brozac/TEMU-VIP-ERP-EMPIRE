-- ============================================================================
-- 👑 TEMU VIP EMPIRE — DATABASE MIGRATION v3.5 (Zero-Defect & JIT Ready)
-- Safe to run multiple times without losing any existing data.
-- ============================================================================

-- 1. استكمال جميع الأعمدة المتقدمة في جدول المنتجات (products)
ALTER TABLE products ADD COLUMN IF NOT EXISTS store_type VARCHAR(10) DEFAULT 'B';
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
ALTER TABLE products ADD COLUMN IF NOT EXISTS product_details JSONB DEFAULT '{}'::jsonb;
ALTER TABLE products ADD COLUMN IF NOT EXISTS category_id VARCHAR(100);
ALTER TABLE products ADD COLUMN IF NOT EXISTS spu_id VARCHAR(100);
ALTER TABLE products ADD COLUMN IF NOT EXISTS temu_goods_id VARCHAR(100);
ALTER TABLE products ADD COLUMN IF NOT EXISTS temu_published_at TIMESTAMP;
ALTER TABLE products ADD COLUMN IF NOT EXISTS temu_sync_required BOOLEAN DEFAULT true;
ALTER TABLE products ADD COLUMN IF NOT EXISTS temu_last_error TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS source_sku VARCHAR(100);

-- إنشاء فهارس لتسريع عمليات النشر والبحث حسب المتجر
CREATE INDEX IF NOT EXISTS idx_products_store_active ON products(store_type, is_active);
CREATE INDEX IF NOT EXISTS idx_products_temu_sync ON products(store_type, temu_sync_required) WHERE is_active = true;

-- 2. التأكد من وجود جدول المبيعات والأرباح الصافية (temu_sales)
CREATE TABLE IF NOT EXISTS temu_sales (
    id SERIAL PRIMARY KEY,
    order_id VARCHAR(100) NOT NULL,
    sku VARCHAR(50) NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    gross_revenue DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    platform_fee DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    cogs DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    net_profit DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    order_status VARCHAR(50) DEFAULT 'Completed',
    order_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    store_type VARCHAR(10) DEFAULT 'B',
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(order_id, sku)
);

CREATE INDEX IF NOT EXISTS idx_temu_sales_sku_date ON temu_sales(sku, order_date);
CREATE INDEX IF NOT EXISTS idx_temu_sales_store ON temu_sales(store_type);

-- 3. استقبال المخزون مرة واحدة حتى لو تغيّرت حالة أمر الشراء لاحقاً
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS stock_received BOOLEAN NOT NULL DEFAULT false;

UPDATE purchase_orders
SET stock_received = true
WHERE UPPER(status) IN ('RECEIVED', 'AVAILABLE')
  AND stock_received = false;

CREATE OR REPLACE FUNCTION receive_po_stock_once()
RETURNS TRIGGER AS $$
BEGIN
    IF UPPER(NEW.status) IN ('RECEIVED', 'AVAILABLE') AND NEW.stock_received = false THEN
        UPDATE products
        SET stock_quantity = COALESCE(stock_quantity, 0) + NEW.quantity,
            temu_sync_required = true,
            updated_at = CURRENT_TIMESTAMP
        WHERE sku = NEW.sku;

        UPDATE purchase_orders
        SET stock_received = true
        WHERE po_number = NEW.po_number AND stock_received = false;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS po_status_update_trigger ON purchase_orders;
DROP TRIGGER IF EXISTS po_stock_receive_once ON purchase_orders;

CREATE TRIGGER po_stock_receive_once
AFTER INSERT OR UPDATE OF status ON purchase_orders
FOR EACH ROW
EXECUTE FUNCTION receive_po_stock_once();
