import { useId } from 'react'
import { motion } from 'framer-motion'
import { cn } from '../../utils/cn'

export function Tabs({ items, activeValue, onChange, className }) {
  const layoutGroupId = useId()

  return (
    <div
      role="tablist"
      className={cn(
        'inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-echo-border bg-echo-surface p-1',
        className,
      )}
    >
      {items.map((item) => {
        const isActive = item.value === activeValue
        return (
          <button
            key={item.value}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange(item.value)}
            className={cn(
              'relative shrink-0 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors cursor-pointer',
              isActive ? 'text-white' : 'text-echo-muted hover:text-echo-text',
            )}
          >
            {isActive && (
              <motion.span
                layoutId={`echo-tab-${layoutGroupId}`}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-echo-primary shadow-sm"
              />
            )}
            <span className="relative z-10">{item.label}</span>
          </button>
        )
      })}
    </div>
  )
}
