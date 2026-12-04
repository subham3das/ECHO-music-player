import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export const SLEEP_TIMER_PRESETS = [
  { label: '15 minutes', value: 15 },
  { label: '30 minutes', value: 30 },
  { label: '45 minutes', value: 45 },
  { label: '1 hour', value: 60 },
]

const FADE_WINDOW_MS = 5000
const MIN_FADE_GAIN = 0.15

export function formatSleepCountdown(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00'
  const totalSec = Math.ceil(ms / 1000)
  const hrs = Math.floor(totalSec / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${mins}:${String(secs).padStart(2, '0')}`
}

export function computeFadeMultiplier(remainingMs) {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return MIN_FADE_GAIN
  if (remainingMs >= FADE_WINDOW_MS) return 1
  return Math.max(MIN_FADE_GAIN, Number((remainingMs / FADE_WINDOW_MS).toFixed(2)))
}

export const useSleepTimerStore = create()(
  persist(
    (set, get) => ({
      mode: null,
      endsAt: null,
      durationMinutes: null,
      remainingMs: 0,
      fadeMultiplier: 1,

      startTimer: (minutes) => {
        const mins = Number(minutes)
        if (!Number.isFinite(mins) || mins <= 0) return
        const totalMs = Math.round(mins * 60 * 1000)
        set({
          mode: 'duration',
          endsAt: Date.now() + totalMs,
          durationMinutes: mins,
          remainingMs: totalMs,
          fadeMultiplier: 1,
        })
      },

      setEndOfSong: () =>
        set({
          mode: 'end_of_song',
          endsAt: null,
          durationMinutes: null,
          remainingMs: 0,
          fadeMultiplier: 1,
        }),

      cancelTimer: () =>
        set({
          mode: null,
          endsAt: null,
          durationMinutes: null,
          remainingMs: 0,
          fadeMultiplier: 1,
        }),

      evaluateTimer: (now = Date.now()) => {
        const { mode, endsAt, remainingMs, fadeMultiplier } = get()
        if (mode !== 'duration' || !endsAt) {
          return { expired: false }
        }

        const left = endsAt - now
        if (left <= 0) {
          set({
            mode: null,
            endsAt: null,
            durationMinutes: null,
            remainingMs: 0,
            fadeMultiplier: 1,
          })
          return { expired: true }
        }

        const nextFade = computeFadeMultiplier(left)
        const prevSecs = Math.ceil(remainingMs / 1000)
        const nextSecs = Math.ceil(left / 1000)
        if (prevSecs !== nextSecs || Math.abs(nextFade - fadeMultiplier) >= 0.05) {
          set({ remainingMs: left, fadeMultiplier: nextFade })
        }

        return { expired: false, remainingMs: left, fadeMultiplier: nextFade }
      },
    }),
    {
      name: 'echo-sleep-timer',
      partialize: (state) => ({
        mode: state.mode,
        endsAt: state.endsAt,
        durationMinutes: state.durationMinutes,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return
        if (state.mode === 'duration') {
          if (!state.endsAt || state.endsAt <= Date.now()) {
            state.cancelTimer()
          } else {
            state.evaluateTimer()
          }
        }
      },
    },
  ),
)
