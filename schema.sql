-- 1. جدول المنتجات الأساسي (Inventory & Products)
CREATE TABLE IF NOT EXISTS products (
    sku VARCHAR(50) PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    category VARCHAR(100),
    selling_price DECIMAL(10, 2) NOT NULL,
    stock_quantity INTEGER DEFAULT 0,
    image_url TEXT,                 -- 🆕 إضافة عمود صور المنتجات
    variants JSONB,                 -- 🆕 إضافة عمود المتغيرات (المقاسات والألوان) بصيغة JSONB السريعة
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. جدول أوامر الشراء وإدارة التوريد (Purchase Orders)
CREATE TABLE IF NOT EXISTS purchase_orders (
    po_number VARCHAR(50) PRIMARY KEY,
    sku VARCHAR(50) REFERENCES products(sku) ON DELETE CASCADE,
    supplier_name VARCHAR(255) DEFAULT '1688 Supplier',
    quantity INTEGER NOT NULL,
    unit_cost DECIMAL(10, 2) NOT NULL,
    total_cost DECIMAL(10, 2) NOT NULL,
    status VARCHAR(50) DEFAULT 'Ordered (1688)', 
    order_date DATE DEFAULT CURRENT_DATE,
    expected_arrival DATE
);
