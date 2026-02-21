/**
 * Run Supabase migrations via CLI.
 * Requires: SUPABASE_DB_PASSWORD in .env (get from Supabase Dashboard > Project Settings > Database)
 * Run: node scripts/run-migrations.js
 */
import { execSync, spawn } from 'child_process'
import { existsSync, readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')

function loadEnv() {
  const envPath = resolve(root, '.env')
  if (!existsSync(envPath)) {
    console.error('No .env found. Add SUPABASE_DB_PASSWORD (from Dashboard > Settings > Database)')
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
const password = env.SUPABASE_DB_PASSWORD
const projectRef = env.SUPABASE_PROJECT_REF || 'fwizkeifatvfuhbgjtmm'

if (!password) {
  console.error('Add SUPABASE_DB_PASSWORD to .env')
  console.error('Get it from: Supabase Dashboard > Project Settings > Database > Database password')
  process.exit(1)
}

console.log('Linking to Supabase project...')
try {
  execSync(
    `npx supabase link --project-ref ${projectRef} --password "${password}"`,
    { cwd: root, stdio: 'inherit', shell: true }
  )
} catch (e) {
  console.error('Link failed. Check project ref and password.')
  process.exit(1)
}

console.log('\nPushing migrations...')
try {
  execSync('npx supabase db push', { cwd: root, stdio: 'inherit', shell: true })
  console.log('\n✓ Migrations applied.')
} catch (e) {
  console.error('Push failed.')
  process.exit(1)
}
