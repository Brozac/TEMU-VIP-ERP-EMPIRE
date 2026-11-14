-- 👑 TEMU VIP EMPIRE — DB Migration: Add Temu API Tracking Columns & Smart Trigger
-- File: migrations/003_add_temu_columns.sql

-- 1. إضافة أعمدة هيكلة السلع والـ SPU
ALTER TABLE products 
    ADD COLUMN IF NOT EXISTS spu_id VARCHAR(100),
    ADD COLUMN IF NOT EXISTS category_id VARCHAR(50),
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

-- 2. إضافة أعمدة تتبع منصة Temu
ALTER TABLE products 
    ADD COLUMN IF NOT EXISTS temu_goods_id VARCHAR(100),
    ADD COLUMN IF NOT EXISTS temu_published_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS temu_sync_required BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS temu_last_error TEXT;

-- 3. بناء الفهارس (Indexes) لتسريع الاستعلامات والبحث
CREATE INDEX IF NOT EXISTS idx_products_spu_id ON products(spu_id);
CREATE INDEX IF NOT EXISTS idx_products_temu_goods_id ON products(temu_goods_id);
CREATE INDEX IF NOT EXISTS idx_products_temu_sync ON products(temu_sync_required) WHERE temu_sync_required = true;
CREATE INDEX IF NOT EXISTS idx_products_store_active ON products(store_type, is_active);

-- 4. الدالة والـ Trigger: تفعيل المزامنة آلياً عند تعديل السعر أو المخزون أو العنوان
CREATE OR REPLACE FUNCTION trigger_temu_sync_required()
RETURNS TRIGGER AS $$
BEGIN
    -- إذا كانت السلعة منشورة مسبقاً على تيمو، نضع علم المزامنة فوراً
    IF OLD.temu_goods_id IS NOT NULL THEN
        NEW.temu_sync_required = true;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_temu_sync_on_change ON products;

-- 🛡️ الآن يراقب: السعر، المخزون، والعنوان
CREATE TRIGGER trg_temu_sync_on_change
    BEFORE UPDATE OF stock_quantity, selling_price, title ON products
    FOR EACH ROW
    WHEN (OLD.stock_quantity IS DISTINCT FROM NEW.stock_quantity 
          OR OLD.selling_price IS DISTINCT FROM NEW.selling_price
          OR OLD.title IS DISTINCT FROM NEW.title)
    EXECUTE FUNCTION trigger_temu_sync_required();