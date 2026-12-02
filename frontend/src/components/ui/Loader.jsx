import { Loader2 } from 'lucide-react'
import { cn } from '../../utils/cn'

const LOADER_SIZES = {
  sm: 'h-4 w-4',
  md: 'h-6 w-6',
  lg: 'h-9 w-9',
}

export function Loader({ size = 'md', label, fullScreen = false, className }) {
  const spinner = (
    <div
      role="status"
      aria-live="polite"
      className={cn('inline-flex flex-col items-center justify-center gap-3', className)}
    >
      <Loader2 className={cn('animate-spin text-echo-primary', LOADER_SIZES[size])} />
      {label && <p className="text-sm text-echo-muted">{label}</p>}
    </div>
  )

  if (fullScreen) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-echo-bg echo-glow p-6">
        {spinner}
      </div>
    )
  }

  return spinner
}
