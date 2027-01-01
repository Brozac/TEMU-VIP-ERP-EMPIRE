/**
 * Initialize the ERP database without requiring the PostgreSQL CLI (psql).
 * Loads .env from the repository root, creates the base schema, then applies
 * the existing core migration and numbered migrations in order.
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const fs = require('fs');
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is missing. Set it in the repository-root .env file.");
    process.exit(1);
}

const pool = new Pool({ 
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000
});

async function initializeDatabase() {
    const repositoryRoot = path.resolve(__dirname, '..');
    const migrationsDir = __dirname;
    const sqlFiles = [
        { name: 'schema.sql', path: path.join(repositoryRoot, 'schema.sql') },
        { name: 'migration_v35.sql', path: path.join(repositoryRoot, 'migration_v35.sql') },
        ...fs.readdirSync(migrationsDir)
            .filter(file => /^\d+_.+\.sql$/.test(file))
            .sort()
            .map(file => ({ name: file, path: path.join(migrationsDir, file) })),
    ];

    let client;
    try {
        client = await pool.connect();

        await client.query('SELECT 1');
        console.log('Connected to PostgreSQL. Initializing ERP schema...');

        for (const file of sqlFiles) {
            console.log(`Applying ${file.name}...`);
            const sqlContent = fs.readFileSync(file.path, 'utf8');
            await client.query('BEGIN');
            try {
                await client.query(sqlContent);
                await client.query('COMMIT');
            } catch (error) {
                await client.query('ROLLBACK');
                throw new Error(`Failed while applying ${file.name}: ${error.message}`);
            }
        }

        console.log('ERP database schema and migrations are up to date.');
    } catch (error) {
        console.error(`Database initialization failed: ${error.message}`);
        process.exitCode = 1;
    } finally {
        if (client) client.release();
        await pool.end();
    }
}

initializeDatabase();