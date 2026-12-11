'use client'

import { useEffect, useRef } from 'react'
import { getClientId } from '@/lib/assistant/client-id'

// Records one anonymous visit per page load (shown on Dashboard > Assistant Usage).
export default function TrackPageView({ path }: { path: '/' | '/assistant' }) {
  const sent = useRef(false)

  useEffect(() => {
    if (sent.current) return
    sent.current = true
    fetch('/api/assistant/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'page_view', path, clientId: getClientId() }),
      keepalive: true,
    }).catch(() => {})
  }, [path])

  return null
}
