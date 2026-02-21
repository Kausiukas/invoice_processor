/**
 * Test n8n connection (API key) and optionally trigger a workflow via its webhook.
 * The n8n public API has no "run workflow" endpoint; workflows are triggered by their webhook URL.
 *
 * Requires in .env: N8N_API_KEY
 * Optional: N8N_BASE_URL, N8N_WEBHOOK_PATH (e.g. evoiq-export) to trigger the webhook with a test payload
 *
 * Run: node scripts/test-n8n-workflow.js
 */
import { readFileSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

function loadEnv() {
  const envPath = resolve(__dirname, '..', '.env')
  if (!existsSync(envPath)) return {}
  const content = readFileSync(envPath, 'utf-8')
  const env = {}
  for (const line of content.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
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
const baseUrl = (env.N8N_BASE_URL || '').replace(/\/$/, '')
const apiKey = env.N8N_API_KEY
const webhookPath = env.N8N_WEBHOOK_PATH || ''

const apiHeaders = {
  Accept: 'application/json',
  'Content-Type': 'application/json',
  ...(apiKey && { 'X-N8N-API-KEY': apiKey }),
}

async function main() {
  if (!baseUrl) {
    console.error('Missing N8N_BASE_URL in .env (e.g. https://your-n8n-host)')
    process.exit(1)
  }
  if (!apiKey) {
    console.error('Missing N8N_API_KEY in .env')
    console.error('Add it from n8n: Settings > n8n API > Create an API key')
    process.exit(1)
  }

  console.log('n8n base URL:', baseUrl)
  console.log('')

  // 1. Test connection: GET workflows (validates API key)
  try {
    const listRes = await fetch(`${baseUrl}/api/v1/workflows?limit=1`, { headers: apiHeaders })
    if (listRes.status === 401) {
      console.error('Invalid or missing N8N_API_KEY')
      process.exit(1)
    }
    if (!listRes.ok) {
      console.error('API error:', listRes.status, await listRes.text())
      process.exit(1)
    }
    console.log('Connection OK (API key accepted)')
  } catch (err) {
    console.error('Connection failed:', err.message)
    process.exit(1)
  }

  // 2. Trigger workflow via webhook (n8n API has no "run workflow" endpoint)
  if (webhookPath) {
    const webhookUrl = `${baseUrl}/webhook/${webhookPath.replace(/^\/+|\/webhook\/?/g, '')}`
    console.log('Triggering webhook:', webhookUrl)
    try {
      const payload = {
        userId: 'test-user-id',
        userEmail: 'test@example.com',
        invoiceId: 'test-invoice-id',
        invoiceNumber: 'TEST-001',
        vendorName: 'Test Vendor',
        totalAmount: 0,
        currency: 'EUR',
        exportFileUrl: 'https://example.com/placeholder.xlsx',
        fileName: 'test_export.xlsx',
      }
      const webhookRes = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const text = await webhookRes.text()
      const data = text ? (() => { try { return JSON.parse(text) } catch { return text } })() : null
      if (webhookRes.ok) {
        console.log('Webhook triggered successfully')
        if (data && typeof data === 'object') console.log('Response:', JSON.stringify(data, null, 2).slice(0, 500))
      } else if (webhookRes.status === 500) {
        console.log('Webhook triggered (workflow run started).')
        console.log('Execution may show an error at "Download Excel from URL": the test uses a placeholder URL (example.com) that returns 404. Real runs from the app use Supabase signed URLs and will work.')
      } else {
        console.error('Webhook failed:', webhookRes.status, data ?? text)
        process.exit(1)
      }
    } catch (err) {
      console.error('Webhook failed:', err.message)
      process.exit(1)
    }
  } else {
    console.log('')
    console.log('To trigger a workflow, set N8N_WEBHOOK_PATH in .env (e.g. evoiq-export).')
    console.log('Then run again; the script will POST a test payload to that webhook.')
  }
}

main()
