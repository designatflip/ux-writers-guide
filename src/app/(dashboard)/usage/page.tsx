import Link from 'next/link'
import { getUsageSummary, RANGES, type Count, type DailyPoint, type RangeDays, type UsageSummary } from '@/lib/assistant/usage'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Usage — Flip Communication Hub' }

const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)}%`)
const secs = (ms: number | null) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)}s`)
const usd = (v: number) => (v < 0.01 && v > 0 ? '< $0.01' : `$${v.toFixed(2)}`)

// Visits (every page load) and unique people (one per browser), side by side.
function VisitsTile({ label, views, visitors }: { label: string; views: number; visitors: number }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4">
      <p className="text-xs font-medium text-neutral-500">{label}</p>
      <div className="mt-1 flex gap-6">
        <div title="Every page load, including refreshes and repeat visits">
          <p className="text-2xl font-bold tabular-nums text-neutral-900">{views}</p>
          <p className="text-xs text-neutral-400">{views === 1 ? 'visit' : 'visits'}</p>
        </div>
        <div title="Counted once per browser (approximate)">
          <p className="text-2xl font-bold tabular-nums text-neutral-900">{visitors}</p>
          <p className="text-xs text-neutral-400">unique {visitors === 1 ? 'person' : 'people'}</p>
        </div>
      </div>
    </div>
  )
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4">
      <p className="text-xs font-medium text-neutral-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-neutral-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-neutral-400">{hint}</p>}
    </div>
  )
}

