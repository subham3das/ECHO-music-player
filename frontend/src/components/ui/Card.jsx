import { cn } from '../../utils/cn'

const CARD_VARIANTS = {
  surface: 'bg-echo-surface border border-echo-border',
  glass: 'echo-glass',
  elevated: 'bg-echo-surface-elevated border border-echo-border shadow-xl shadow-black/10 dark:shadow-black/30',
}

export function Card({
  variant = 'surface',
  interactive = false,
  className,
  children,
  ...props
}) {
  return (
    <div
      className={cn(
        'rounded-2xl p-5 transition-colors duration-150',
        CARD_VARIANTS[variant],
        interactive && 'hover:border-echo-text/20 hover:bg-echo-surface-elevated/80',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}
