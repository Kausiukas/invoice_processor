/**
 * Test Google Gemini API key. Run: node scripts/test-google-ai.js
 */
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
const key = env.GOOGLE_API_KEY || env.GEMINI_API_KEY || env.GOOGLE_CLOUD_API_KEY

if (!key) {
  console.error('No GOOGLE_API_KEY in .env')
  process.exit(1)
}

async function test() {
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${key}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Reply with just: OK' }] }],
          generationConfig: { maxOutputTokens: 10 },
        }),
      }
    )
    if (!resp.ok) {
      const err = await resp.text()
      throw new Error(`${resp.status} ${err}`)
    }
    const json = await resp.json()
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim()
    console.log('✓ Google Gemini API works. Response:', text || '(empty)')
    process.exit(0)
  } catch (err) {
    console.error('✗ Google Gemini API failed:', err.message)
    if (err.message?.includes('403') || err.message?.includes('API key')) {
      console.error('  Enable Generative Language API: https://console.cloud.google.com/apis/library/generativelanguage.googleapis.com')
    }
    process.exit(1)
  }
}

test()
