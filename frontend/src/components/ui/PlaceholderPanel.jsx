import { Card } from './Card'
import { cn } from '../../utils/cn'

export function PlaceholderPanel({
  icon: Icon,
  title,
  description,
  accentClassName = 'bg-echo-primary/15 text-echo-primary',
}) {
  return (
    <Card variant="glass" className="flex flex-col items-center justify-center py-16 text-center">
      <div className={cn('flex h-12 w-12 items-center justify-center rounded-2xl', accentClassName)}>
        <Icon className="h-6 w-6" />
      </div>
      <h2 className="mt-4 text-lg font-semibold text-echo-text">{title}</h2>
      <p className="mt-1 max-w-sm text-sm text-echo-muted">{description}</p>
    </Card>
  )
}
