/**
 * استخراج بائع 1688 من رد الـ API وربط المنتج به.
 * شكل الرد غير موثّق بدقة، لذلك نبحث عن المفاتيح المعروفة أينما كانت.
 */
const ID_KEYS = ['sellermemberid', 'memberid', 'sellerid', 'selleruserid', 'sellerloginid', 'loginid'];
const NAME_KEYS = ['companyname', 'shopname', 'sellername', 'suppliername', 'storename', 'sellerloginid', 'loginid'];
// مفاتيح عامة لا تُقبل إلا داخل كائن يخص البائع
const SCOPED_ID_KEYS = ['id', 'userid'];
const SCOPED_NAME_KEYS = ['name', 'nick', 'title'];
const SELLER_PARENT = /seller|shop|supplier|company|store/;

function extractSeller(data) {
  const found = new Map();
  const queue = [{ node: data, scoped: false, depth: 0 }];

  while (queue.length) {
    const { node, scoped, depth } = queue.shift();
    if (!node || typeof node !== 'object' || depth > 6) continue;
    for (const [rawKey, value] of Object.entries(node)) {
      const key = rawKey.toLowerCase().replace(/_/g, '');
      if (value && typeof value === 'object') {
        queue.push({ node: value, scoped: scoped || SELLER_PARENT.test(key), depth: depth + 1 });
        continue;
      }
      const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
      if (!text || text === '0') continue;
      const slot = scoped && SCOPED_ID_KEYS.includes(key) ? `scoped:id`
        : scoped && SCOPED_NAME_KEYS.includes(key) ? `scoped:name` : key;
      if (!found.has(slot)) found.set(slot, text);
    }
  }

  const pick = (keys) => keys.map((k) => found.get(k)).find(Boolean);
  const id = pick([...ID_KEYS, 'scoped:id']);
  const name = pick([...NAME_KEYS, 'scoped:name']);
  if (!name && !id) return null;
  return {
    key: String(id || name).slice(0, 200),
    name: String(name || `1688 ${id}`).slice(0, 120),
  };
}

// يربط المنتج ببائعه إن لم يكن مربوطاً؛ الاختيار اليدوي له الأولوية دائماً
async function linkSupplier(pool, sku, seller) {
  const existing = await pool.query('SELECT id FROM suppliers WHERE source_key = $1', [seller.key]);
  let id = existing.rows[0]?.id;

  if (!id) {
    // مورّد سُجّل يدوياً بنفس الاسم: نتبنّاه بدل إنشاء نسخة ثانية
    const adopted = await pool.query(
      'UPDATE suppliers SET source_key = $1 WHERE name = $2 AND source_key IS NULL RETURNING id',
      [seller.key, seller.name]
    );
    id = adopted.rows[0]?.id;
  }
  if (!id) {
    const taken = await pool.query('SELECT 1 FROM suppliers WHERE name = $1', [seller.name]);
    const name = taken.rows.length ? `${seller.name.slice(0, 90)} (${seller.key.slice(-20)})` : seller.name;
    const created = await pool.query(
      `INSERT INTO suppliers (name, source_key) VALUES ($1, $2)
       ON CONFLICT (source_key) DO UPDATE SET source_key = EXCLUDED.source_key RETURNING id`,
      [name, seller.key]
    );
    id = created.rows[0].id;
  }

  await pool.query('UPDATE products SET supplier_id = $1 WHERE sku = $2 AND supplier_id IS NULL', [id, sku]);
}

module.exports = { extractSeller, linkSupplier };
