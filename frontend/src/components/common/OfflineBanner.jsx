import { useEffect, useState } from 'react'
import { WifiOff } from 'lucide-react'
import { subscribeNetworkChanges } from '../../utils/nativeBridge.js'

export function OfflineBanner() {
  const [isOnline, setIsOnline] = useState(true)

  useEffect(() => {
    let mounted = true
    let cleanup = () => {}

    subscribeNetworkChanges((connected) => {
      if (mounted) {
        setIsOnline(connected)
      }
    }).then((unsub) => {
      cleanup = unsub
    })

    return () => {
      mounted = false
      cleanup()
    }
  }, [])

  if (isOnline) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] z-50 mx-auto flex w-fit items-center gap-2 rounded-full border border-echo-highlight/40 bg-echo-surface/95 px-3.5 py-1.5 text-xs font-medium text-echo-text shadow-lg backdrop-blur-md"
    >
      <WifiOff className="h-3.5 w-3.5 text-echo-highlight" />
      <span>Offline mode — cached UI available</span>
    </div>
  )
}
