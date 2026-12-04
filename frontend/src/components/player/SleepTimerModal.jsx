import { Check, Moon, Timer, X } from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import {
  formatSleepCountdown,
  SLEEP_TIMER_PRESETS,
  useSleepTimerStore,
} from '../../store/sleepTimerStore.js'
import { cn } from '../../utils/cn'
import { Button, Modal } from '../ui'

export function SleepTimerModal({ isOpen, onClose }) {
  const mode = useSleepTimerStore((state) => state.mode)
  const durationMinutes = useSleepTimerStore((state) => state.durationMinutes)
  const remainingMs = useSleepTimerStore((state) => state.remainingMs)
  const startTimer = useSleepTimerStore((state) => state.startTimer)
  const setEndOfSong = useSleepTimerStore((state) => state.setEndOfSong)
  const cancelTimer = useSleepTimerStore((state) => state.cancelTimer)
  const toast = useToast()

  const handleSelectMinutes = (mins, label) => {
    startTimer(mins)
    toast.info('Sleep timer set', `Playback will stop in ${label}.`)
    onClose()
  }

  const handleEndOfSong = () => {
    setEndOfSong()
    toast.info('Sleep timer set', 'Playback will stop after the current song ends.')
    onClose()
  }

  const handleCancel = () => {
    cancelTimer()
    toast.info('Sleep timer cancelled')
    onClose()
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Sleep Timer"
      description={
        mode === 'duration'
          ? `Stopping playback in ${formatSleepCountdown(remainingMs)}`
          : mode === 'end_of_song'
            ? 'Stopping playback when the current track finishes'
            : 'Choose when Echo should fade out and stop playback'
      }
      footer={
        mode ? (
          <Button variant="highlight" onClick={handleCancel} leftIcon={<X className="h-4 w-4" />}>
            Cancel Timer
          </Button>
        ) : (
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      <div className="space-y-2">
        {SLEEP_TIMER_PRESETS.map((preset) => {
          const isSelected = mode === 'duration' && durationMinutes === preset.value
          return (
            <button
              key={preset.value}
              type="button"
              onClick={() => handleSelectMinutes(preset.value, preset.label)}
              className={cn(
                'flex w-full cursor-pointer items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors',
                isSelected
                  ? 'border-echo-primary bg-echo-primary/15 text-echo-text'
                  : 'border-echo-border bg-echo-surface/70 text-echo-text hover:bg-[var(--echo-hover)]',
              )}
            >
              <span className="flex items-center gap-2.5">
                <Timer className="h-4 w-4 text-echo-primary" />
                <span>{preset.label}</span>
              </span>
              {isSelected ? (
                <span className="flex items-center gap-1.5 text-xs font-semibold tabular-nums text-echo-primary">
                  {formatSleepCountdown(remainingMs)}
                  <Check className="h-4 w-4" />
                </span>
              ) : null}
            </button>
          )
        })}

        <button
          type="button"
          onClick={handleEndOfSong}
          className={cn(
            'flex w-full cursor-pointer items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors',
            mode === 'end_of_song'
              ? 'border-echo-primary bg-echo-primary/15 text-echo-text'
              : 'border-echo-border bg-echo-surface/70 text-echo-text hover:bg-[var(--echo-hover)]',
          )}
        >
          <span className="flex items-center gap-2.5">
            <Moon className="h-4 w-4 text-echo-secondary" />
            <span>End of current song</span>
          </span>
          {mode === 'end_of_song' && <Check className="h-4 w-4 text-echo-primary" />}
        </button>
      </div>
    </Modal>
  )
}
