import Anthropic from '@anthropic-ai/sdk'
import { getSectionVisibility } from '@/lib/site-settings'
import { getGuidelinesContext } from '@/lib/assistant/context'
import { MODES, modeSystemPrompt, stableSystemPrompt, type Mode } from '@/lib/assistant/prompt'
import { asUuid, logAssistantEvent, type AssistantEvent } from '@/lib/assistant/events'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const MODEL = 'claude-sonnet-5-5'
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

type Parsed = {
  mode: Mode
  product: string | null
  messages: Turn[]
  turn: number
  clientId: string | null
  conversationId: string | null
}

function parseBody(body: unknown): Parsed | null {
  if (!body || typeof body !== 'object') return null
  const { mode, product, messages, clientId, conversationId } = body as Record<string, unknown>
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
    // Which user message this is in the conversation (1 = first question).
    turn: Math.min(messages.filter((m) => (m as { role?: unknown })?.role === 'user').length, 32_000),
    clientId: asUuid(clientId),
    conversationId: asUuid(conversationId),
  }
}

export async function POST(request: Request) {
  const vis = await getSectionVisibility()
  if (!vis.assistant) return jsonError(404, 'not_found', 'The Writing Assistant is turned off right now.')

  if (!process.env.ANTHROPIC_API_KEY) {
    return jsonError(503, 'not_configured', 'The Writing Assistant isn\'t set up yet. Ask the UX writing team to add the API key.')
  }

  let parsed
  try {
    parsed = parseBody(await request.json())
  } catch {
    parsed = null
  }
  if (!parsed) return jsonError(400, 'bad_request', 'Something was wrong with that request. Refresh the page and try again.')

  const requestId = crypto.randomUUID()
  const startedAt = Date.now()
  // Metadata only: the message text is never logged.
  const baseEvent = {
    type: 'request' as const,
    request_id: requestId,
    client_id: parsed.clientId,
    conversation_id: parsed.conversationId,
    mode: parsed.mode,
    product: parsed.product,
    turn: parsed.turn,
  }

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (rateLimited(ip)) {
    await logAssistantEvent({ ...baseEvent, outcome: 'rate_limited', duration_ms: 0 })
    return jsonError(429, 'rate_limited', 'You\'ve sent a lot of requests. Wait a few minutes, then try again.')
  }

  let guidelines
  try {
    guidelines = await getGuidelinesContext()
  } catch (err) {
    console.error('[assistant] guidelines load failed', err)
    await logAssistantEvent({ ...baseEvent, outcome: 'error', duration_ms: Date.now() - startedAt })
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
  let cancelled = false

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string) => {
        if (!cancelled) controller.enqueue(encoder.encode(text))
      }
      let outcome: NonNullable<AssistantEvent['outcome']> = 'completed'
      let firstTokenMs: number | null = null
      let usage: Partial<AssistantEvent> = {}

      try {
        for await (const event of stream) {
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
            firstTokenMs ??= Date.now() - startedAt
            send(event.delta.text)
          }
        }
        const final = await stream.finalMessage()
        usage = {
          model: final.model,
          input_tokens: final.usage.input_tokens,
          output_tokens: final.usage.output_tokens,
          cache_read_tokens: final.usage.cache_read_input_tokens ?? null,
          cache_creation_tokens: final.usage.cache_creation_input_tokens ?? null,
        }
        if (final.stop_reason === 'refusal') {
          outcome = 'refusal'
          send('\n\nSorry, I can\'t help with that request. Try rephrasing it as a writing question.')
        } else if (final.stop_reason === 'max_tokens') {
          outcome = 'max_tokens'
          send('\n\n(The answer was cut off because it got too long. Ask a narrower question.)')
        }
      } catch (err) {
        if (cancelled) {
          outcome = 'stopped'
        } else {
          outcome = 'error'
          if (err instanceof Anthropic.RateLimitError) {
            console.error('[assistant] API rate limit', err.message)
            send('\n\nThe assistant is busy right now. Try again in a minute.')
          } else if (err instanceof Anthropic.AuthenticationError) {
            console.error('[assistant] API key rejected', err.message)
            send('\n\nThe assistant isn\'t set up correctly. Let the UX writing team know.')
          } else if (err instanceof Anthropic.APIError) {
            console.error(`[assistant] API error ${err.status}`, err.message)
            send('\n\nSomething went wrong on our side. Try again.')
          } else {
            console.error('[assistant] stream failed', err)
            send('\n\nThe connection dropped. Try again.')
          }
        }
      } finally {
        // Awaited before closing so the function stays alive until it's written.
        await logAssistantEvent({
          ...baseEvent,
          ...usage,
          outcome,
          duration_ms: Date.now() - startedAt,
          first_token_ms: firstTokenMs,
        })
        if (!cancelled) controller.close()
      }
    },
    cancel() {
      cancelled = true
      stream.abort()
    },
  })

  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Request-Id': requestId,
    },
  })
}
