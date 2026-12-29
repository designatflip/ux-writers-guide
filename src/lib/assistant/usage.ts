import { createClient } from '@/lib/supabase/server'

// Aggregates assistant_events for the Dashboard's Usage page.
// Runs with the signed-in writer's session (RLS: only authenticated users can read).

export const RANGES = [7, 30, 90] as const
export type RangeDays = (typeof RANGES)[number]

const TIME_ZONE = 'Asia/Jakarta'

// List prices, USD per million tokens, keyed by the model each request
// actually ran on (logged per request). Unknown models are priced as Opus 5.5,
// so cost is an estimate.
type Price = { input: number; output: number; cacheRead: number; cacheWrite: number }
const PRICES: Record<string, Price> = {
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
}
const priceFor = (model: string | null | undefined) => PRICES[model ?? ''] ?? PRICES['claude-opus-5-5']

type Row = {
  created_at: string
  model?: string | null
  type: 'request' | 'feedback' | 'copy' | 'page_view'
  path?: string | null
  client_id: string | null
  conversation_id: string | null
  request_id: string | null
  mode: string | null
  product: string | null
  outcome: string | null
  duration_ms: number | null
  first_token_ms: number | null
  input_tokens: number | null
  output_tokens: number | null
  cache_read_tokens: number | null
  cache_creation_tokens: number | null
  rating: number | null
  turn: number | null
}

export type Count = { key: string; label: string; count: number }

export type UnhelpfulAnswer = {
  at: string
  mode: string
  product: string
  turn: number | null
  responseMs: number | null
}

export type DailyPoint = { date: string; label: string; count: number }
export type PageVisits = { views: number; visitors: number; daily: DailyPoint[] }

export type UsageSummary = {
  rangeDays: RangeDays
  requests: number
  answered: number
  uniqueUsers: number
  returningUsers: number
  conversations: number
  questionsPerConversation: number | null
  rated: number
  helpful: number
  unhelpful: number
  helpfulRate: number | null
  unhelpfulByMode: Count[]
  unhelpfulByProduct: Count[]
  recentUnhelpful: UnhelpfulAnswer[]
  copiedAnswers: number
  copyRate: number | null
  estimatedCostUsd: number
  medianResponseMs: number | null
  medianFirstWordMs: number | null
  daily: DailyPoint[]
  visits: {
    home: PageVisits
    assistant: PageVisits
    // Share of assistant-page visitors who asked at least one question.
    visitToQuestion: number | null
    assistantVisitorsWhoAsked: number
    // Share of homepage visitors who also opened the assistant page.
    homeToAssistant: number | null
    homeVisitorsWhoOpenedAssistant: number
  }
  byMode: Count[]
  byProduct: Count[]
  byOutcome: Count[]
}

export type UsageResult = { ok: true; summary: UsageSummary } | { ok: false; reason: 'not_set_up' | 'error'; message: string }

const MODE_LABELS: Record<string, string> = { ask: 'Chat', review: 'Refine', generate: 'Generate' }
const OUTCOME_LABELS: Record<string, string> = {
  completed: 'Answered',
  stopped: 'Stopped by user',
  error: 'Error',
  rate_limited: 'Rate limited',
  refusal: 'Declined',
  max_tokens: 'Cut off (too long)',
}

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
const dayLabel = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, day: 'numeric', month: 'short' })

function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

function countBy(rows: Row[], pick: (r: Row) => string, label: (k: string) => string): Count[] {
  const counts = new Map<string, number>()
  for (const r of rows) counts.set(pick(r), (counts.get(pick(r)) ?? 0) + 1)
  return [...counts.entries()]
    .map(([key, count]) => ({ key, label: label(key), count }))
    .sort((a, b) => b.count - a.count)
}

async function fetchRows(since: Date): Promise<{ rows: Row[] } | { error: { code?: string; message: string } }> {
  const supabase = await createClient()
  const rows: Row[] = []
  const PAGE = 1000
  for (let from = 0; from < 100_000; from += PAGE) {
    const { data, error } = await supabase
      .from('assistant_events')
      // '*' so this still works before the page-view migration adds `path`.
      .select('*')
      .gte('created_at', since.toISOString())
      .order('created_at', { ascending: true })
      .range(from, from + PAGE - 1)
    if (error) return { error }
    rows.push(...((data ?? []) as Row[]))
    if (!data || data.length < PAGE) break
  }
  return { rows }
}

