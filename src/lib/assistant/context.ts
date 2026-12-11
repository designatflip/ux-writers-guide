import { createClient } from '@/lib/supabase/server'
import { getSectionVisibility } from '@/lib/site-settings'
import { getGlossaryTerms, getMechanicsRules, getAllGuidelinesFull, getAllProductsWithTone } from '@/lib/api/queries'

// The assistant reads the same published content as GET /api/v1/all, so it can
// never drift from what the Hub shows. Cached briefly (same window as the
// public API's Cache-Control) so a burst of chat requests doesn't re-query
// Supabase each time, and so the prompt prefix stays byte-identical for
// prompt caching.
const TTL_MS = 60_000

export type GuidelinesContext = {
  text: string
  products: { name: string; slug: string }[]
}

let cached: { at: number; value: GuidelinesContext } | null = null

// Drop fields that cost tokens but carry no writing guidance.
const OMIT = new Set(['id', 'updated_at', 'order_index', 'product_id'])

// Guidelines imported from .docx embed images as base64 data URIs, which can
// be megabytes of text (one guideline alone was ~2 MB, blowing past the
// model's context window). The model can't use them as text, so keep only the
// alt text as a placeholder.
const MD_DATA_IMAGE = /!\[([^\]]*)\]\(data:[^)]*\)/g
const HTML_DATA_IMAGE = /<img\b[^>]*src=["']data:[^"']*["'][^>]*>/gi
const BARE_DATA_URI = /data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi
function stripEmbeddedImages(text: string): string {
  return text
    .replace(MD_DATA_IMAGE, (_, alt: string) => (alt.trim() ? `[image: ${alt.trim()}]` : '[image]'))
    .replace(HTML_DATA_IMAGE, '[image]')
    .replace(BARE_DATA_URI, '[image]')
}

function strip(value: unknown): unknown {
  if (typeof value === 'string') return stripEmbeddedImages(value)
  if (Array.isArray(value)) return value.map(strip)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      if (OMIT.has(k) || v === null || v === '' || (Array.isArray(v) && v.length === 0)) continue
      out[k] = strip(v)
    }
    return out
  }
  return value
}

function section(title: string, data: unknown): string {
  if (data == null) return `## ${title}\n\n(This section is not published right now.)`
  return `## ${title}\n\n${JSON.stringify(strip(data))}`
}

export async function getGuidelinesContext(): Promise<GuidelinesContext> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value

  const vis = await getSectionVisibility()
  const supabase = await createClient()

  const [glossary, guidelines, mechanics, tone] = await Promise.all([
    vis.glossary ? getGlossaryTerms(supabase) : Promise.resolve({ data: null, error: null }),
    vis.guidelines ? getAllGuidelinesFull(supabase) : Promise.resolve({ data: null, error: null }),
    vis.mechanics ? getMechanicsRules(supabase) : Promise.resolve({ data: null, error: null }),
    vis.tone ? getAllProductsWithTone(supabase) : Promise.resolve({ data: null, error: null }),
  ])

  const error = glossary.error ?? guidelines.error ?? mechanics.error ?? tone.error
  if (error) throw new Error(`Failed to load guidelines: ${error.message}`)

  const text = [
    section('Glossary (approved terms; never use words in "avoid")', glossary.data),
    section('Writing guidelines (markdown in "content")', guidelines.data),
    section('Mechanics (punctuation, capitalization, numbers, dates, formatting)', mechanics.data),
    section('Tone of voice per product (brand constants and tone pillars with do/don\'t examples)', tone.data),
  ].join('\n\n')

  const products = (tone.data ?? []).map(({ product }) => ({ name: product.name, slug: product.slug }))

  const value = { text, products }
  cached = { at: Date.now(), value }
  return value
}
