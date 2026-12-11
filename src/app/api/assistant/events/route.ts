import { asUuid, logAssistantEvent } from '@/lib/assistant/events'
import { MODES, type Mode } from '@/lib/assistant/prompt'

export const dynamic = 'force-dynamic'

// Records thumbs up/down and Copy clicks on assistant answers, and visits to
// the homepage and assistant page. Metadata only, never any text.

const TRACKED_PATHS = ['/', '/assistant']

const LIMIT = 120
const WINDOW_MS = 10 * 60_000
const hits = new Map<string, number[]>()

function rateLimited(ip: string): boolean {
  const now = Date.now()
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS)
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 5_000) hits.clear()
  return recent.length > LIMIT
}

export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (rateLimited(ip)) return new Response(null, { status: 429 })

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return new Response(null, { status: 400 })
  }

  const type = body.type

  if (type === 'page_view') {
    const path = typeof body.path === 'string' && TRACKED_PATHS.includes(body.path) ? body.path : null
    if (!path) return new Response(null, { status: 400 })
    await logAssistantEvent({ type, path, client_id: asUuid(body.clientId) })
    return new Response(null, { status: 204 })
  }

  const requestId = asUuid(body.requestId)
  if ((type !== 'feedback' && type !== 'copy') || !requestId) return new Response(null, { status: 400 })

  const rating = body.rating === 1 || body.rating === -1 ? body.rating : null
  if (type === 'feedback' && rating === null) return new Response(null, { status: 400 })

  const mode = typeof body.mode === 'string' && MODES.includes(body.mode as Mode) ? body.mode : null

  await logAssistantEvent({
    type,
    request_id: requestId,
    client_id: asUuid(body.clientId),
    conversation_id: asUuid(body.conversationId),
    mode,
    rating: type === 'feedback' ? rating : null,
  })

  return new Response(null, { status: 204 })
}
