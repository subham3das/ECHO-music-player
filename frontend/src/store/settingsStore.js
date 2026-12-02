import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export const useSettingsStore = create()(
  persist(
    (set) => ({
      defaultVolume: 0.85,
      autoplay: true,

      setDefaultVolume: (volume) => {
        const clamped = Math.min(1, Math.max(0, Number(volume) || 0))
        set({ defaultVolume: clamped })
      },

      setAutoplay: (autoplay) => set({ autoplay: Boolean(autoplay) }),
    }),
    {
      name: 'echo-settings-storage',
    },
  ),
)
