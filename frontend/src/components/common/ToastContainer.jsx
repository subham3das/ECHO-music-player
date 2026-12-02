import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { useToastStore } from '../../store/useToastStore'
import { cn } from '../../utils/cn'

const VARIANT_STYLES = {
  info: { icon: Info, accent: 'text-echo-secondary' },
  success: { icon: CheckCircle2, accent: 'text-emerald-400' },
  warning: { icon: AlertTriangle, accent: 'text-amber-400' },
  error: { icon: AlertCircle, accent: 'text-echo-highlight' },
}

export function ToastContainer() {
  const toasts = useToastStore((state) => state.toasts)
  const dismissToast = useToastStore((state) => state.dismissToast)

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 top-4 z-50 flex flex-col gap-2.5 sm:left-auto sm:right-4 sm:w-full sm:max-w-sm"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const { icon: Icon, accent } = VARIANT_STYLES[toast.variant]
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: -12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-echo-border bg-echo-surface p-3.5 shadow-xl shadow-black/15 dark:shadow-black/55"
            >
              <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', accent)} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-echo-text">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-xs text-echo-muted">{toast.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="rounded-lg p-1 text-echo-muted transition-colors hover:bg-[var(--echo-hover)] hover:text-echo-text cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
