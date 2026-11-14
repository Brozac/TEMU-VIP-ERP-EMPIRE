-- ==========================================
-- أتمتة المخزون (Inventory Automation Trigger)
-- ==========================================

-- 1. إنشاء الدالة (Function) التي تقوم بتحديث المخزون
CREATE OR REPLACE FUNCTION update_stock_on_po_available()
RETURNS TRIGGER AS $$
BEGIN
    -- نتحقق إذا كانت الحالة الجديدة هي 'Available' والحالة القديمة لم تكن كذلك
    IF NEW.status = 'Available' AND OLD.status IS DISTINCT FROM 'Available' THEN
        -- نزيد كمية الشحنة في مخزون المنتج المطابق للـ SKU
        UPDATE products
        SET stock_quantity = stock_quantity + NEW.quantity,
            updated_at = CURRENT_TIMESTAMP
        WHERE sku = NEW.sku;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 2. إنشاء الزناد (Trigger) الذي يراقب التحديثات على جدول المشتريات
DROP TRIGGER IF EXISTS po_status_update_trigger ON purchase_orders;

CREATE TRIGGER po_status_update_trigger
AFTER UPDATE OF status ON purchase_orders
FOR EACH ROW
EXECUTE FUNCTION update_stock_on_po_available();