import { Link } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { cn } from '../../utils/cn'
import { isAppOnlyMode } from '../../utils/nativeBridge'

export function EchoLogo({ compact = false, className, to, onClick }) {
  const resolvedTo = to !== undefined ? to : isAppOnlyMode() ? ROUTES.HOME : ROUTES.PUBLIC
  const ariaLabel = resolvedTo === ROUTES.HOME ? 'Echo home' : 'Echo public website'

  const inner = (
    <>
      <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-echo-primary via-echo-secondary to-echo-highlight p-[1px] shadow-lg shadow-echo-primary/20">
        <span className="flex h-full w-full items-center justify-center rounded-[11px] bg-echo-bg">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
            <path
              d="M5 12a7 7 0 0 1 14 0"
              stroke="url(#echo-mark-grad)"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M8.5 14v-3M12 16V9M15.5 15v-4"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <defs>
              <linearGradient
                id="echo-mark-grad"
                x1="5"
                y1="5"
                x2="19"
                y2="12"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="#7C3AED" />
                <stop offset="0.55" stopColor="#06B6D4" />
                <stop offset="1" stopColor="#FF6B6B" />
              </linearGradient>
            </defs>
          </svg>
        </span>
      </span>
      {!compact && (
        <span className="font-display text-lg font-bold tracking-tight text-echo-text">
          Echo
        </span>
      )}
    </>
  )

  if (!resolvedTo) {
    return <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>{inner}</div>
  }

  return (
    <Link
      to={resolvedTo}
      onClick={onClick}
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center gap-2.5 select-none rounded-xl transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-echo-primary/60',
        className,
      )}
    >
      {inner}
    </Link>
  )
}
