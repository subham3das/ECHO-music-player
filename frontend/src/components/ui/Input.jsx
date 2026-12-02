import { forwardRef, useId } from 'react'
import { cn } from '../../utils/cn'

export const Input = forwardRef(
  ({ label, error, hint, leftIcon, className, id, ...props }, ref) => {
    const generatedId = useId()
    const inputId = id ?? generatedId

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-medium uppercase tracking-wider text-echo-muted"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <span className="pointer-events-none absolute left-3 text-echo-muted">
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            aria-invalid={Boolean(error)}
            className={cn(
              'h-10 w-full rounded-xl bg-echo-surface border border-echo-border px-3.5 text-sm text-echo-text placeholder:text-echo-muted/70',
              'transition-colors focus:outline-none focus:border-echo-primary focus:ring-2 focus:ring-echo-primary/25',
              'disabled:cursor-not-allowed disabled:opacity-50',
              Boolean(leftIcon) && 'pl-10',
              Boolean(error) &&
                'border-echo-highlight focus:border-echo-highlight focus:ring-echo-highlight/25',
              className,
            )}
            {...props}
          />
        </div>
        {error ? (
          <p className="text-xs text-echo-highlight">{error}</p>
        ) : hint ? (
          <p className="text-xs text-echo-muted">{hint}</p>
        ) : null}
      </div>
    )
  },
)

Input.displayName = 'Input'
