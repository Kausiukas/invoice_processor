/**
 * Debug PDF extraction. Run: node scripts/debug-extract.js "path/to/invoice.pdf"
 */
import { readFileSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { PDFParse } from 'pdf-parse'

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
const googleKey = env.GOOGLE_API_KEY || env.GEMINI_API_KEY

const pdfPath = process.argv[2]
if (!pdfPath) {
  console.error('Usage: node scripts/debug-extract.js "path/to/invoice.pdf"')
  process.exit(1)
}
if (!existsSync(pdfPath)) {
  console.error('File not found:', pdfPath)
  process.exit(1)
}

async function main() {
  const buffer = readFileSync(pdfPath)
  console.log('--- Step 1: PDF text extraction ---')
  const parser = new PDFParse({ data: buffer })
  const pdfResult = await parser.getText()
  const text = pdfResult?.text || ''
  console.log('Extracted text length:', text.length)
  console.log('First 500 chars:', text.slice(0, 500) || '(empty)')

  await parser.destroy()
  console.log('')

  if (!text.trim()) {
    console.log('No text extracted. PDF may be scanned/image-based (no text layer).')
    console.log('Solution: Use an OCR tool to add a text layer, or enter data manually.')
    process.exit(0)
  }

  if (!googleKey) {
    console.log('No GOOGLE_API_KEY - skipping AI extraction')
    process.exit(0)
  }

  console.log('--- Step 2: AI extraction (Gemini) ---')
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

  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${googleKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `You extract structured invoice data. Return only valid JSON.\n\n${EXTRACT_PROMPT}\n\n---\n${text.slice(0, 15000)}` }] }],
        generationConfig: { response_mime_type: 'application/json', temperature: 0.2 },
      }),
    }
  )
  const json = await resp.json()
  const raw = json.candidates?.[0]?.content?.parts?.[0]?.text || ''
  console.log('Raw AI response:', raw.slice(0, 800))
  console.log('')

  try {
    // Strip markdown code block if present
    let toParse = raw.trim()
    if (toParse.startsWith('```')) toParse = toParse.replace(/^```\w*\n?|\n?```$/g, '').trim()
    const data = JSON.parse(toParse)
    console.log('--- Parsed result ---')
    console.log(JSON.stringify(data, null, 2))
  } catch (e) {
    console.log('JSON parse error:', e.message)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