function DailyChart({
  daily,
  title = 'Requests per day',
  unit = ['request', 'requests'],
  scaleMax,
}: {
  daily: DailyPoint[]
  title?: string
  unit?: [string, string]
  // Shared y-scale for side-by-side charts, so they compare honestly.
  scaleMax?: number
}) {
  const peak = Math.max(0, ...daily.map((d) => d.count))
  const max = Math.max(1, scaleMax ?? peak)
  const showEvery = daily.length > 31 ? 14 : daily.length > 7 ? 5 : 1
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-5">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-neutral-900">{title}</h2>
        <p className="text-xs text-neutral-400">Peak: {peak}</p>
      </div>
      <div className="relative">
        {/* Recessive gridline at the peak */}
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-neutral-100" />
        <div className="flex h-40 items-end gap-0.5 border-b border-neutral-200" role="list" aria-label={title}>
          {daily.map((d) => (
            <div
              key={d.date}
              role="listitem"
              tabIndex={0}
              aria-label={`${d.label}: ${d.count} ${d.count === 1 ? unit[0] : unit[1]}`}
              className="group relative flex h-full flex-1 items-end focus:outline-none"
            >
              <div
                className="w-full rounded-t bg-flip-orange transition-opacity group-hover:opacity-80 group-focus-visible:opacity-80"
                style={{ height: d.count ? `${Math.max((d.count / max) * 100, 2)}%` : '0' }}
              />
              <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-neutral-900 px-2 py-1 text-xs text-white shadow group-hover:block group-focus-visible:block">
                {d.label}: <span className="font-semibold tabular-nums">{d.count}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex gap-0.5">
          {daily.map((d, i) => (
            <div key={d.date} className="flex-1 text-center text-[10px] text-neutral-400">
              {i % showEvery === 0 || i === daily.length - 1 ? d.label : ''}
            </div>
          ))}
        </div>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-xs text-neutral-500 hover:text-neutral-900">View as table</summary>
        <table className="mt-2 w-full text-xs">
          <tbody>
            {daily.map((d) => (
              <tr key={d.date} className="border-b border-neutral-50 last:border-0">
                <td className="py-1 text-neutral-600">{d.label}</td>
                <td className="py-1 text-right tabular-nums text-neutral-900">{d.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}

function Breakdown({ title, items, total }: { title: string; items: Count[]; total: number }) {
  const max = Math.max(1, ...items.map((i) => i.count))
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-5">
      <h2 className="mb-3 text-sm font-semibold text-neutral-900">{title}</h2>
      {items.length === 0 ? (
        <p className="text-sm text-neutral-400">No data yet.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {items.map((item) => (
            <li key={item.key}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate text-neutral-900">{item.label}</span>
                <span className="shrink-0 tabular-nums text-neutral-600">
                  {item.count} <span className="text-neutral-400">· {total ? Math.round((item.count / total) * 100) : 0}%</span>
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-neutral-100">
                <div className="h-1.5 rounded-full bg-flip-orange" style={{ width: `${(item.count / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default async function UsagePage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range } = await searchParams
  const rangeDays = (RANGES.find((r) => String(r) === range) ?? 30) as RangeDays
  const result = await getUsageSummary(rangeDays)

  return (
    <div className="max-w-5xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900">Usage</h1>
          <p className="text-sm text-neutral-600">
            Visits to the homepage and the Writing Assistant, and how people use it. Anonymous: no names, and nothing people type is stored.
          </p>
        </div>
        <div className="flex rounded-lg border border-neutral-200 bg-white p-0.5" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <Link
              key={r}
              href={`/usage?range=${r}`}
              aria-current={r === rangeDays ? 'true' : undefined}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                r === rangeDays ? 'bg-flip-orange-100 text-flip-orange-700' : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Last {r} days
            </Link>
          ))}
        </div>
      </div>

      {!result.ok ? (
        <div className="rounded-xl border border-dashed border-neutral-200 bg-white p-8 text-center">
          {result.reason === 'not_set_up' ? (
            <>
              <p className="font-semibold text-neutral-900">Usage tracking isn&apos;t set up yet</p>
              <p className="mt-1 text-sm text-neutral-600">
                Run <code className="rounded bg-neutral-100 px-1">supabase/migrations/20261211_assistant_events.sql</code> in the Supabase SQL Editor, then refresh this page.
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold text-neutral-900">Couldn&apos;t load usage data</p>
              <p className="mt-1 text-sm text-neutral-600">{result.message}</p>
            </>
          )}
        </div>
      ) : (
        <UsageBody s={result.summary} />
      )}
    </div>
  )
}

const whenFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

function UnhelpfulSection({ s }: { s: UsageSummary }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-5">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-neutral-900">Rated unhelpful</h2>
        <p className="text-sm tabular-nums text-neutral-600">
          {s.unhelpful} {s.unhelpful === 1 ? 'answer' : 'answers'}
          {s.rated > 0 && <span className="text-neutral-400"> · {Math.round((s.unhelpful / s.rated) * 100)}% of rated</span>}
        </p>
      </div>
      <p className="mb-4 text-xs text-neutral-500">
        Questions aren&apos;t stored, so this shows where unhelpful answers happen, not what was asked. To dig into one, ask the team to share examples.
      </p>

      {s.unhelpful === 0 ? (
        <p className="text-sm text-neutral-400">No answers rated unhelpful in this period.</p>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <MiniBars title="By mode" items={s.unhelpfulByMode} total={s.unhelpful} />
          <MiniBars title="By product" items={s.unhelpfulByProduct} total={s.unhelpful} />
          <div>
            <h3 className="mb-2 text-xs font-medium text-neutral-500">Most recent</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-neutral-400">
                  <th className="pb-1 font-normal">When</th>
                  <th className="pb-1 font-normal">Mode</th>
                  <th className="pb-1 font-normal">Product</th>
                  <th className="pb-1 text-right font-normal">Q#</th>
                </tr>
              </thead>
              <tbody>
                {s.recentUnhelpful.map((u, i) => (
                  <tr key={i} className="border-t border-neutral-50">
                    <td className="py-1 pr-2 text-neutral-600">{whenFormat.format(new Date(u.at))}</td>
                    <td className="py-1 pr-2 text-neutral-900">{u.mode}</td>
                    <td className="max-w-[8rem] truncate py-1 pr-2 text-neutral-900" title={u.product}>{u.product}</td>
                    <td className="py-1 text-right tabular-nums text-neutral-600" title="Which question in the conversation">{u.turn ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

function MiniBars({ title, items, total }: { title: string; items: Count[]; total: number }) {
  const max = Math.max(1, ...items.map((i) => i.count))
  return (
    <div>
      <h3 className="mb-2 text-xs font-medium text-neutral-500">{title}</h3>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.key}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate text-neutral-900">{item.label}</span>
              <span className="shrink-0 tabular-nums text-neutral-600">
                {item.count} <span className="text-neutral-400">· {Math.round((item.count / total) * 100)}%</span>
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-neutral-100">
              <div className="h-1.5 rounded-full bg-crimson" style={{ width: `${(item.count / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-2 text-xs font-semibold uppercase tracking-wider text-neutral-400">{children}</h2>
}

function UsageBody({ s }: { s: UsageSummary }) {
  const v = s.visits
  const visitScale = Math.max(1, ...v.home.daily.map((d) => d.count), ...v.assistant.daily.map((d) => d.count))
  return (
    <div className="flex flex-col gap-4">
      <SectionHeading>Visits</SectionHeading>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <VisitsTile label="Homepage" views={v.home.views} visitors={v.home.visitors} />
        <VisitsTile label="Assistant page" views={v.assistant.views} visitors={v.assistant.visitors} />
        <Tile
          label="Visitors who asked something"
          value={pct(v.visitToQuestion)}
          hint={`${v.assistantVisitorsWhoAsked} of ${v.assistant.visitors} assistant visitors`}
        />
        <Tile
          label="Homepage → assistant"
          value={pct(v.homeToAssistant)}
          hint={`${v.homeVisitorsWhoOpenedAssistant} of ${v.home.visitors} homepage visitors opened it`}
        />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <DailyChart daily={v.home.daily} title="Homepage visits per day" unit={['visit', 'visits']} scaleMax={visitScale} />
        <DailyChart daily={v.assistant.daily} title="Assistant page visits per day" unit={['visit', 'visits']} scaleMax={visitScale} />
      </div>

      <SectionHeading>Assistant</SectionHeading>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Requests" value={String(s.requests)} hint={`${s.answered} answered`} />
        <Tile label="People (approx.)" value={String(s.uniqueUsers)} hint={`${s.returningUsers} came back on another day`} />
        <Tile label="Conversations" value={String(s.conversations)} hint={s.questionsPerConversation ? `${s.questionsPerConversation.toFixed(1)} questions each on average` : undefined} />
        <Tile label="Estimated cost" value={usd(s.estimatedCostUsd)} hint="At list prices for the model each request used" />
        <Tile label="Rated helpful" value={pct(s.helpfulRate)} hint={`${s.helpful} 👍 · ${s.unhelpful} 👎`} />
        <Tile label="Answers copied" value={pct(s.copyRate)} hint={`${s.copiedAnswers} of ${s.answered} answers`} />
        <Tile label="Median response time" value={secs(s.medianResponseMs)} hint="Full answer" />
        <Tile label="Median time to first word" value={secs(s.medianFirstWordMs)} />
      </div>

      <DailyChart daily={s.daily} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Breakdown title="By mode" items={s.byMode} total={s.requests} />
        <Breakdown title="By product" items={s.byProduct} total={s.requests} />
        <Breakdown title="Outcome" items={s.byOutcome} total={s.requests} />
      </div>

      <UnhelpfulSection s={s} />

      <p className="text-xs text-neutral-400">
        People are counted by an anonymous ID stored in their browser, so someone using two devices counts twice, and clearing the browser resets it. Days use Jakarta time.
      </p>
    </div>
  )
}
