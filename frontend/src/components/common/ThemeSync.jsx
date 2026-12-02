import { useEffect } from 'react'
import { useThemeStore } from '../../store/useThemeStore'
import { syncNativeStatusBar } from '../../utils/nativeBridge.js'

export function ThemeSync() {
  const mode = useThemeStore((state) => state.mode)

  useEffect(() => {
    const root = document.documentElement
    root.classList.remove('dark', 'light')
    root.classList.add(mode)
    syncNativeStatusBar(mode)
  }, [mode])

  return null
}