export async function getUsageSummary(rangeDays: RangeDays): Promise<UsageResult> {
  // Start of the first day in range, in Jakarta time.
  const now = new Date()
  const days: { date: string; label: string }[] = []
  for (let i = rangeDays - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000)
    days.push({ date: dayKey.format(d), label: dayLabel.format(d) })
  }
  const since = new Date(`${days[0].date}T00:00:00+07:00`)

  const result = await fetchRows(since)
  if ('error' in result) {
    // 42P01 / PGRST205: the table doesn't exist yet (migration not run).
    const missing = result.error.code === '42P01' || result.error.code === 'PGRST205' || /does not exist|schema cache/i.test(result.error.message)
    return missing
      ? { ok: false, reason: 'not_set_up', message: result.error.message }
      : { ok: false, reason: 'error', message: result.error.message }
  }
  const rows = result.rows

  const requests = rows.filter((r) => r.type === 'request')
  const pageViews = rows.filter((r) => r.type === 'page_view')

  const dailyCounts = (subset: Row[]): DailyPoint[] => {
    const counts = new Map<string, number>()
    for (const r of subset) {
      const k = dayKey.format(new Date(r.created_at))
      counts.set(k, (counts.get(k) ?? 0) + 1)
    }
    return days.map((d) => ({ ...d, count: counts.get(d.date) ?? 0 }))
  }
  const visitorsOf = (subset: Row[]) => new Set(subset.map((r) => r.client_id).filter((x): x is string => !!x))

  const homeViews = pageViews.filter((r) => r.path === '/')
  const assistantViews = pageViews.filter((r) => r.path === '/assistant')
  const homeVisitors = visitorsOf(homeViews)
  const assistantVisitors = visitorsOf(assistantViews)
  const askers = visitorsOf(requests)
  const assistantVisitorsWhoAsked = [...assistantVisitors].filter((id) => askers.has(id)).length
  const homeVisitorsWhoOpenedAssistant = [...homeVisitors].filter((id) => assistantVisitors.has(id)).length
  const answered = requests.filter((r) => r.outcome === 'completed')

  // Unique and returning users, by anonymous browser ID.
  const daysByClient = new Map<string, Set<string>>()
  for (const r of requests) {
    if (!r.client_id) continue
    const set = daysByClient.get(r.client_id) ?? new Set<string>()
    set.add(dayKey.format(new Date(r.created_at)))
    daysByClient.set(r.client_id, set)
  }
  const returningUsers = [...daysByClient.values()].filter((s) => s.size > 1).length

  const conversations = new Set(requests.map((r) => r.conversation_id).filter(Boolean)).size

  // Latest rating per answer (people can switch their vote).
  const latestRating = new Map<string, Row>()
  for (const r of rows) if (r.type === 'feedback' && r.request_id && r.rating) latestRating.set(r.request_id, r)
  const ratings = [...latestRating.values()]
  const helpful = ratings.filter((x) => x.rating === 1).length

  // Unhelpful answers, joined to their request for product and timing.
  // The question itself is never stored, so this shows where, not what.
  const requestById = new Map(requests.filter((r) => r.request_id).map((r) => [r.request_id as string, r]))
  const unhelpfulRows = ratings
    .filter((f) => f.rating === -1)
    .map((f) => ({ feedback: f, request: requestById.get(f.request_id as string) }))
  const unhelpfulAsRequests = unhelpfulRows.map(({ feedback, request }) => ({ ...(request ?? feedback), mode: request?.mode ?? feedback.mode }))

  const copied = new Set(rows.filter((r) => r.type === 'copy' && r.request_id).map((r) => r.request_id)).size

  let cost = 0
  for (const r of requests) {
    const price = priceFor(r.model)
    cost +=
      ((r.input_tokens ?? 0) * price.input +
        (r.output_tokens ?? 0) * price.output +
        (r.cache_read_tokens ?? 0) * price.cacheRead +
        (r.cache_creation_tokens ?? 0) * price.cacheWrite) /
      1_000_000
  }

  const perDay = new Map<string, number>()
  for (const r of requests) {
    const k = dayKey.format(new Date(r.created_at))
    perDay.set(k, (perDay.get(k) ?? 0) + 1)
  }

  return {
    ok: true,
    summary: {
      rangeDays,
      requests: requests.length,
      answered: answered.length,
      uniqueUsers: daysByClient.size,
      returningUsers,
      conversations,
      questionsPerConversation: conversations ? requests.filter((r) => r.conversation_id).length / conversations : null,
      rated: ratings.length,
      helpful,
      unhelpful: unhelpfulRows.length,
      helpfulRate: ratings.length ? helpful / ratings.length : null,
      unhelpfulByMode: countBy(unhelpfulAsRequests, (r) => r.mode ?? 'unknown', (k) => MODE_LABELS[k] ?? 'Unknown'),
      unhelpfulByProduct: countBy(unhelpfulAsRequests, (r) => r.product ?? '', (k) => k || 'Any product'),
      recentUnhelpful: unhelpfulRows
        .sort((a, b) => b.feedback.created_at.localeCompare(a.feedback.created_at))
        .slice(0, 10)
        .map(({ feedback, request }) => ({
          at: feedback.created_at,
          mode: MODE_LABELS[request?.mode ?? feedback.mode ?? ''] ?? 'Unknown',
          product: request ? request.product || 'Any product' : 'Unknown',
          turn: request?.turn ?? null,
          responseMs: request?.duration_ms ?? null,
        })),
      copiedAnswers: copied,
      copyRate: answered.length ? Math.min(copied / answered.length, 1) : null,
      estimatedCostUsd: cost,
      medianResponseMs: median(answered.map((r) => r.duration_ms).filter((x): x is number => x != null)),
      medianFirstWordMs: median(answered.map((r) => r.first_token_ms).filter((x): x is number => x != null)),
      daily: days.map((d) => ({ ...d, count: perDay.get(d.date) ?? 0 })),
      visits: {
        home: { views: homeViews.length, visitors: homeVisitors.size, daily: dailyCounts(homeViews) },
        assistant: { views: assistantViews.length, visitors: assistantVisitors.size, daily: dailyCounts(assistantViews) },
        visitToQuestion: assistantVisitors.size ? assistantVisitorsWhoAsked / assistantVisitors.size : null,
        assistantVisitorsWhoAsked,
        homeToAssistant: homeVisitors.size ? homeVisitorsWhoOpenedAssistant / homeVisitors.size : null,
        homeVisitorsWhoOpenedAssistant,
      },
      byMode: countBy(requests, (r) => r.mode ?? 'unknown', (k) => MODE_LABELS[k] ?? 'Unknown'),
      byProduct: countBy(requests, (r) => r.product ?? '', (k) => k || 'Any product'),
      byOutcome: countBy(requests, (r) => r.outcome ?? 'unknown', (k) => OUTCOME_LABELS[k] ?? 'Unknown'),
    },
  }
}
