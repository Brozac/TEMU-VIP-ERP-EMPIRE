-- تنظيف الجداول القديمة إن وجدت لتجنب التعارض
DROP TABLE IF EXISTS purchase_orders CASCADE;
DROP TABLE IF EXISTS products CASCADE;

-- 1. جدول المنتجات الأساسي (Inventory & Products)
CREATE TABLE products (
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
CREATE TABLE purchase_orders (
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

-- ==========================================
-- إدخال بيانات تجريبية (Seed Data)
-- ==========================================

-- تحديث الـ Seed Data لتشمل الحقول الجديدة (تم وضع NULL للصور وقائمة فارغة [] للمتغيرات)
INSERT INTO products (sku, title, category, selling_price, stock_quantity, image_url, variants) VALUES
('BEARD-TRIM-PRO', 'Men Professional Hair & Beard Trimmer', 'Men Personal Care', 15.99, 0, NULL, '[]'::jsonb),
('SKIN-SERUM-W', 'Women Vitamin C Skin Serum Anti-Aging', 'Women Beauty', 12.50, 0, NULL, '[]'::jsonb),
('BODY-WASH-M', 'Men Charcoal Deep Cleansing Body Wash', 'Men Personal Care', 9.99, 0, NULL, '[]'::jsonb),
('HAIR-DRY-09', 'Professional Ionic Hair Dryer for Women', 'Women Beauty', 24.99, 0, NULL, '[]'::jsonb);

INSERT INTO purchase_orders (po_number, sku, supplier_name, quantity, unit_cost, total_cost, status, order_date) VALUES
('PO-1044', 'BEARD-TRIM-PRO', 'Guangzhou Electronics Ltd', 100, 4.50, 450.00, 'Ordered (1688)', '2026-08-27'),
('PO-1043', 'SKIN-SERUM-W', 'Shenzhen Beauty Co', 250, 1.28, 320.00, 'Inspection (China)', '2026-08-25'),
('PO-1041', 'BODY-WASH-M', 'Zhejiang Cosmetics Factory', 200, 1.05, 210.00, 'Available', '2026-08-15');