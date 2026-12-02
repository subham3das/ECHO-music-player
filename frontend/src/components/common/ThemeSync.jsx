import { useEffect } from 'react'
import { useThemeStore } from '../../store/useThemeStore'

export function ThemeSync() {
  const mode = useThemeStore((state) => state.mode)

  useEffect(() => {
    const root = document.documentElement
    root.classList.remove('dark', 'light')
    root.classList.add(mode)
  }, [mode])

  return null
}
