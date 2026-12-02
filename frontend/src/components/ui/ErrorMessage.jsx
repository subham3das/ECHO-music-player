import { AlertCircle } from 'lucide-react'
import { cn } from '../../utils/cn'

export function ErrorMessage({ message, details = [], className }) {
  if (!message) return null

  return (
    <div
      role="alert"
      className={cn(
        'flex items-start gap-2.5 rounded-xl border border-echo-highlight/30 bg-echo-highlight/10 px-3.5 py-3 text-sm text-echo-highlight',
        className,
      )}
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="space-y-1">
        <p className="font-medium leading-snug">{message}</p>
        {details.length > 1 && (
          <ul className="list-disc pl-4 text-xs opacity-90">
            {details.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
