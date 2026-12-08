import { forwardRef } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '../../utils/cn'

const VARIANT_CLASSES = {
  primary:
    'bg-echo-primary text-white hover:bg-echo-primary/90 shadow-lg shadow-echo-primary/25',
  secondary:
    'bg-echo-secondary/15 text-echo-secondary border border-echo-secondary/30 hover:bg-echo-secondary/25',
  ghost: 'bg-transparent text-echo-muted hover:text-echo-text hover:bg-[var(--echo-hover)]',
  outline:
    'bg-echo-surface/80 text-echo-text border border-echo-border hover:border-echo-text/20 hover:bg-echo-surface',
  highlight:
    'bg-echo-highlight text-white hover:bg-echo-highlight/90 shadow-lg shadow-echo-highlight/20',
}

const SIZE_CLASSES = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-11 px-5 text-sm gap-2',
  icon: 'h-10 w-10 justify-center',
}

const DEFAULT_RADIUS_CLASSES = {
  sm: 'rounded-lg',
  md: 'rounded-xl',
  lg: 'rounded-xl',
  icon: 'rounded-xl',
}

export const Button = forwardRef(
  (
    {
      variant = 'primary',
      size = 'md',
      isLoading = false,
      leftIcon,
      children,
      className,
      disabled,
      type = 'button',
      ...props
    },
    ref,
  ) => {
    const hasCustomRadius = typeof className === 'string' && /\brounded-/.test(className)

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isLoading}
        className={cn(
          'inline-flex items-center justify-center font-medium transition-all duration-150',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-echo-primary focus-visible:ring-offset-2 focus-visible:ring-offset-echo-bg',
          'disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          !hasCustomRadius && DEFAULT_RADIUS_CLASSES[size],
          className,
        )}
        {...props}
      >
        {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : leftIcon}
        {children}
      </button>
    )
  },
)

Button.displayName = 'Button'
