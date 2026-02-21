/**
 * Test OpenAI API key. Run: node scripts/test-openai.js
 */
import OpenAI from 'openai'
import { readFileSync, existsSync } from 'fs'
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

const env = loadEnv()
const key = env.OPENAI_API_KEY || env.VITE_OPENAI_API_KEY

if (!key) {
  console.error('No OPENAI_API_KEY in .env')
  process.exit(1)
}

async function test() {
  const openai = new OpenAI({ apiKey: key })
  try {
    const resp = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: 'Reply with just: OK' }],
      max_tokens: 10,
    })
    const msg = resp.choices[0]?.message?.content?.trim()
    console.log('✓ OpenAI API works. Response:', msg || '(empty)')
    process.exit(0)
  } catch (err) {
    console.error('✗ OpenAI API failed:', err.message)
    if (err.status === 401) console.error('  Check that your API key is valid and not revoked.')
    process.exit(1)
  }
}

test()
