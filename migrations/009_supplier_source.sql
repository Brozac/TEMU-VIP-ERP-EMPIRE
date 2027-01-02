-- هوية البائع في 1688 حتى لا يتكرر نفس المورّد
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS source_key VARCHAR(200);
CREATE UNIQUE INDEX IF NOT EXISTS idx_suppliers_source_key ON suppliers(source_key);
