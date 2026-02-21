/**
 * Link local project to Supabase using project ref from .env.
 * Run: npm run supabase:link
 * Optional: set SUPABASE_PROJECT_REF in .env (defaults to fwizkeifatvfuhbgjtmm).
 */
import { execSync } from 'child_process'
import { existsSync, readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')

function loadEnv() {
  const envPath = resolve(root, '.env')
  if (!existsSync(envPath)) return {}
  const env = {}
  for (const line of readFileSync(envPath, 'utf-8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const eq = t.indexOf('=')
    if (eq > 0) env[t.slice(0, eq).trim()] = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '')
  }
  return env
}

const projectRef = loadEnv().SUPABASE_PROJECT_REF || 'fwizkeifatvfuhbgjtmm'
execSync(`npx supabase link --project-ref ${projectRef}`, { cwd: root, stdio: 'inherit', shell: true })
