/**
 * Invoice extraction API.
 * Run: node api/extract.js
 * Requires one of: GOOGLE_API_KEY, OPENAI_API_KEY in .env
 * Extract endpoint requires Authorization: Bearer <Supabase access token>.
 */
import './polyfill-node.js' // Must run before pdf-parse (pdfjs-dist) in Node
import express from 'express'
import cors from 'cors'
import multer from 'multer'
import { createClient } from '@supabase/supabase-js'
import { PDFParse } from 'pdf-parse'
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
const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL
const supabaseAnonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY
const googleKey = env.GOOGLE_API_KEY || env.GEMINI_API_KEY || env.GOOGLE_CLOUD_API_KEY
const openaiKey = env.OPENAI_API_KEY || env.VITE_OPENAI_API_KEY

const AI_PROVIDER = googleKey ? 'google' : openaiKey ? 'openai' : null
if (!AI_PROVIDER) {
  console.warn('Add GOOGLE_API_KEY or OPENAI_API_KEY to .env for AI extraction')
}

const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null
if (!supabase) {
  console.warn('Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env for extract endpoint auth')
}

/** Require valid Supabase JWT for /extract. */
async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization: Bearer <token>' })
  }
  if (!supabase) {
    return res.status(503).json({ error: 'Auth not configured' })
  }
  const { data: { user }, error } = await supabase.auth.getUser(token)
  if (error || !user) {
    return res.status(401).json({ error: 'Invalid or expired token' })
  }
  req.user = user
  next()
}

const app = express()
app.use(cors({ origin: true, credentials: true })) // allow request origin (same-origin or configured)
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } })

const EXTRACT_PROMPT = `Extract invoice data from the following text. Return valid JSON only, no markdown.
Schema:
{
  "vendor_name": string,
  "invoice_number": string,
  "invoice_date": "YYYY-MM-DD",
  "total_amount": number,
  "currency": string (e.g. EUR, USD),
  "line_items": [
    { "description": string, "quantity": number, "unit_price": number, "total": number }
  ]
}
If a field cannot be determined, use null. Extract all line items you find.`

app.post('/extract', requireAuth, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).send('No file uploaded')
    }
    if (req.file.mimetype !== 'application/pdf') {
      return res.status(400).send('Only PDF files are allowed')
    }

    const pdfBuffer = req.file.buffer
    const parser = new PDFParse({ data: pdfBuffer })
    const pdfResult = await parser.getText()
    await parser.destroy()
    const text = pdfResult?.text || ''

    if (!text.trim() || text.trim().length < 50) {
      return res.json({
        vendor_name: null,
        invoice_number: null,
        invoice_date: null,
        total_amount: null,
        currency: 'EUR',
        line_items: [],
        _error: 'Could not extract enough text from PDF. It may be a scanned/image-based document. Enter the data manually below.',
      })
    }

    if (!AI_PROVIDER) {
      return res.status(503).send('Add GOOGLE_API_KEY or OPENAI_API_KEY to .env')
    }

    let raw = '{}'

    if (AI_PROVIDER === 'google') {
      const model = 'gemini-2.0-flash'
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${googleKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `You extract structured invoice data. Return only valid JSON.\n\n${EXTRACT_PROMPT}\n\n---\n${text.slice(0, 15000)}` }] }],
            generationConfig: {
              response_mime_type: 'application/json',
              temperature: 0.2,
            },
          }),
        }
      )
      if (!resp.ok) {
        const errBody = await resp.text()
        throw new Error(`Gemini API: ${resp.status} ${errBody}`)
      }
      const json = await resp.json()
      raw = json.candidates?.[0]?.content?.parts?.[0]?.text || '{}'
    } else {
      const openai = new OpenAI({ apiKey: openaiKey })
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'You extract structured invoice data. Return only valid JSON.' },
          { role: 'user', content: `${EXTRACT_PROMPT}\n\n---\n${text.slice(0, 15000)}` },
        ],
        response_format: { type: 'json_object' },
      })
      raw = completion.choices[0]?.message?.content || '{}'
    }
    let data
    try {
      const parsed = JSON.parse(raw)
      data = Array.isArray(parsed) && parsed.length > 0 ? parsed[0] : parsed
    } catch {
      return res.status(500).send('Invalid JSON from AI')
    }

    const result = {
      vendor_name: data.vendor_name ?? null,
      invoice_number: data.invoice_number ?? null,
      invoice_date: data.invoice_date ?? null,
      total_amount: data.total_amount != null ? Number(data.total_amount) : null,
      currency: data.currency ?? 'EUR',
      line_items: Array.isArray(data.line_items)
        ? data.line_items.map((li) => ({
            description: li.description ?? '',
            quantity: li.quantity != null ? Number(li.quantity) : null,
            unit_price: li.unit_price != null ? Number(li.unit_price) : null,
            total: li.total != null ? Number(li.total) : null,
          }))
        : [],
    }
    res.json(result)
  } catch (err) {
    console.error('Extract error:', err)
    res.status(500).send(err.message || 'Extraction failed')
  }
})

app.get('/health', (_, res) => res.json({ ok: true }))

const PORT = process.env.PORT || 3001
app.listen(PORT, () => {
  console.log(`Extract API running on http://localhost:${PORT}`)
})
