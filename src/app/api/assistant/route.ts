import Anthropic from '@anthropic-ai/sdk'
import { getSectionVisibility } from '@/lib/site-settings'
import { getGuidelinesContext } from '@/lib/assistant/context'
import { MODES, modeSystemPrompt, stableSystemPrompt, type Mode } from '@/lib/assistant/prompt'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const MODEL = 'claude-opus-5-5'
const MAX_MESSAGE_CHARS = 8_000
const MAX_HISTORY = 20

// Best-effort abuse guard: per-IP, per server instance. On Vercel each
// instance keeps its own counter, so treat this as a speed bump. The real
// ceiling is the spend limit on the API key.
const RATE_LIMIT = 20
const RATE_WINDOW_MS = 10 * 60_000
const hits = new Map<string, number[]>()

function rateLimited(ip: string): boolean {
  const now = Date.now()
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS)
  if (recent.length >= RATE_LIMIT) {
    hits.set(ip, recent)
    return true
  }
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 5_000) hits.clear()
  return false
}

function jsonError(status: number, error: string, message: string) {
  return Response.json({ error, message }, { status })
}

type Turn = { role: 'user' | 'assistant'; content: string }

function parseBody(body: unknown): { mode: Mode; product: string | null; messages: Turn[] } | null {
  if (!body || typeof body !== 'object') return null
  const { mode, product, messages } = body as Record<string, unknown>
  if (typeof mode !== 'string' || !MODES.includes(mode as Mode)) return null
  if (!Array.isArray(messages) || messages.length === 0) return null

  const turns: Turn[] = []
  for (const m of messages.slice(-MAX_HISTORY)) {
    if (!m || typeof m !== 'object') return null
    const { role, content } = m as Record<string, unknown>
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') return null
    const text = content.trim().slice(0, MAX_MESSAGE_CHARS)
    if (text) turns.push({ role, content: text })
  }
  // The API requires the conversation to start and end with the user.
  while (turns.length && turns[0].role !== 'user') turns.shift()
  if (!turns.length || turns[turns.length - 1].role !== 'user') return null

  return {
    mode: mode as Mode,
    product: typeof product === 'string' && product.trim() ? product.trim().slice(0, 100) : null,
    messages: turns,
  }
}

export async function POST(request: Request) {
  const vis = await getSectionVisibility()
  if (!vis.assistant) return jsonError(404, 'not_found', 'The Writing Assistant is turned off right now.')

  if (!process.env.ANTHROPIC_API_KEY) {
    return jsonError(503, 'not_configured', 'The Writing Assistant isn\'t set up yet. Ask the UX writing team to add the API key.')
  }

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (rateLimited(ip)) {
    return jsonError(429, 'rate_limited', 'You\'ve sent a lot of requests. Wait a few minutes, then try again.')
  }

  let parsed
  try {
    parsed = parseBody(await request.json())
  } catch {
    parsed = null
  }
  if (!parsed) return jsonError(400, 'bad_request', 'Something was wrong with that request. Refresh the page and try again.')

  let guidelines
  try {
    guidelines = await getGuidelinesContext()
  } catch (err) {
    console.error('[assistant] guidelines load failed', err)
    return jsonError(500, 'internal_error', 'Couldn\'t load the guidelines. Try again in a moment.')
  }

  const client = new Anthropic()
  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: 16_000,
    output_config: { effort: 'medium' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: [
      { type: 'text', text: stableSystemPrompt(guidelines.text), cache_control: { type: 'ephemeral' } },
      { type: 'text', text: modeSystemPrompt(parsed.mode, parsed.product) },
    ],
    messages: parsed.messages,
  })

  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of stream) {
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
            controller.enqueue(encoder.encode(event.delta.text))
          }
        }
        const final = await stream.finalMessage()
        if (final.stop_reason === 'refusal') {
          controller.enqueue(encoder.encode('\n\nSorry, I can\'t help with that request. Try rephrasing it as a writing question.'))
        } else if (final.stop_reason === 'max_tokens') {
          controller.enqueue(encoder.encode('\n\n(The answer was cut off because it got too long. Ask a narrower question.)'))
        }
      } catch (err) {
        if (err instanceof Anthropic.RateLimitError) {
          console.error('[assistant] API rate limit', err.message)
          controller.enqueue(encoder.encode('\n\nThe assistant is busy right now. Try again in a minute.'))
        } else if (err instanceof Anthropic.AuthenticationError) {
          console.error('[assistant] API key rejected', err.message)
          controller.enqueue(encoder.encode('\n\nThe assistant isn\'t set up correctly. Let the UX writing team know.'))
        } else if (err instanceof Anthropic.APIError) {
          console.error(`[assistant] API error ${err.status}`, err.message)
          controller.enqueue(encoder.encode('\n\nSomething went wrong on our side. Try again.'))
        } else {
          console.error('[assistant] stream failed', err)
          controller.enqueue(encoder.encode('\n\nThe connection dropped. Try again.'))
        }
      } finally {
        controller.close()
      }
    },
    cancel() {
      stream.abort()
    },
  })

  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}
