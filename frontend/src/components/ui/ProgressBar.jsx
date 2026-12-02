import { cn } from '../../utils/cn'

const PROGRESS_COLORS = {
  primary: 'bg-echo-primary',
  secondary: 'bg-echo-secondary',
  highlight: 'bg-echo-highlight',
}

export function ProgressBar({
  value,
  max = 100,
  color = 'primary',
  size = 'md',
  showLabel = false,
  className,
}) {
  const clamped = Math.min(100, Math.max(0, max > 0 ? (value / max) * 100 : 0))

  return (
    <div className={cn('w-full space-y-1', className)}>
      <div
        role="progressbar"
        aria-valuenow={Math.round(clamped)}
        aria-valuemin={0}
        aria-valuemax={100}
        className={cn(
          'w-full overflow-hidden rounded-full bg-white/10',
          size === 'sm' ? 'h-1.5' : 'h-2.5',
        )}
      >
        <div
          style={{ width: `${clamped}%` }}
          className={cn(
            'h-full rounded-full transition-all duration-300 ease-out',
            PROGRESS_COLORS[color],
          )}
        />
      </div>
      {showLabel && (
        <p className="text-right text-xs text-echo-muted">{Math.round(clamped)}%</p>
      )}
    </div>
  )
}
