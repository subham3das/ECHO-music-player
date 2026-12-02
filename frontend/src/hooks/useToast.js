import { useToastStore } from '../store/useToastStore'

export function useToast() {
  const addToast = useToastStore((state) => state.addToast)
  const dismissToast = useToastStore((state) => state.dismissToast)
  const clearToasts = useToastStore((state) => state.clearToasts)

  return {
    toast: addToast,
    info: (title, description) => addToast({ title, description, variant: 'info' }),
    success: (title, description) => addToast({ title, description, variant: 'success' }),
    warning: (title, description) => addToast({ title, description, variant: 'warning' }),
    error: (title, description) => addToast({ title, description, variant: 'error' }),
    dismiss: dismissToast,
    clear: clearToasts,
  }
}
