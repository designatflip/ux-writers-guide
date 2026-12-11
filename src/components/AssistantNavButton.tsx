import Link from 'next/link'

// Primary nav action, styled as a filled pill so it stands out from the
// plain "Dashboard" text link beside it.
export default function AssistantNavButton({ className = '', onClick }: { className?: string; onClick?: () => void }) {
  return (
    <Link
      href="/assistant"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full bg-flip-orange px-4 py-1.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-flip-orange-700 ${className}`}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2l2.1 6.4L20.5 10.5l-6.4 2.1L12 19l-2.1-6.4L3.5 10.5l6.4-2.1L12 2z" />
        <path d="M19 15l.9 2.6 2.6.9-2.6.9L19 22l-.9-2.6-2.6-.9 2.6-.9L19 15z" />
      </svg>
      Assistant
    </Link>
  )
}
