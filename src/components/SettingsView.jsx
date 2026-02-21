import React, { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { getSettings, updateSettings } from '../lib/settingsService'
import { getRecentErrorInvoices } from '../lib/invoiceService'
import { supabase } from '../lib/supabase'
import { Settings, User, Link2, Server, AlertCircle, Loader2, Check } from 'lucide-react'

const DEFAULT_EXTRACT_API = import.meta.env.VITE_API_URL || '/api'
const DEFAULT_N8N = import.meta.env.VITE_N8N_WEBHOOK_URL || ''

export default function SettingsView() {
  const { user } = useAuth()
  const [settings, setSettings] = useState({ n8nWebhookUrl: '', extractApiUrl: '' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saveOk, setSaveOk] = useState(false)
  const [extractStatus, setExtractStatus] = useState(null)
  const [supabaseStatus, setSupabaseStatus] = useState(null)
  const [recentErrors, setRecentErrors] = useState([])
  const [statusLoading, setStatusLoading] = useState(false)
  const [tableMissing, setTableMissing] = useState(false)
  const [saveError, setSaveError] = useState(null)

  useEffect(() => {
    if (!user?.id) return
    let cancelled = false
    ;(async () => {
      try {
        const s = await getSettings(user.id)
        if (!cancelled) {
          setTableMissing(!!s._tableMissing)
          setSettings({ n8nWebhookUrl: s.n8nWebhookUrl ?? '', extractApiUrl: s.extractApiUrl ?? '' })
        }
      } catch (err) {
        console.error(err)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [user?.id])

  useEffect(() => {
    if (!user?.id) return
    setStatusLoading(true)
    const base = (settings.extractApiUrl || DEFAULT_EXTRACT_API).trim().replace(/\/$/, '')
    const healthUrl = base.startsWith('http') ? `${base}/health` : `${window.location.origin}${base}/health`

    Promise.all([
      fetch(healthUrl).then((r) => (r.ok ? 'operational' : 'down')).catch(() => 'down'),
      supabase.auth.getSession().then(({ error }) => (error ? 'error' : 'connected')),
      getRecentErrorInvoices(user.id, 5),
    ]).then(([extract, supa, errors]) => {
      setExtractStatus(extract)
      setSupabaseStatus(supa)
      setRecentErrors(errors)
      setStatusLoading(false)
    })
  }, [user?.id, settings.extractApiUrl])

  const handleSave = async (e) => {
    e.preventDefault()
    if (!user?.id) return
    setSaving(true)
    setSaveOk(false)
    setSaveError(null)
    try {
      await updateSettings(user.id, {
        n8nWebhookUrl: settings.n8nWebhookUrl.trim() || null,
        extractApiUrl: settings.extractApiUrl.trim() || null,
      })
      setSaveOk(true)
      setTimeout(() => setSaveOk(false), 2000)
    } catch (err) {
      console.error(err)
      setSaveError(err?.message || 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-10 w-10 text-teal-400 animate-spin" />
      </div>
    )
  }

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <h1 className="text-2xl font-bold text-white flex items-center gap-2">
        <Settings className="h-7 w-7 text-teal-400" />
        Settings
      </h1>

      {tableMissing && (
        <div className="bg-amber-900/40 border border-amber-600 rounded-xl p-4 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-medium text-amber-200">Settings cannot be saved yet</p>
            <p className="text-amber-200/80 mt-1">
              The <code className="bg-amber-900/60 px-1 rounded">user_settings</code> table is missing in Supabase. Run the SQL in{' '}
              <code className="bg-amber-900/60 px-1 rounded">supabase/apply_user_settings.sql</code> in your Supabase project (Dashboard → SQL Editor), then reload this page.
            </p>
          </div>
        </div>
      )}

      {saveError && (
        <div className="bg-red-900/40 border border-red-600 rounded-xl p-4 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
          <p className="text-sm text-red-200">{saveError}</p>
        </div>
      )}

      <section className="bg-slate-800 rounded-xl border border-slate-700 p-6">
        <h2 className="text-sm font-semibold text-teal-400 uppercase tracking-wider mb-4 flex items-center gap-2">
          <Link2 size={18} />
          Integrations
        </h2>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-sm text-slate-400 mb-1">n8n webhook URL</label>
            <input
              type="url"
              value={settings.n8nWebhookUrl}
              onChange={(e) => setSettings((s) => ({ ...s, n8nWebhookUrl: e.target.value }))}
              placeholder={DEFAULT_N8N || 'http://localhost:5173/n8n-api/webhook/evoiq-export-list'}
              className="w-full px-3 py-2 rounded-lg bg-slate-700 border border-slate-600 text-white placeholder-slate-500"
            />
            <p className="text-xs text-slate-500 mt-1">Leave empty to use the default from environment.</p>
          </div>
          <div>
            <label className="block text-sm text-slate-400 mb-1">Extract API URL</label>
            <input
              type="text"
              value={settings.extractApiUrl}
              onChange={(e) => setSettings((s) => ({ ...s, extractApiUrl: e.target.value }))}
              placeholder={DEFAULT_EXTRACT_API}
              className="w-full px-3 py-2 rounded-lg bg-slate-700 border border-slate-600 text-white placeholder-slate-500"
            />
            <p className="text-xs text-slate-500 mt-1">e.g. /api or full URL. Empty = use default.</p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-teal-600 hover:bg-teal-500 disabled:bg-slate-700 text-white font-medium rounded-lg flex items-center gap-2"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : saveOk ? <Check size={18} /> : null}
            {saving ? 'Saving...' : saveOk ? 'Saved' : 'Save'}
          </button>
        </form>
      </section>

      <section className="bg-slate-800 rounded-xl border border-slate-700 p-6">
        <h2 className="text-sm font-semibold text-teal-400 uppercase tracking-wider mb-4 flex items-center gap-2">
          <User size={18} />
          Account
        </h2>
        <div className="space-y-2">
          <label className="block text-sm text-slate-400">Email</label>
          <p className="text-white font-medium">{user?.email ?? '—'}</p>
        </div>
      </section>

      <section className="bg-slate-800 rounded-xl border border-slate-700 p-6">
        <h2 className="text-sm font-semibold text-teal-400 uppercase tracking-wider mb-4 flex items-center gap-2">
          <Server size={18} />
          System status
        </h2>
        {statusLoading ? (
          <div className="flex items-center gap-2 text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking...
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between py-2 border-b border-slate-700">
              <span className="text-slate-300">Extract API</span>
              <span className={extractStatus === 'operational' ? 'text-green-400' : 'text-red-400'}>
                {extractStatus === 'operational' ? 'Operational' : 'Down'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-slate-700">
              <span className="text-slate-300">Supabase</span>
              <span className={supabaseStatus === 'connected' ? 'text-green-400' : 'text-red-400'}>
                {supabaseStatus === 'connected' ? 'Connected' : 'Error'}
              </span>
            </div>
          </div>
        )}

        <h3 className="text-sm font-medium text-slate-400 mt-6 mb-2 flex items-center gap-2">
          <AlertCircle size={16} />
          Recent errors
        </h3>
        {recentErrors.length === 0 ? (
          <p className="text-slate-500 text-sm">No failed extractions.</p>
        ) : (
          <ul className="space-y-2">
            {recentErrors.map((inv) => (
              <li key={inv.id} className="text-sm text-slate-300 py-2 border-b border-slate-700 last:border-0">
                <span className="font-medium text-white">{inv.vendor_name || inv.invoice_number || inv.id.slice(0, 8)}</span>
                <span className="text-slate-500 ml-2">{inv.created_at ? new Date(inv.created_at).toLocaleString() : ''}</span>
                {inv.extracted_data?._error && (
                  <p className="text-amber-200/90 text-xs mt-1">{inv.extracted_data._error}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
