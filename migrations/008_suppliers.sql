-- الموردون: كل منتج مربوط بمورّده، والطلبية تُرسل له تلقائياً
CREATE TABLE IF NOT EXISTS suppliers (
    id SERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE,
    telegram_chat_id VARCHAR(40),
    auto_send BOOLEAN NOT NULL DEFAULT true,
    -- التلقائي يرسل فقط الطلبيات الأحدث من هذا الوقت، حتى لا تنطلق القديمة دفعة واحدة
    auto_since TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    last_error TEXT,
    failed_at TIMESTAMP WITH TIME ZONE
);
ALTER TABLE products ADD COLUMN IF NOT EXISTS supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL;
ALTER TABLE import_queue ADD COLUMN IF NOT EXISTS supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_products_supplier ON products(supplier_id);
