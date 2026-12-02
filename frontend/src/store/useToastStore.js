import { create } from 'zustand'

export const useToastStore = create((set) => ({
  toasts: [],
  addToast: ({ title, description, variant = 'info', durationMs = 4000 }) => {
    const id = crypto.randomUUID()
    set((state) => ({
      toasts: [...state.toasts, { id, title, description, variant, durationMs }],
    }))
    if (durationMs > 0) {
      setTimeout(() => {
        set((state) => ({
          toasts: state.toasts.filter((toast) => toast.id !== id),
        }))
      }, durationMs)
    }
    return id
  },
  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id),
    })),
  clearToasts: () => set({ toasts: [] }),
}))
