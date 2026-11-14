import { Pool, PoolConfig } from 'pg';

// 🛡️ التحقق المبكر من وجود رابط قاعدة البيانات
if (!process.env.DATABASE_URL) {
  console.error('❌ [FATAL] DATABASE_URL is not defined in your environment variables (.env)!');
}

const poolConfig: PoolConfig = {
  connectionString: process.env.DATABASE_URL,
  max: 10,                      // الحد الأقصى للاتصالات المتزامنة
  idleTimeoutMillis: 30000,      // تحرير الاتصالات الخاملة بعد 30 ثانية لتوفير الـ RAM
  connectionTimeoutMillis: 5000, // الفشل السريع بعد 5 ثوانٍ إذا كانت الداتابيز مطفية
};

// 🛡️ نمط الـ Singleton لمنع تكرار الـ Pool أثناء الـ Hot Reload في Next.js
declare global {
  // منع إعادة تعريف النوع في بيئة التطوير
  var __postgres_pool__: Pool | undefined;
}

let pool: Pool;

if (process.env.NODE_ENV === 'production') {
  pool = new Pool(poolConfig);
} else {
  // في بيئة التطوير على الميكرو، نعيد استخدام نفس الـ Pool دائماً
  if (!global.__postgres_pool__) {
    global.__postgres_pool__ = new Pool(poolConfig);
    console.log('🔌 [PostgreSQL] Initialized global connection pool on localhost.');
  }
  pool = global.__postgres_pool__;
}

// 🛡️ حماية السيرفر من الانهيار إذا انقطع اتصال خامل في الخلفية
pool.on('error', (err) => {
  console.error('⚠️ [PostgreSQL] Unexpected error on idle database client:', err.message);
});

export default pool;