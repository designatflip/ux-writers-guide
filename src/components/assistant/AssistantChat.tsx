'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { getClientId } from '@/lib/assistant/client-id'

// Internal keys match the API (`/api/assistant`); labels are what users see.
type Mode = 'ask' | 'review' | 'generate'
type Turn = {
  role: 'user' | 'assistant'
  content: string
  mode?: Mode
  stopped?: boolean
  // Assistant turns only: links feedback/copy events to the logged request.
  requestId?: string
  rating?: 1 | -1
}


type Product = { name: string; slug: string; description: string | null }

const MODES: { key: Mode; label: string; placeholder: string }[] = [
  { key: 'ask', label: 'Chat', placeholder: 'Ask anything about Flip\'s writing: a term, a rule, our tone…' },
  { key: 'review', label: 'Refine', placeholder: 'Paste your copy and I\'ll check it against our guidelines…' },
  { key: 'generate', label: 'Generate', placeholder: 'Describe the screen or moment, and I\'ll write the copy…' },
]

const modeLabel = (m?: Mode) => MODES.find((x) => x.key === m)?.label

function CopyButton({ text, onCopy }: { text: string; onCopy?: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text)
        onCopy?.()
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
      className="text-xs text-neutral-400 transition-colors hover:text-neutral-900"
    >
      {copied ? 'Copied ✓' : 'Copy'}
    </button>
  )
}

function StoppedNote({ full = false }: { full?: boolean }) {
  return (
    <span role="status" className="inline-flex items-center gap-1.5 text-xs text-neutral-500">
      <span className="h-2 w-2 rounded-sm bg-neutral-400" aria-hidden="true" />
      {full ? 'You stopped this reply before it started.' : 'You stopped this reply.'}
    </span>
  )
}

// Refine replies open with a ```before block and an ```after block (see the
// review prompt). They render as a before/after comparison; the rest of the
// reply stays markdown. Works on partial text while the reply streams.
type Segment = { kind: 'md'; text: string } | { kind: 'compare'; before: string; after: string | null }

function readFence(s: string): { body: string; rest: string | null } {
  const end = s.search(/\n```/)
  if (end === -1) return { body: s.replace(/\n`{1,2}$/, ''), rest: null }
  return { body: s.slice(0, end), rest: s.slice(end + 4).replace(/^[^\S\n]*\n?/, '') }
}

function splitCompare(content: string): Segment[] {
  const open = /```before[^\S\n]*\n/.exec(content)
  if (!open) return [{ kind: 'md', text: content }]
  const segments: Segment[] = []
  const head = content.slice(0, open.index)
  if (head.trim()) segments.push({ kind: 'md', text: head })
  const before = readFence(content.slice(open.index + open[0].length))
  if (before.rest === null) return [...segments, { kind: 'compare', before: before.body, after: null }]
  const afterOpen = /^\s*```after[^\S\n]*\n/.exec(before.rest)
  if (!afterOpen) {
    // Still streaming the opening fence of the after block?
    const pending = before.rest.trim()
    if ('```after'.startsWith(pending)) return [...segments, { kind: 'compare', before: before.body, after: null }]
    return [...segments, { kind: 'compare', before: before.body, after: null }, { kind: 'md', text: before.rest }]
  }
  const after = readFence(before.rest.slice(afterOpen[0].length))
  segments.push({ kind: 'compare', before: before.body, after: after.body })
  if (after.rest?.trim()) segments.push({ kind: 'md', text: after.rest })
  return segments
}

function Compare({ before, after, onCopy }: { before: string; after: string | null; onCopy: () => void }) {
  return (
    <div className="not-prose mb-4 grid gap-3 md:grid-cols-2">
      <div className="rounded-xl border border-neutral-200 bg-white/60 p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Before</p>
        <p className="whitespace-pre-wrap text-sm text-neutral-600">{before}</p>
      </div>
      <div className="rounded-xl border border-jade-200 bg-jade-100 p-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wide text-jade-700">After</p>
          {after !== null && <CopyButton text={after} onCopy={onCopy} />}
        </div>
        {after === null ? (
          <p className="animate-pulse text-sm text-neutral-400">Refining…</p>
        ) : (
          <p className="whitespace-pre-wrap text-sm font-medium text-neutral-900">{after}</p>
        )}
      </div>
    </div>
  )
}

function ReplyBody({ content, onCopy }: { content: string; onCopy: () => void }) {
  return (
    <div className="prose prose-sm prose-slate max-w-none">
      {splitCompare(content).map((seg, i) =>
        seg.kind === 'md' ? (
          <ReactMarkdown key={i}>{seg.text}</ReactMarkdown>
        ) : (
          <Compare key={i} before={seg.before} after={seg.after} onCopy={onCopy} />
        )
      )}
    </div>
  )
}

