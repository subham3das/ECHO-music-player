export type ThemeMode = 'dark' | 'light'

export type ToastVariant = 'info' | 'success' | 'warning' | 'error'

export interface ToastItem {
  id: string
  title: string
  description?: string
  variant: ToastVariant
  durationMs?: number
}

export interface ApiError {
  message: string
  status?: number
  code?: string
}
