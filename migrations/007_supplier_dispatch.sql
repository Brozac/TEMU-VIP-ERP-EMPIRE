-- ربط أمر الشراء بطلبية Temu + تتبع الإرسال للمورّد
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS order_id VARCHAR(100);
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS order_sku VARCHAR(100);
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS variant_name TEXT;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS store_type VARCHAR(10);
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS ordered_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS sent_at TIMESTAMP WITH TIME ZONE;
CREATE INDEX IF NOT EXISTS idx_po_status_ordered_at ON purchase_orders(status, ordered_at);
CREATE INDEX IF NOT EXISTS idx_po_order ON purchase_orders(order_id, order_sku);
