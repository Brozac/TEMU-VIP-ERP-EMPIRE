-- لا إرسال تلقائي إلا لمورّد وافق عليه صاحب المتجر
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS status VARCHAR(10) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'trusted', 'blocked'));
