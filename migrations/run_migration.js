/**
 * 👑 TEMU VIP EMPIRE — AUTOMATED MIGRATION RUNNER
 * 
 * Scans migrations/ folder and executes all .sql files in sequential order.
 * Works flawlessly on Windows workstation without requiring psql in PATH.
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const fs = require('fs');
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
    console.error("❌ [FATAL] DATABASE_URL is missing in your .env file!");
    process.exit(1);
}

const pool = new Pool({ 
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000
});

async function runAllMigrations() {
    console.log("══════════════════════════════════════════════════");
    console.log("  🚀 RUNNING DATABASE MIGRATIONS (V2.0 Core)");
    console.log("══════════════════════════════════════════════════\n");

    const migrationsDir = __dirname;
    const client = await pool.connect();

    try {
        // قراءة وترتيب كل ملفات الـ SQL في المجلد
        const sqlFiles = fs.readdirSync(migrationsDir)
            .filter(file => file.endsWith('.sql'))
            .sort();

        if (sqlFiles.length === 0) {
            console.log("ℹ️ No .sql migration files found.");
            return;
        }

        for (const file of sqlFiles) {
            console.log(`▶️ Executing: [${file}]...`);
            const filePath = path.join(migrationsDir, file);
            const sqlContent = fs.readFileSync(filePath, 'utf8');

            await client.query('BEGIN');
            await client.query(sqlContent);
            await client.query('COMMIT');

            console.log(`   ✅ Successfully applied: ${file}\n`);
        }

        console.log("══════════════════════════════════════════════════");
        console.log("  🎉 ALL DATABASE MIGRATIONS COMPLETED SUCCESSFULLY!");
        console.log("══════════════════════════════════════════════════\n");

    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error("\n❌ [MIGRATION HALTED]:", error.message);
        process.exitCode = 1;
    } finally {
        client.release();
        await pool.end();
    }
}

runAllMigrations();