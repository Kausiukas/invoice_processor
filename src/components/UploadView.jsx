import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getSettings } from '../lib/settingsService'
import { uploadAndExtract, generateExcel, saveExcelToStorage, notifyN8nExport } from '../lib/invoiceService'
import { Upload, FileText, Loader2, Check } from 'lucide-react'

export default function UploadView() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [file, setFile] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [invoice, setInvoice] = useState(null)
  const [editing, setEditing] = useState(false)
  const [userSettings, setUserSettings] = useState({ n8nWebhookUrl: null, extractApiUrl: null })

  useEffect(() => {
    if (!user?.id) return
    getSettings(user.id).then(setUserSettings).catch(() => {})
  }, [user?.id])

  const handleFileChange = (e) => {
    const f = e.target.files?.[0]
    if (f) {
      if (f.type !== 'application/pdf') {
        setError('Please select a PDF file')
        setFile(null)
        return
      }
      setError('')
      setFile(f)
      setInvoice(null)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!file || !user?.id) return
    setLoading(true)
    setError('')
    try {
      const result = await uploadAndExtract(user.id, file, {
        extractApiUrl: userSettings.extractApiUrl ?? undefined,
      })
      setInvoice(result)
      setEditing(true)
    } catch (err) {
      setError(err.message || 'Extraction failed')
    } finally {
      setLoading(false)
    }
  }

  const handleConfirm = async () => {
    if (!invoice || !user?.id) return
    setLoading(true)
    setError('')
    try {
      const storagePath = await saveExcelToStorage(user.id, invoice)
      generateExcel(invoice)
      try {
        await notifyN8nExport(user.id, user.email, invoice, storagePath, {
          n8nWebhookUrl: userSettings.n8nWebhookUrl ?? undefined,
        })
      } catch (n8nErr) {
        console.warn('n8n notification failed:', n8nErr)
        setError(`Export saved, but notification failed: ${n8nErr.message}`)
        return
      }
      setInvoice(null)
      setFile(null)
      setEditing(false)
      navigate('/history')
    } catch (err) {
      setError(err.message || 'Failed to save')
    } finally {
      setLoading(false)
    }
  }

  const handleFieldChange = (field, value) => {
    setInvoice((prev) => (prev ? { ...prev, [field]: value } : null))
  }

  const handleLineItemChange = (index, field, value) => {
    setInvoice((prev) => {
      if (!prev?.line_items) return prev
      const items = [...prev.line_items]
      items[index] = { ...items[index], [field]: value }
      return { ...prev, line_items: items }
    })
  }

  const handleAddLine = () => {
    setInvoice((prev) => ({
      ...prev,
      line_items: [...(prev?.line_items || []), { description: '', quantity: null, unit_price: null, total: null }],
    }))
  }

  const handleRemoveLine = (index) => {
    setInvoice((prev) => {
      const items = [...(prev?.line_items || [])]
      items.splice(index, 1)
      return { ...prev, line_items: items }
    })
  }

  if (invoice && editing) {
    const extractError = invoice.extracted_data?._error
    return (
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold text-white mb-6">Review & Confirm</h1>
        <p className="text-slate-400 mb-6">Check the extracted data and edit if needed, then confirm to generate Excel.</p>
        {extractError && (
          <div className="mb-6 p-4 rounded-lg bg-amber-900/50 border border-amber-700/50 text-amber-200 text-sm">
            {extractError}
          </div>
        )}

        <div className="space-y-6">
          <div className="bg-slate-800 rounded-xl p-6 border border-slate-700">
            <h2 className="text-sm font-semibold text-teal-400 uppercase tracking-wider mb-4">Invoice details</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Vendor</label>
                <input
                  value={invoice.vendor_name ?? ''}
                  onChange={(e) => handleFieldChange('vendor_name', e.target.value)}
                  className="w-full px-3 py-2 rounded bg-slate-700 border border-slate-600 text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Invoice #</label>
                <input
                  value={invoice.invoice_number ?? ''}
                  onChange={(e) => handleFieldChange('invoice_number', e.target.value)}
                  className="w-full px-3 py-2 rounded bg-slate-700 border border-slate-600 text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Date</label>
                <input
                  type="date"
                  value={invoice.invoice_date ?? ''}
                  onChange={(e) => handleFieldChange('invoice_date', e.target.value)}
                  className="w-full px-3 py-2 rounded bg-slate-700 border border-slate-600 text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Total</label>
                <input
                  type="number"
                  step="0.01"
                  value={invoice.total_amount ?? ''}
                  onChange={(e) => handleFieldChange('total_amount', e.target.value ? parseFloat(e.target.value) : null)}
                  className="w-full px-3 py-2 rounded bg-slate-700 border border-slate-600 text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Currency</label>
                <input
                  value={invoice.currency ?? 'EUR'}
                  onChange={(e) => handleFieldChange('currency', e.target.value)}
                  className="w-full px-3 py-2 rounded bg-slate-700 border border-slate-600 text-white"
                />
              </div>
            </div>
          </div>

          <div className="bg-slate-800 rounded-xl p-6 border border-slate-700">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-teal-400 uppercase tracking-wider">Line items</h2>
              <button
                type="button"
                onClick={handleAddLine}
                className="text-sm text-teal-400 hover:text-teal-300"
              >
                + Add row
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-600">
                    <th className="pb-2 pr-4">Description</th>
                    <th className="pb-2 pr-4 w-20">Qty</th>
                    <th className="pb-2 pr-4 w-24">Unit price</th>
                    <th className="pb-2 pr-4 w-24">Total</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {(invoice.line_items || []).map((li, i) => (
                    <tr key={i} className="border-b border-slate-700">
                      <td className="py-2 pr-4">
                        <input
                          value={li.description ?? ''}
                          onChange={(e) => handleLineItemChange(i, 'description', e.target.value)}
                          className="w-full px-2 py-1 rounded bg-slate-700 border border-slate-600 text-white"
                        />
                      </td>
                      <td className="py-2 pr-4">
                        <input
                          type="number"
                          step="0.01"
                          value={li.quantity ?? ''}
                          onChange={(e) => handleLineItemChange(i, 'quantity', e.target.value ? parseFloat(e.target.value) : null)}
                          className="w-full px-2 py-1 rounded bg-slate-700 border border-slate-600 text-white"
                        />
                      </td>
                      <td className="py-2 pr-4">
                        <input
                          type="number"
                          step="0.01"
                          value={li.unit_price ?? ''}
                          onChange={(e) => handleLineItemChange(i, 'unit_price', e.target.value ? parseFloat(e.target.value) : null)}
                          className="w-full px-2 py-1 rounded bg-slate-700 border border-slate-600 text-white"
                        />
                      </td>
                      <td className="py-2 pr-4">
                        <input
                          type="number"
                          step="0.01"
                          value={li.total ?? ''}
                          onChange={(e) => handleLineItemChange(i, 'total', e.target.value ? parseFloat(e.target.value) : null)}
                          className="w-full px-2 py-1 rounded bg-slate-700 border border-slate-600 text-white"
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(i)}
                          className="text-red-400 hover:text-red-300"
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {error && <p className="text-red-400 text-sm mt-4">{error}</p>}
        <div className="flex gap-4 mt-6">
          <button
            type="button"
            onClick={() => { setInvoice(null); setEditing(false); setFile(null) }}
            className="px-4 py-2 rounded-lg border border-slate-600 text-slate-400 hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={loading}
            className="px-6 py-2 bg-teal-600 hover:bg-teal-500 disabled:bg-slate-700 text-white font-medium rounded-lg flex items-center gap-2"
          >
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check size={18} />}
            Confirm & Download Excel
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold text-white mb-6">Upload Invoice</h1>
      <p className="text-slate-400 mb-8">
        Upload a PDF invoice. AI will extract vendor, invoice number, date, line items, and total. Start the API with <code className="text-teal-400 bg-slate-800 px-1 rounded">npm run api</code> before extracting.
      </p>
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="border-2 border-dashed border-slate-600 rounded-xl p-12 text-center hover:border-teal-500/50 transition">
          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="hidden"
            id="pdf-input"
          />
          <label
            htmlFor="pdf-input"
            className="cursor-pointer flex flex-col items-center gap-3 text-slate-400 hover:text-teal-400 transition"
          >
            <Upload className="h-12 w-12" />
            <span className="font-medium">
              {file ? file.name : 'Click or drag to upload PDF'}
            </span>
            {file && <span className="text-sm">{(file.size / 1024).toFixed(1)} KB</span>}
          </label>
        </div>
        {error && <p className="text-red-400 text-sm">{error}</p>}
        <button
          type="submit"
          disabled={!file || loading}
          className="w-full py-3 px-4 bg-teal-600 hover:bg-teal-500 disabled:bg-slate-700 disabled:cursor-not-allowed text-white font-medium rounded-lg transition flex items-center justify-center gap-2"
        >
          {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileText size={18} />}
          {loading ? 'Extracting...' : 'Extract Invoice Data'}
        </button>
      </form>
    </div>
  )
}
