import { supabase } from './supabase'
import * as XLSX from 'xlsx'

const API_URL = import.meta.env.VITE_API_URL || '/api'

export async function listInvoices(userId, filters = {}) {
  let q = supabase.from('invoices').select('id, vendor_name, invoice_number, invoice_date, total_amount, currency, status, pdf_path, created_at').eq('user_id', userId).order('created_at', { ascending: false })
  if (filters.status) q = q.eq('status', filters.status)
  if (filters.vendor) q = q.ilike('vendor_name', `%${filters.vendor}%`)
  if (filters.invoiceNumber) q = q.ilike('invoice_number', `%${filters.invoiceNumber}%`)
  if (filters.dateFrom) q = q.gte('invoice_date', filters.dateFrom)
  if (filters.dateTo) q = q.lte('invoice_date', filters.dateTo)
  const { data, error } = await q
  if (error) throw error
  return data
}

/** Last N invoices with status error (for system status / recent errors). */
export async function getRecentErrorInvoices(userId, limit = 5) {
  const { data, error } = await supabase
    .from('invoices')
    .select('id, vendor_name, invoice_number, created_at, extracted_data')
    .eq('user_id', userId)
    .eq('status', 'error')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data ?? []
}

export async function getLatestExport(invoiceId) {
  const { data } = await supabase.from('generated_files').select('file_path').eq('invoice_id', invoiceId).order('created_at', { ascending: false }).limit(1).single()
  return data?.file_path
}

export async function deleteInvoice(id) {
  const inv = await getInvoiceById(id)
  if (inv.pdf_path) await supabase.storage.from('invoices-pdf').remove([inv.pdf_path])
  const { data: files } = await supabase.from('generated_files').select('file_path').eq('invoice_id', id)
  for (const f of files || []) {
    if (f.file_path) await supabase.storage.from('invoices-exports').remove([f.file_path])
  }
  await supabase.from('invoices').delete().eq('id', id)
}

