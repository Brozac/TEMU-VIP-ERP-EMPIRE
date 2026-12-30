ALTER TABLE products ADD COLUMN IF NOT EXISTS source_sku VARCHAR(100);
ALTER TABLE products ADD COLUMN IF NOT EXISTS product_details JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE products ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS stock_received BOOLEAN NOT NULL DEFAULT false;

UPDATE purchase_orders
SET stock_received = true
WHERE UPPER(status) IN ('RECEIVED', 'AVAILABLE')
  AND stock_received = false;

ALTER TABLE temu_sales ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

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
