import React, { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { getSettings } from '../lib/settingsService'
import { listInvoices, getInvoiceById, getPdfUrl, getLatestExport, generateExcel, deleteInvoice, notifyN8nExport } from '../lib/invoiceService'
import { History, Download, ExternalLink, Trash2, Loader2, Mail } from 'lucide-react'

export default function HistoryView() {
  const { user } = useAuth()
  const [invoices, setInvoices] = useState([])
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState({ status: '', vendor: '', invoiceNumber: '', dateFrom: '', dateTo: '' })
  const [downloading, setDownloading] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [sendingId, setSendingId] = useState(null)
  const [userSettings, setUserSettings] = useState({ n8nWebhookUrl: null, extractApiUrl: null })

  useEffect(() => {
    if (!user?.id) return
    loadInvoices()
  }, [user?.id, filters])

  useEffect(() => {
    if (!user?.id) return
    getSettings(user.id).then(setUserSettings).catch(() => {})
  }, [user?.id])

  async function loadInvoices() {
    setLoading(true)
    try {
      const data = await listInvoices(user.id, filters)
      setInvoices(data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const handleViewPdf = async (pdfPath) => {
    try {
      const url = await getPdfUrl(pdfPath)
      window.open(url, '_blank')
    } catch (err) {
      alert('Could not open PDF: ' + err.message)
    }
  }

  const handleDownloadExcel = async (inv) => {
    setDownloading(inv.id)
    try {
      const full = await getInvoiceById(inv.id)
      generateExcel(full)
    } catch (err) {
      alert('Download failed: ' + err.message)
    } finally {
      setDownloading(null)
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this invoice and all associated files?')) return
    setDeleting(id)
    try {
      await deleteInvoice(id)
      setInvoices((prev) => prev.filter((i) => i.id !== id))
    } catch (err) {
      alert('Delete failed: ' + err.message)
    } finally {
      setDeleting(null)
    }
  }

  const handleSendToEmail = async (inv) => {
    if (!user?.id) return
    const storagePath = await getLatestExport(inv.id)
    if (!storagePath) {
      alert('No export file found for this invoice.')
      return
    }
    setSendingId(inv.id)
    try {
      await notifyN8nExport(user.id, user.email, inv, storagePath, {
        n8nWebhookUrl: userSettings.n8nWebhookUrl ?? undefined,
      })
      alert('Sent to email. Check your inbox.')
    } catch (err) {
      alert('Send to email failed: ' + err.message)
    } finally {
      setSendingId(null)
    }
  }

  return (
    <div className="max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold text-white mb-6">Invoice History</h1>
      <p className="text-slate-400 mb-6">View, filter, and re-download your processed invoices.</p>

      <div className="flex flex-wrap gap-4 mb-6">
        <select
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
          className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-600 text-white"
        >
          <option value="">All statuses</option>
          <option value="processing">Processing</option>
          <option value="ready">Ready</option>
          <option value="error">Error</option>
        </select>
        <input
          type="text"
          placeholder="Search vendor"
          value={filters.vendor}
          onChange={(e) => setFilters((f) => ({ ...f, vendor: e.target.value }))}
          className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-600 text-white placeholder-slate-500"
        />
        <input
          type="text"
          placeholder="Search invoice #"
          value={filters.invoiceNumber}
          onChange={(e) => setFilters((f) => ({ ...f, invoiceNumber: e.target.value }))}
          className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-600 text-white placeholder-slate-500"
        />
        <input
          type="date"
          placeholder="From date"
          value={filters.dateFrom}
          onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
          className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-600 text-white"
          title="Invoice date from"
        />
        <input
          type="date"
          placeholder="To date"
          value={filters.dateTo}
          onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
          className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-600 text-white"
          title="Invoice date to"
        />
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-10 w-10 text-teal-400 animate-spin" />
        </div>
      ) : invoices.length === 0 ? (
        <div className="bg-slate-800 rounded-xl border border-slate-700 p-12 text-center text-slate-500">
          <History className="h-16 w-16 mx-auto mb-4 opacity-50" />
          <p>No invoices yet. Upload a PDF to get started.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {invoices.map((inv) => (
            <div
              key={inv.id}
              className="bg-slate-800 rounded-xl border border-slate-700 p-4 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <p className="font-medium text-white truncate">{inv.vendor_name || 'Unknown vendor'}</p>
                <p className="text-sm text-slate-400">
                  #{inv.invoice_number || '—'} · {inv.total_amount != null ? `${inv.total_amount} ${inv.currency || 'EUR'}` : '—'} · {inv.status}
                </p>
                <p className="text-xs text-slate-500">{inv.invoice_date || ''} · {inv.created_at ? new Date(inv.created_at).toLocaleString() : ''}</p>
              </div>
              <div className="flex items-center gap-2">
                {inv.pdf_path && (
                  <button
                    onClick={() => handleViewPdf(inv.pdf_path)}
                    className="p-2 rounded-lg text-slate-400 hover:bg-slate-700 hover:text-white"
                    title="View PDF"
                  >
                    <ExternalLink size={18} />
                  </button>
                )}
                {inv.status === 'ready' && (
                  <button
                    onClick={() => handleDownloadExcel(inv)}
                    disabled={downloading === inv.id}
                    className="p-2 rounded-lg text-slate-400 hover:bg-slate-700 hover:text-white disabled:opacity-50"
                    title="Download Excel"
                  >
                    {downloading === inv.id ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
                  </button>
                )}
                {inv.status === 'ready' && (
                  <button
                    onClick={() => handleSendToEmail(inv)}
                    disabled={sendingId === inv.id}
                    className="p-2 rounded-lg text-slate-400 hover:bg-slate-700 hover:text-white disabled:opacity-50"
                    title="Send to email"
                  >
                    {sendingId === inv.id ? <Loader2 size={18} className="animate-spin" /> : <Mail size={18} />}
                  </button>
                )}
                <button
                  onClick={() => handleDelete(inv.id)}
                  disabled={deleting === inv.id}
                  className="p-2 rounded-lg text-red-400 hover:bg-slate-700 hover:text-red-300 disabled:opacity-50"
                  title="Delete"
                >
                  {deleting === inv.id ? <Loader2 size={18} className="animate-spin" /> : <Trash2 size={18} />}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
