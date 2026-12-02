import { cn } from '../../utils/cn'

export function Skeleton({ className, circle = false }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse bg-white/10',
        circle ? 'rounded-full' : 'rounded-xl',
        className,
      )}
    />
  )
}