function FeedbackButtons({ rating, onRate }: { rating?: 1 | -1; onRate: (rating: 1 | -1) => void }) {
  const base = 'flex h-6 w-6 items-center justify-center rounded-md transition-colors'
  return (
    <span className="flex items-center gap-0.5" role="group" aria-label="Was this answer helpful?">
      <button
        type="button"
        onClick={() => onRate(1)}
        aria-label="Helpful"
        aria-pressed={rating === 1}
        title="Helpful"
        className={`${base} ${rating === 1 ? 'bg-jade/10 text-jade' : 'text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900'}`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill={rating === 1 ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M7 10v12M15 5.88L14 10h5.83a2 2 0 011.92 2.56l-2.33 8A2 2 0 0117.5 22H4a2 2 0 01-2-2v-8a2 2 0 012-2h2.76a2 2 0 001.79-1.11L12 2a3.13 3.13 0 013 3.88z" />
        </svg>
      </button>
      <button
        type="button"
        onClick={() => onRate(-1)}
        aria-label="Not helpful"
        aria-pressed={rating === -1}
        title="Not helpful"
        className={`${base} ${rating === -1 ? 'bg-crimson/10 text-crimson' : 'text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900'}`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill={rating === -1 ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M17 14V2M9 18.12L10 14H4.17a2 2 0 01-1.92-2.56l2.33-8A2 2 0 016.5 2H20a2 2 0 012 2v8a2 2 0 01-2 2h-2.76a2 2 0 00-1.79 1.11L12 22a3.13 3.13 0 01-3-3.88z" />
        </svg>
      </button>
    </span>
  )
}

function Check() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6L9 17l-5-5" />
    </svg>
  )
}

function ProductPicker({
  products,
  value,
  onChange,
  openUpward,
}: {
  products: Product[]
  value: string
  onChange: (slug: string) => void
  openUpward: boolean
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const selected = products.find((p) => p.slug === value)

  useEffect(() => {
    if (!open) return
    function onClick(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const options = [
    { slug: '', name: 'Any product', description: 'I\'ll pick the best fit for your request.' },
    ...products,
  ]

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Choose a product to match its tone of voice"
        className={`flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors ${
          selected
            ? 'border-flip-orange-200 bg-flip-orange-100 text-neutral-900'
            : 'border-neutral-200 text-neutral-600 hover:border-neutral-300 hover:text-neutral-900'
        }`}
      >
        <span className="shrink-0 text-neutral-400">Writing for:</span>
        <span className="truncate font-medium">{selected?.name ?? 'Any product'}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          className={`absolute left-0 z-20 w-80 max-w-[calc(100vw-3rem)] rounded-xl border border-neutral-200 bg-white p-2 shadow-lg ${
            openUpward ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          <div className="px-2 pb-2 pt-1">
            <p className="text-sm font-semibold text-neutral-900">Which product is this copy for?</p>
            <p className="text-xs text-neutral-500">I&apos;ll match that product&apos;s tone of voice.</p>
          </div>
          <ul role="listbox" aria-label="Product" className="max-h-72 overflow-y-auto">
            {options.map((p) => {
              const isSelected = p.slug === value
              return (
                <li key={p.slug || 'any'} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(p.slug)
                      setOpen(false)
                    }}
                    className={`flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-neutral-50 ${
                      isSelected ? 'bg-neutral-50' : ''
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-neutral-900">{p.name}</span>
                      {p.description && (
                        <span className="line-clamp-2 block text-xs text-neutral-500">{p.description}</span>
                      )}
                    </span>
                    <span className={`mt-0.5 shrink-0 text-flip-orange ${isSelected ? '' : 'invisible'}`}>
                      <Check />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}

export default function AssistantChat({ products }: { products: Product[] }) {
  const [mode, setMode] = useState<Mode>('ask')
  const [product, setProduct] = useState('')
  const [input, setInput] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const clientIdRef = useRef<string | null>(null)
  const conversationIdRef = useRef<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const current = MODES.find((m) => m.key === mode)!
  const started = turns.length > 0

  useEffect(() => {
    if (started) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [turns, started])

  useEffect(() => {
    clientIdRef.current = getClientId()
  }, [])

  function track(type: 'feedback' | 'copy', turn: Turn, rating?: 1 | -1) {
    if (!turn.requestId) return
    fetch('/api/assistant/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type,
        requestId: turn.requestId,
        clientId: clientIdRef.current,
        conversationId: conversationIdRef.current,
        mode: turn.mode,
        rating,
      }),
      keepalive: true,
    }).catch(() => {})
  }

  function rate(index: number, rating: 1 | -1) {
    const turn = turns[index]
    if (!turn || turn.rating === rating) return
    setTurns((t) => t.map((x, i) => (i === index ? { ...x, rating } : x)))
    track('feedback', turn, rating)
  }

  // Grow the text box with its content, up to a cap.
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`
  }, [input])

  async function send(text: string) {
    const content = text.trim()
    if (!content || loading) return

    const history: Turn[] = [...turns, { role: 'user', content, mode }]
    setTurns([...history, { role: 'assistant', content: '', mode }])
    conversationIdRef.current ??= crypto.randomUUID()
    setInput('')
    setError('')
    setLoading(true)

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          product: products.find((p) => p.slug === product)?.name ?? null,
          messages: history.map(({ role, content }) => ({ role, content })),
          clientId: clientIdRef.current,
          conversationId: conversationIdRef.current,
        }),
        signal: controller.signal,
      })

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null)
        throw new Error(data?.message ?? 'Something went wrong. Try again.')
      }

      const requestId = res.headers.get('X-Request-Id') ?? undefined
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let answer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        answer += decoder.decode(value, { stream: true })
        setTurns([...history, { role: 'assistant', content: answer, mode, requestId }])
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        // Keep whatever streamed so far and mark the reply as stopped, so the
        // user can see the stop worked.
        setTurns((t) => {
          const last = t[t.length - 1]
          return last?.role === 'assistant' ? [...t.slice(0, -1), { ...last, stopped: true }] : t
        })
      } else {
        setTurns(history.slice(0, -1))
        setInput(content)
        setError((err as Error).message)
      }
    } finally {
      setLoading(false)
      abortRef.current = null
    }
  }

  function reset() {
    abortRef.current?.abort()
    setTurns([])
    setError('')
    conversationIdRef.current = null
    inputRef.current?.focus()
  }

  const composer = (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(input)
        }}
        className="rounded-2xl border border-neutral-200 bg-white p-3 shadow-sm transition-shadow focus-within:border-neutral-300 focus-within:shadow-md"
      >
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              send(input)
            }
          }}
          rows={started ? 1 : 2}
          maxLength={8000}
          autoFocus
          placeholder={current.placeholder}
          aria-label={current.placeholder}
          className="block w-full resize-none bg-transparent px-2 py-1.5 text-base text-neutral-900 placeholder:text-neutral-400 focus:outline-none"
        />

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Mode" className="flex rounded-full bg-neutral-50 p-0.5">
            {MODES.map((m) => (
              <button
                key={m.key}
                type="button"
                role="tab"
                aria-selected={mode === m.key}
                onClick={() => {
                  setMode(m.key)
                  inputRef.current?.focus()
                }}
                className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                  mode === m.key ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500 hover:text-neutral-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {products.length > 0 && (
            <ProductPicker products={products} value={product} onChange={setProduct} openUpward={started} />
          )}

          <div className="ml-auto">
            {loading ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                aria-label="Stop generating"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-900 text-white transition-colors hover:bg-neutral-700"
              >
                <span className="h-3 w-3 rounded-sm bg-white" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Send"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-flip-orange text-white transition-colors hover:bg-flip-orange-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 19V5M5 12l7-7 7 7" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </form>
      {error && <p className="mt-2 px-2 text-sm text-crimson-700">{error}</p>}
      <p className="mt-2 text-center text-xs text-neutral-400">
        AI can make mistakes. Check important copy with the UX writing team. Don&apos;t paste personal or customer data.
      </p>
    </div>
  )

  if (!started) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-14rem)] max-w-3xl flex-col justify-center">
        <div className="mb-8 text-center">
          <p className="text-3xl font-bold text-neutral-900 sm:text-4xl">
            Hai! What are we{' '}
            <span
              style={{
                textDecoration: 'underline',
                textDecorationColor: '#FFB207',
                textDecorationThickness: '6px',
                textUnderlineOffset: '8px',
              }}
            >
              writing
            </span>{' '}
            today?
          </p>
          <p className="mt-4 text-neutral-500">I know Flip&apos;s glossary, mechanics, and tone of voice by heart.</p>
        </div>
        {composer}
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex justify-end">
        <button
          type="button"
          onClick={reset}
          className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-neutral-600 transition-colors hover:bg-white hover:text-neutral-900"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          New chat
        </button>
      </div>

      <div className="flex flex-col gap-6 pb-6">
        {turns.map((t, i) =>
          t.role === 'user' ? (
            <div key={i} className="ml-auto max-w-[85%] rounded-2xl bg-flip-orange-100 px-4 py-2.5">
              {t.mode && (
                <p className="mb-0.5 text-xs font-semibold uppercase tracking-wide text-flip-orange-700">{modeLabel(t.mode)}</p>
              )}
              <p className="whitespace-pre-wrap text-sm text-neutral-900">{t.content}</p>
            </div>
          ) : (
            <div key={i} className="max-w-full">
              {t.content ? (
                <>
                  <ReplyBody content={t.content} onCopy={() => track('copy', t)} />
                  {!(loading && i === turns.length - 1) && (
                    <div className="mt-1 flex items-center gap-3">
                      <CopyButton text={t.content} onCopy={() => track('copy', t)} />
                      {t.requestId && !t.stopped && <FeedbackButtons rating={t.rating} onRate={(r) => rate(i, r)} />}
                      {t.stopped && <StoppedNote />}
                    </div>
                  )}
                </>
              ) : t.stopped ? (
                <StoppedNote full />
              ) : (
                <p className="animate-pulse text-sm text-neutral-400">Checking the guidelines…</p>
              )}
            </div>
          )
        )}
        <div ref={endRef} />
      </div>

      <div className="sticky bottom-0 -mx-2 px-2 pb-4 pt-2" style={{ backgroundColor: '#f5f2eb' }}>
        {composer}
      </div>
    </div>
  )
}
