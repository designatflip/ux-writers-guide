import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { getSearchData } from '@/lib/search-data'
import CyclingWord from '@/components/CyclingWord'
import AssistantNavButton from '@/components/AssistantNavButton'
import HomeSearch from '@/components/HomeSearch'
import TrackPageView from '@/components/TrackPageView'

export const dynamic = 'force-dynamic'

function ComingSoon() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1.5 py-6 text-center">
      <p className="text-sm font-medium text-neutral-400">Coming soon</p>
      <p className="text-xs text-neutral-200">This section isn&apos;t published yet.</p>
    </div>
  )
}

export default async function Home() {
  const supabase = await createClient()

  const [searchData, { data: siteSettings }, { data: toolsData }] = await Promise.all([
    getSearchData(),
    supabase.from('site_settings').select('value').eq('key', 'section_visibility').single(),
    supabase.from('tools').select('id, name, slug, type').order('order_index', { ascending: true }),
  ])

  const { terms: termList, guidelines: guidelineList, pillars: pillarList, rules: ruleList, products: productList } = searchData

  const rawVis = (siteSettings as { value?: Record<string, boolean> } | null)?.value ?? {}
  const vis = {
    glossary:   rawVis.glossary   !== false,
    guidelines: rawVis.guidelines !== false,
    mechanics:  rawVis.mechanics  !== false,
    tone:       rawVis.tone       !== false,
    tools:      rawVis.tools      !== false,
  }

  const toolList = (toolsData ?? []) as { id: string; name: string; slug: string | null; type: string }[]
  const visibleTools = toolList.slice(0, 4)

  const visibleTerms = termList.slice(0, 6)
  const visibleRules = ruleList.slice(0, 3)

  return (
    <div className="min-h-screen" style={{ backgroundColor: '#f5f2eb' }}>
      <TrackPageView path="/" />

      {/* Header */}
      <header className="sticky top-0 z-10 border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-6 py-3">
          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <img src="/flip-logo.png" alt="Flip" className="h-8 w-8 rounded-full" />
            <span className="text-sm font-bold text-neutral-900">Flip Communication Hub</span>
          </Link>
          <div className="ml-auto flex items-center gap-6">
            <AssistantNavButton />
            <Link href="/entries" className="text-sm font-medium text-neutral-600 hover:text-neutral-900 transition-colors">Dashboard</Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-6 pb-10 pt-14">
        <h1 className="mb-5 text-4xl font-semibold leading-none tracking-tight sm:text-5xl md:text-7xl" style={{ color: '#222223' }}>
          Write like{' '}
          <CyclingWord />
        </h1>
        <p className="mb-8 text-lg leading-relaxed" style={{ color: '#747474', maxWidth: '38rem' }}>
          Everything you need to communicate clearly, on-brand, and consistently,
          so we always sound like Flip!
        </p>
        <HomeSearch terms={termList} guidelines={guidelineList} rules={ruleList} pillars={pillarList} products={productList} />

        <div className="mx-auto mt-4 flex max-w-2xl justify-center">
          <Link
            href="/assistant"
            className="inline-flex items-center gap-1.5 text-center text-sm font-medium text-flip-orange transition-colors hover:text-flip-orange-700 hover:underline"
          >
            Need to review, refine, or create copy that sounds like Flip? Try our Writing Assistant
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
          </Link>
        </div>
      </section>

      {/* Section cards */}
      <section className="mx-auto max-w-6xl px-6 pb-20">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-5">

          {/* Glossary — amber, col-span-3 */}
          <div className="flex flex-col overflow-hidden rounded-2xl shadow-sm md:col-span-3">
            <div
              className="relative overflow-hidden p-6 pb-10"
              style={{
                backgroundColor: '#FFB207',
                backgroundImage: 'repeating-linear-gradient(-45deg, transparent 0, transparent 14px, rgba(255,255,255,0.07) 14px, rgba(255,255,255,0.07) 15px)',
              }}
            >
              <div
                className="pointer-events-none absolute right-6 top-5 h-20 w-32 opacity-25"
                style={{
                  backgroundImage: 'radial-gradient(circle, white 1.5px, transparent 1.5px)',
                  backgroundSize: '14px 14px',
                }}
              />
              <div className="flex items-start justify-between">
                <h2 className="text-2xl font-semibold leading-tight text-white">
                  Word list<br />
                  <span className="font-light">& glossary</span>
                </h2>
                <Link href="/glossary" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20 text-white transition-colors hover:bg-white/30">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17L17 7M17 7H7M17 7v10"/></svg>
                </Link>
              </div>
              <p className="mt-3 text-sm text-white/70">Approved terms, preferred spellings, and definitions for every word we use.</p>
              <p className="mt-5 text-xs font-bold uppercase tracking-[0.15em] text-white/50">
                {termList.length} {termList.length === 1 ? 'term' : 'terms'}
              </p>
            </div>
            <div className="flex-1 bg-white p-5">
              {!vis.glossary ? <ComingSoon /> : termList.length === 0 ? (
                <p className="text-sm text-neutral-400">No terms yet — add the first one in the dashboard.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {visibleTerms.map((t) => (
                    <Link key={t.id} href="/glossary" className="rounded-full border border-neutral-200 bg-neutral-50 px-3.5 py-1.5 text-sm text-neutral-900 transition-colors hover:border-neutral-200">
                      {t.term_bahasa || t.term}
                    </Link>
                  ))}
                  {termList.length > 6 && (
                    <Link href="/glossary" className="rounded-full border border-dashed border-neutral-200 px-3.5 py-1.5 text-sm text-neutral-400 transition-colors hover:border-neutral-400">
                      +{termList.length - 6} more
                    </Link>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Tools — red, col-span-2 */}
          <div className="flex flex-col overflow-hidden rounded-2xl shadow-sm md:col-span-2">
            <div
              className="relative overflow-hidden p-6 pb-10"
              style={{
                backgroundColor: '#EE255C',
                backgroundImage: 'repeating-linear-gradient(-45deg, transparent 0, transparent 14px, rgba(255,255,255,0.07) 14px, rgba(255,255,255,0.07) 15px)',
              }}
            >
              <svg className="pointer-events-none absolute bottom-3 right-4 opacity-40" width="120" height="30" viewBox="0 0 120 30">
                <path d="M0 15 Q15 0 30 15 Q45 30 60 15 Q75 0 90 15 Q105 30 120 15" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round"/>
              </svg>
              <div className="flex items-start justify-between">
                <h2 className="text-2xl font-semibold leading-tight text-white">
                  Writing<br />
                  <span className="font-light">tools</span>
                </h2>
                <Link href="/tools" aria-label="View all tools" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20 text-white transition-colors hover:bg-white/30">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17L17 7M17 7H7M17 7v10"/></svg>
                </Link>
              </div>
              <p className="mt-3 text-sm text-white/70">Everything the team has built to put our guidelines into practice.</p>
              <p className="mt-5 text-xs font-bold uppercase tracking-[0.15em] text-white/50">
                {toolList.length} {toolList.length === 1 ? 'tool' : 'tools'}
              </p>
            </div>
            <div className="flex-1 bg-white p-5">
              {!vis.tools ? <ComingSoon /> : toolList.length === 0 ? (
                <p className="text-sm text-neutral-400">No tools yet — add the first one in the dashboard.</p>
              ) : (
                <ol className="flex flex-col gap-3">
                  {visibleTools.map((t, i) => (
                    <li key={t.id}>
                      <Link href={t.slug ? `/tools/${t.slug}` : '/tools'} className="flex items-baseline gap-3 text-sm hover:opacity-70">
                        <span className="shrink-0 text-xs font-bold tabular-nums" style={{ color: '#EE255C' }}>
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        <span className="min-w-0">
                          <span className="font-medium text-neutral-900">{t.name}</span>
                          <span className="ml-2 text-xs text-neutral-400">{t.type}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                  {toolList.length > 4 && (
                    <li>
                      <Link href="/tools" className="text-xs font-medium" style={{ color: '#EE255C' }}>
                        +{toolList.length - 4} more
                      </Link>
                    </li>
                  )}
                </ol>
              )}
            </div>
          </div>

          {/* Mechanics — blue, col-span-2 */}
          <div className="flex flex-col overflow-hidden rounded-2xl shadow-sm md:col-span-2">
            <div
              className="relative overflow-hidden p-6 pb-10"
              style={{
                backgroundColor: '#5786CC',
                backgroundImage: 'repeating-linear-gradient(-45deg, transparent 0, transparent 14px, rgba(255,255,255,0.07) 14px, rgba(255,255,255,0.07) 15px)',
              }}
            >
              <svg className="pointer-events-none absolute bottom-3 right-4 opacity-40" width="120" height="30" viewBox="0 0 120 30">
                <path d="M0 15 Q15 0 30 15 Q45 30 60 15 Q75 0 90 15 Q105 30 120 15" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round"/>
              </svg>
              <div className="flex items-start justify-between">
                <h2 className="text-2xl font-semibold leading-tight text-white">
                  Punctuation<br />
                  <span className="font-light">& mechanics</span>
                </h2>
                <Link href="/mechanics" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20 text-white transition-colors hover:bg-white/30">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17L17 7M17 7H7M17 7v10"/></svg>
                </Link>
              </div>
              <p className="mt-3 text-sm text-white/70">The technical rules that keep our writing polished across every channel.</p>
              <p className="mt-5 text-xs font-bold uppercase tracking-[0.15em] text-white/50">
                {ruleList.length} {ruleList.length === 1 ? 'rule' : 'rules'}
              </p>
            </div>
            <div className="flex-1 bg-white p-5">
              {!vis.mechanics ? <ComingSoon /> : ruleList.length === 0 ? (
                <p className="text-sm text-neutral-400">No rules yet — add the first one in the dashboard.</p>
              ) : (
                <ol className="flex flex-col gap-3">
                  {visibleRules.map((r, i) => (
                    <li key={r.id} className="flex items-baseline gap-3 text-sm">
                      <span className="shrink-0 text-xs font-bold tabular-nums" style={{ color: '#5786CC' }}>
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <span className="font-medium text-neutral-900">{r.rule}</span>
                    </li>
                  ))}
                  {ruleList.length > 3 && (
                    <li>
                      <Link href="/mechanics" className="text-xs font-medium" style={{ color: '#5786CC' }}>
                        +{ruleList.length - 3} more
                      </Link>
                    </li>
                  )}
                </ol>
              )}
            </div>
          </div>

          {/* Tone — lime green, col-span-3 */}
          <div className="flex flex-col overflow-hidden rounded-2xl shadow-sm md:col-span-3">
            <div
              className="relative overflow-hidden p-6 pb-10"
              style={{
                backgroundColor: '#00A68E',
                backgroundImage: 'repeating-linear-gradient(-45deg, transparent 0, transparent 14px, rgba(255,255,255,0.07) 14px, rgba(255,255,255,0.07) 15px)',
              }}
            >
              <svg className="pointer-events-none absolute bottom-2 right-4 opacity-40" width="140" height="44" viewBox="0 0 140 44">
                <polygon points="13,2 24,22 13,42 2,22" fill="none" stroke="white" strokeWidth="1.8"/>
                <polygon points="47,2 58,22 47,42 36,22" fill="none" stroke="white" strokeWidth="1.8"/>
                <polygon points="81,2 92,22 81,42 70,22" fill="none" stroke="white" strokeWidth="1.8"/>
                <polygon points="115,2 126,22 115,42 104,22" fill="none" stroke="white" strokeWidth="1.8"/>
              </svg>
              <div className="flex items-start justify-between">
                <h2 className="text-2xl font-semibold leading-tight text-white">
                  Tone of voice<br />
                  <span className="font-light">pillars</span>
                </h2>
                <Link href="/tone" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20 text-white transition-colors hover:bg-white/30">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17L17 7M17 7H7M17 7v10"/></svg>
                </Link>
              </div>
              <p className="mt-3 text-sm text-white/70">Our personality on the page — how we sound in everything we write.</p>
              <p className="mt-5 text-xs font-bold uppercase tracking-[0.15em] text-white/50">
                {productList.length} {productList.length === 1 ? 'product' : 'products'}
              </p>
            </div>
            <div className="flex-1 bg-white p-5">
              {!vis.tone ? <ComingSoon /> : productList.length === 0 ? (
                <p className="text-sm text-neutral-400">No products yet — add the first one in the dashboard.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {productList.map((p, i) => {
                    const pillColors = [
                      'bg-golden-100 text-golden-900 ring-1 ring-inset ring-golden/20',
                      'bg-crimson-100 text-crimson-900 ring-1 ring-inset ring-crimson/20',
                      'bg-sapphire-100 text-sapphire-900 ring-1 ring-inset ring-sapphire/20',
                      'bg-jade-100 text-jade-900 ring-1 ring-inset ring-jade/20',
                      'bg-mauve-100 text-mauve-900 ring-1 ring-inset ring-mauve/20',
                    ]
                    return (
                      <Link
                        key={p.id}
                        href={`/tone/${p.slug}`}
                        className={`rounded-full px-4 py-1.5 text-sm font-medium transition-opacity hover:opacity-80 ${pillColors[i % pillColors.length]}`}
                      >
                        {p.name}
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

        </div>
      </section>
    </div>
  )
}
