/**
 * Run migrations via direct Postgres connection.
 * Requires: DATABASE_URL in .env (from Supabase Dashboard > Settings > Database > Connection string > URI)
 * Run: node scripts/run-migrations-pg.js
 */
import pg from 'pg'
import { readFileSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

function loadEnv() {
  const envPath = resolve(__dirname, '..', '.env')
  if (!existsSync(envPath)) {
    console.error('No .env found')
    process.exit(1)
  }
  const env = {}
  for (const line of readFileSync(envPath, 'utf-8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const eq = t.indexOf('=')
    if (eq > 0) env[t.slice(0, eq).trim()] = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '')
  }
  return env
}

const env = loadEnv()
const databaseUrl = env.DATABASE_URL || env.SUPABASE_DB_URL

if (!databaseUrl) {
  console.error('Add DATABASE_URL to .env')
  console.error('Get it from: Supabase Dashboard > Project Settings > Database > Connection string > URI')
  console.error('Format: postgresql://postgres.[ref]:[PASSWORD]@aws-0-[region].pooler.supabase.com:6543/postgres')
  process.exit(1)
}

const sqlPath = resolve(__dirname, '..', 'supabase', 'full-migration.sql')
const sql = readFileSync(sqlPath, 'utf-8')

async function run() {
  const client = new pg.Client({ connectionString: databaseUrl })
  try {
    await client.connect()
    console.log('Connected. Running migration...')
    await client.query(sql)
    console.log('✓ Migration complete.')
  } catch (err) {
    console.error('Migration failed:', err.message)
    process.exit(1)
  } finally {
    await client.end()
  }
}

run()
