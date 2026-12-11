import { createClient } from '@/lib/supabase/server'
import { getSectionVisibility } from '@/lib/site-settings'
import { getProductsList } from '@/lib/api/queries'
import AssistantChat from '@/components/assistant/AssistantChat'
import TrackPageView from '@/components/TrackPageView'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Writing Assistant — Flip Communication Hub' }

export default async function AssistantPage() {
  const [vis, supabase] = await Promise.all([getSectionVisibility(), createClient()])

  if (!vis.assistant) {
    return (
      <div>
        <div className="mb-8">
          <h1 className="mb-1 text-3xl font-bold text-neutral-900">Writing Assistant</h1>
          <p className="text-neutral-600">Ask about our writing guidelines, refine your copy, or generate new copy.</p>
        </div>
        <div className="rounded-xl border border-dashed border-neutral-200 py-24 text-center">
          <p className="text-base font-semibold text-neutral-200">Coming soon</p>
          <p className="mt-1 text-sm text-neutral-400">This section isn&apos;t published yet.</p>
        </div>
      </div>
    )
  }

  const { data: products } = vis.tone ? await getProductsList(supabase) : { data: null }

  return (
    <>
      <h1 className="sr-only">Writing Assistant</h1>
      <TrackPageView path="/assistant" />
      <AssistantChat
        products={(products ?? []).map((p) => ({ name: p.name, slug: p.slug, description: p.description ?? null }))}
      />
    </>
  )
}
