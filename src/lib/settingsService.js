import { supabase } from './supabase'

const KEYS = {
  n8nWebhookUrl: 'n8n_webhook_url',
  extractApiUrl: 'extract_api_url',
}

function emptyToNull(v) {
  if (v == null) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

const TABLE_MISSING_CODE = 'PGRST205'

/**
 * Get current user settings. Returns { n8nWebhookUrl, extractApiUrl } with null when not set.
 * If the user_settings table is missing (PGRST205), returns defaults and _tableMissing: true.
 */
export async function getSettings(userId) {
  if (!userId) return { n8nWebhookUrl: null, extractApiUrl: null }
  const { data, error } = await supabase
    .from('user_settings')
    .select('settings')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) {
    if (error.code === TABLE_MISSING_CODE) {
      return { n8nWebhookUrl: null, extractApiUrl: null, _tableMissing: true }
    }
    throw error
  }
  const raw = data?.settings ?? {}
  return {
    n8nWebhookUrl: emptyToNull(raw[KEYS.n8nWebhookUrl]),
    extractApiUrl: emptyToNull(raw[KEYS.extractApiUrl]),
  }
}

/**
 * Update user settings. Pass only keys to update; empty string clears (use env default).
 */
export async function updateSettings(userId, { n8nWebhookUrl, extractApiUrl }) {
  if (!userId) throw new Error('userId required')
  const { data: existing } = await supabase
    .from('user_settings')
    .select('settings')
    .eq('user_id', userId)
    .maybeSingle()

  const next = { ...(existing?.settings ?? {}) }
  if (n8nWebhookUrl !== undefined) next[KEYS.n8nWebhookUrl] = emptyToNull(n8nWebhookUrl)
  if (extractApiUrl !== undefined) next[KEYS.extractApiUrl] = emptyToNull(extractApiUrl)

  const { error } = await supabase
    .from('user_settings')
    .upsert({ user_id: userId, settings: next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
  if (error) {
    if (error.code === TABLE_MISSING_CODE) {
      throw new Error(
        'The user_settings table is missing. Run the SQL in supabase/apply_user_settings.sql in your Supabase project (Dashboard → SQL Editor) to create it, then try again.'
      )
    }
    throw error
  }
}
