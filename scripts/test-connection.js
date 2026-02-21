/**
 * Test Supabase connection. Loads .env from project root.
 * Run: node scripts/test-connection.js
 */
import { createClient } from '@supabase/supabase-js'
import { readFileSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

function loadEnv() {
  const envPath = resolve(__dirname, '..', '.env')
  if (!existsSync(envPath)) {
    console.error('No .env file found. Create .env with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY')
    process.exit(1)
  }
  const content = readFileSync(envPath, 'utf-8')
  const env = {}
  for (const line of content.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    // Handle KEY=value and "key: value" (Hostinger) formats
    if (trimmed.includes('=')) {
      const eq = trimmed.indexOf('=')
      env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '')
    } else if (trimmed.includes(':')) {
      const colon = trimmed.indexOf(':')
      const key = trimmed.slice(0, colon).trim().replace(/\s+/g, '_').toUpperCase()
      env[key] = trimmed.slice(colon + 1).trim().replace(/^["']|["']$/g, '')
    }
  }
  return env
}

const env = loadEnv()

const url = env.VITE_SUPABASE_URL || env.SUPABASE_URL
const anonKey = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || env.SUPABASE_PROJECT_PUBLISHABLE_KEY

if (!url || !anonKey) {
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env')
  console.error('Get them from: Supabase Dashboard > Project Settings > API')
  process.exit(1)
}

console.log('Testing Supabase connection...')
console.log('URL:', url.replace(/\/$/, ''))

const supabase = createClient(url, anonKey)

async function test() {
  try {
    // Test 1: Auth - get session (works without being logged in)
    const { data: session, error: sessionErr } = await supabase.auth.getSession()
    if (sessionErr) throw sessionErr
    console.log('✓ Auth connection OK')

    // Test 2: Database - simple query (will fail if tables don't exist yet)
    const { error } = await supabase.from('invoices').select('id').limit(1)
    if (error) {
      if (error.code === '42P01' || error.message?.includes('schema cache') || error.message?.includes('does not exist')) {
        console.log('⚠ Tables not yet created. Run: npm run db:run-sql')
      } else {
        throw error
      }
    } else {
      console.log('✓ Database connection OK (invoices table exists)')
    }

    console.log('\n✓ Connection test passed.')
  } catch (err) {
    console.error('\n✗ Connection failed:', err.message)
    if (err.message?.includes('Invalid API key') || err.message?.includes('JWT')) {
      console.error('\nTip: Get the anon key from Supabase Dashboard > Project Settings > API')
      console.error('The anon key is a long JWT (starts with eyJ...), not sb_publishable_')
    }
    process.exit(1)
  }
  process.exit(0)
}

test()
