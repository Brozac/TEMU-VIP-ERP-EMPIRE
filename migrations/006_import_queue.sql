-- طابور استيراد روابط 1688 من لوحة التحكم
CREATE TABLE IF NOT EXISTS import_queue (
    product_id VARCHAR(30) PRIMARY KEY,
    url TEXT NOT NULL,
    store_type VARCHAR(10) NOT NULL CHECK (store_type IN ('A', 'B')),
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    sku VARCHAR(50),
    error TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_import_queue_status ON import_queue(status, updated_at);
