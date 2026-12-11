import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'

// Usage tracking for the Writing Assistant. Metadata only: never the text
// people type or the answers they receive.

export type AssistantEvent = {
  type: 'request' | 'feedback' | 'copy' | 'page_view'
  path?: string | null
  client_id?: string | null
  conversation_id?: string | null
  request_id?: string | null
  mode?: string | null
  product?: string | null
  turn?: number | null
  outcome?: 'completed' | 'stopped' | 'error' | 'refusal' | 'max_tokens' | 'rate_limited' | null
  duration_ms?: number | null
  first_token_ms?: number | null
  model?: string | null
  input_tokens?: number | null
  output_tokens?: number | null
  cache_read_tokens?: number | null
  cache_creation_tokens?: number | null
  rating?: 1 | -1 | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function asUuid(value: unknown): string | null {
  return typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : null
}

// A cookie-less anon client: events are written from inside a streaming
// response, after the request scope that `next/headers` cookies() needs.
let client: SupabaseClient | null = null
function getClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url?.startsWith('http') || !key) return null
  client ??= createSupabaseClient(url, key, { auth: { persistSession: false } })
  return client
}

let warned = false

// Never throws: tracking must not break the assistant.
export async function logAssistantEvent(event: AssistantEvent): Promise<void> {
  const supabase = getClient()
  if (!supabase) return
  try {
    const { error } = await supabase.from('assistant_events').insert(event)
    if (error && !warned) {
      warned = true
      console.warn('[assistant] usage tracking failed (has the assistant_events migration been run?):', error.message)
    }
  } catch (err) {
    if (!warned) {
      warned = true
      console.warn('[assistant] usage tracking failed:', err)
    }
  }
}