export async function uploadAndExtract(userId, file, options = {}) {
  const extractApiUrl = options.extractApiUrl ?? API_URL
  const fileName = `${crypto.randomUUID()}.pdf`
  const storagePath = `${userId}/${fileName}`

  const { error: uploadErr } = await supabase.storage
    .from('invoices-pdf')
    .upload(storagePath, file, { contentType: 'application/pdf' })

  if (uploadErr) throw new Error(`Upload failed: ${uploadErr.message}`)

  const { data: invoice, error: insertErr } = await supabase
    .from('invoices')
    .insert({
      user_id: userId,
      status: 'processing',
      pdf_path: storagePath,
    })
    .select()
    .single()

  if (insertErr) throw new Error(`Database error: ${insertErr.message}`)

  const { data: { session } } = await supabase.auth.getSession()
  const formData = new FormData()
  formData.append('file', file)

  const headers = {}
  if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`

  const base = extractApiUrl.replace(/\/$/, '')
  const res = await fetch(`${base}/extract`, {
    method: 'POST',
    headers,
    body: formData,
  })

  if (!res.ok) {
    const errText = await res.text()
    await supabase.from('invoices').update({ status: 'error' }).eq('id', invoice.id)
    throw new Error(errText || 'Extraction failed')
  }

  const extracted = await res.json()

  const lineItems = (extracted.line_items || []).map((item, i) => ({
    invoice_id: invoice.id,
    description: item.description ?? '',
    quantity: item.quantity ?? null,
    unit_price: item.unit_price ?? null,
    total: item.total ?? null,
    sort_order: i,
  }))

  if (lineItems.length > 0) {
    await supabase.from('line_items').insert(lineItems)
  }

  await supabase
    .from('invoices')
    .update({
      status: 'ready',
      vendor_name: extracted.vendor_name ?? null,
      invoice_number: extracted.invoice_number ?? null,
      invoice_date: extracted.invoice_date ?? null,
      total_amount: extracted.total_amount ?? null,
      currency: extracted.currency ?? 'EUR',
      extracted_data: extracted,
    })
    .eq('id', invoice.id)

  const { data: updated } = await supabase.from('invoices').select('*, line_items(*)').eq('id', invoice.id).single()
  return updated
}

export async function getInvoiceById(id) {
  const { data, error } = await supabase
    .from('invoices')
    .select('*, line_items(*)')
    .eq('id', id)
    .order('sort_order', { referencedTable: 'line_items' })
    .single()
  if (error) throw error
  return data
}

export async function updateInvoice(id, updates) {
  const { vendor_name, invoice_number, invoice_date, total_amount, currency, line_items } = updates

  await supabase.from('invoices').update({
    vendor_name,
    invoice_number,
    invoice_date,
    total_amount,
    currency,
  }).eq('id', id)

  if (line_items && line_items.length > 0) {
    await supabase.from('line_items').delete().eq('invoice_id', id)
    await supabase.from('line_items').insert(
      line_items.map((item, i) => ({
        invoice_id: id,
        description: item.description ?? '',
        quantity: item.quantity ?? null,
        unit_price: item.unit_price ?? null,
        total: item.total ?? null,
        sort_order: i,
      }))
    )
  }

  return getInvoiceById(id)
}

/**
 * Build Excel workbook for an invoice. Returns workbook and base filename (no timestamp).
 * @returns {{ wb: import('xlsx').WorkBook, filename: string }}
 */
function buildInvoiceExcel(invoice) {
  const header = ['Description', 'Quantity', 'Unit Price', 'Total']
  const rows = (invoice.line_items || []).map((li) => [
    li.description ?? '',
    li.quantity ?? '',
    li.unit_price ?? '',
    li.total ?? '',
  ])
  const data = [header, ...rows]
  if (rows.length === 0) data.push(['No line items'])

  const ws = XLSX.utils.aoa_to_sheet(data)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Line Items')
  const metaWs = XLSX.utils.aoa_to_sheet([
    ['Vendor', invoice.vendor_name ?? ''],
    ['Invoice #', invoice.invoice_number ?? ''],
    ['Date', invoice.invoice_date ?? ''],
    ['Total', invoice.total_amount ?? ''],
    ['Currency', invoice.currency ?? 'EUR'],
  ])
  XLSX.utils.book_append_sheet(wb, metaWs, 'Summary')
  const filename = `invoice_${invoice.invoice_number || invoice.id}.xlsx`
  return { wb, filename }
}

export function generateExcel(invoice) {
  const { wb, filename } = buildInvoiceExcel(invoice)
  XLSX.writeFile(wb, filename)
  return filename
}

export async function saveExcelToStorage(userId, invoice) {
  const { wb } = buildInvoiceExcel(invoice)
  const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
  const fileName = `invoice_${invoice.invoice_number || invoice.id}_${Date.now()}.xlsx`
  const storagePath = `${userId}/${fileName}`

  const { error } = await supabase.storage.from('invoices-exports').upload(storagePath, new Uint8Array(buffer), {
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  if (error) throw error

  await supabase.from('generated_files').insert({ invoice_id: invoice.id, file_path: storagePath })
  return storagePath
}

export async function getPdfUrl(pdfPath) {
  const { data, error } = await supabase.storage.from('invoices-pdf').createSignedUrl(pdfPath, 3600)
  if (error) throw error
  return data.signedUrl
}

export async function getExportUrl(filePath) {
  const { data, error } = await supabase.storage.from('invoices-exports').createSignedUrl(filePath, 3600)
  if (error) throw error
  return data.signedUrl
}

const N8N_WEBHOOK_URL_DEFAULT =
  import.meta.env.VITE_N8N_WEBHOOK_URL ||
  (import.meta.env.DEV ? 'http://localhost:5173/n8n-api/webhook/evoiq-export-list' : '')

/**
 * Notify n8n webhook of a new export (for Google Drive sync). No-op if no webhook URL (options or env).
 * Throws if the request fails or n8n returns non-2xx (so caller can show a message).
 */
export async function notifyN8nExport(userId, userEmail, invoice, storagePath, options = {}) {
  const url = options.n8nWebhookUrl ?? N8N_WEBHOOK_URL_DEFAULT
  if (!url || !url.trim()) return
  const exportFileUrl = await getExportUrl(storagePath)
  const fileName = storagePath.split('/').pop() || 'export.xlsx'
  const res = await fetch(url.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId,
      userEmail: userEmail || '',
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoice_number ?? null,
      vendorName: invoice.vendor_name ?? null,
      totalAmount: invoice.total_amount != null ? Number(invoice.total_amount) : null,
      currency: invoice.currency ?? 'EUR',
      exportFileUrl,
      fileName,
    }),
  })
  if (!res.ok) {
    const text = await res.text()
    let message = `n8n webhook returned ${res.status}`
    try {
      const json = JSON.parse(text)
      if (json.message) message += `: ${json.message}`
      else message += `: ${text.slice(0, 150)}`
    } catch {
      message += `: ${text.slice(0, 150)}`
    }
    const err = new Error(message)
    err.status = res.status
    err.body = text
    throw err
  }
}
