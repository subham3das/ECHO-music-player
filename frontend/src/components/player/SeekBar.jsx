import { useMemo, useRef, useState } from 'react'
import { cn } from '../../utils/cn'
import { formatDuration } from '../../utils/format'
import { triggerHaptic } from '../../utils/haptics.js'

const WAVEFORM_BAR_COUNT = 44

function buildWaveformBars(seedSource = 'echo') {
  const str = String(seedSource || 'echo')
  let seed = 2166136261
  for (let i = 0; i < str.length; i += 1) {
    seed ^= str.charCodeAt(i)
    seed = Math.imul(seed, 16777619)
  }

  return Array.from({ length: WAVEFORM_BAR_COUNT }, (_, idx) => {
    const t = idx / (WAVEFORM_BAR_COUNT - 1)
    const taper = Math.sin(t * Math.PI)
    const hash = Math.abs(Math.sin(seed * 0.0001 + idx * 1.73))
    const secondary = Math.abs(Math.cos(seed * 0.0003 + idx * 0.91))
    const raw = (0.16 + 0.84 * taper * (0.45 + 0.55 * hash * 0.75 + secondary * 0.25)) * 100
    return Math.round(Math.min(100, Math.max(14, raw)))
  })
}

function WaveformBars({ bars, barClassName }) {
  return (
    <div className="flex h-full w-full items-center justify-between gap-[3px]">
      {bars.map((heightPct, idx) => (
        <span
          key={idx}
          style={{ height: `${heightPct}%` }}
          className={cn('flex-1 max-w-[3px] rounded-full', barClassName)}
        />
      ))}
    </div>
  )
}

export function SeekBar({
  currentTime,
  bufferedTime = 0,
  duration,
  onSeek,
  trackId,
  variant = 'bar',
  accentColor,
  showTimes = true,
  highContrast = false,
  size = 'sm',
  className,
}) {
  const trackRef = useRef(null)
  const [isDragging, setIsDragging] = useState(false)
  const [dragValue, setDragValue] = useState(null)

  const max = duration > 0 ? duration : 1
  const rawTime = isDragging && dragValue !== null ? dragValue : currentTime || 0
  const safeValue = Math.min(max, Math.max(0, rawTime))
  const percent = duration > 0 ? Math.min(100, (safeValue / duration) * 100) : 0
  const bufferedPct =
    duration > 0 ? Math.min(100, Math.max(percent, ((bufferedTime || 0) / duration) * 100)) : 0

  const bars = useMemo(() => buildWaveformBars(trackId), [trackId])

  const timeFromClientX = (clientX) => {
    if (!duration || !trackRef.current) return 0
    const rect = trackRef.current.getBoundingClientRect()
    if (!rect.width) return 0
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    return ratio * duration
  }

  if (variant === 'modern') {
    const fillColor = highContrast ? '#ffffff' : accentColor || 'var(--echo-wave-active)'
    return (
      <div className={cn('w-full select-none', className)}>
        <div
          ref={trackRef}
          role="slider"
          tabIndex={duration > 0 ? 0 : -1}
          aria-label="Seek audio position"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 0)}
          aria-valuenow={Math.round(safeValue)}
          onPointerDown={(e) => {
            if (!duration) return
            triggerHaptic('light')
            const nextTime = timeFromClientX(e.clientX)
            setIsDragging(true)
            setDragValue(nextTime)
            e.currentTarget.setPointerCapture?.(e.pointerId)
            onSeek(nextTime)
          }}
          onPointerMove={(e) => {
            if (isDragging) {
              const nextTime = timeFromClientX(e.clientX)
              setDragValue(nextTime)
              onSeek(nextTime)
            }
          }}
          onPointerUp={(e) => {
            if (isDragging) {
              setIsDragging(false)
              setDragValue(null)
              e.currentTarget.releasePointerCapture?.(e.pointerId)
            }
          }}
          onPointerCancel={() => {
            setIsDragging(false)
            setDragValue(null)
          }}
          onKeyDown={(e) => {
            if (!duration) return
            if (e.key === 'ArrowRight') {
              e.preventDefault()
              onSeek(Math.min(duration, safeValue + 5))
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault()
              onSeek(Math.max(0, safeValue - 5))
            }
          }}
          className={cn(
            'group relative flex h-8 w-full items-center touch-none',
            duration > 0 ? 'cursor-pointer' : 'cursor-not-allowed opacity-50',
          )}
        >
          <div
            className={cn(
              'relative w-full overflow-hidden rounded-full transition-[height] duration-150',
              isDragging ? 'h-2' : 'h-1.5 group-hover:h-2',
              highContrast ? 'bg-white/25' : 'bg-[var(--echo-wave-idle)]',
            )}
          >
            {bufferedPct > 0 && (
              <div
                aria-hidden="true"
                style={{ width: `${bufferedPct}%` }}
                className={cn(
                  'absolute inset-y-0 left-0 rounded-full transition-[width] duration-300',
                  highContrast ? 'bg-white/30' : 'bg-echo-text/20',
                )}
              />
            )}
            <div
              style={{
                width: `${percent}%`,
                backgroundColor: fillColor,
                boxShadow: `0 0 12px ${fillColor}`,
              }}
              className={cn(
                'relative h-full rounded-full',
                !isDragging && 'transition-[width] duration-200 ease-linear',
              )}
            />
          </div>

          <span
            aria-hidden="true"
            style={{
              left: `${percent}%`,
              backgroundColor: fillColor,
              boxShadow: `0 0 14px ${fillColor}, 0 2px 6px rgba(0,0,0,0.45)`,
            }}
            className={cn(
              'pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-150',
              isDragging
                ? 'h-4 w-4 scale-110'
                : 'h-3.5 w-3.5 scale-90 opacity-90 group-hover:scale-110 group-hover:opacity-100',
            )}
          />
        </div>

        {showTimes && (
          <div
            className={cn(
              'mt-0.5 flex items-center justify-between text-xs font-medium tabular-nums',
              highContrast
                ? 'text-white/95 [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]'
                : 'text-echo-muted',
            )}
          >
            <span>{formatDuration(safeValue)}</span>
            <span>{formatDuration(duration)}</span>
          </div>
        )}
      </div>
    )
  }

  if (variant === 'waveform') {
    return (
      <div className={cn('w-full select-none', className)}>
        <div
          ref={trackRef}
          role="slider"
          tabIndex={duration > 0 ? 0 : -1}
          aria-label="Seek audio position"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 0)}
          aria-valuenow={Math.round(safeValue)}
          onPointerDown={(e) => {
            if (!duration) return
            const nextTime = timeFromClientX(e.clientX)
            setIsDragging(true)
            setDragValue(nextTime)
            e.currentTarget.setPointerCapture?.(e.pointerId)
            onSeek(nextTime)
          }}
          onPointerMove={(e) => {
            if (isDragging) {
              const nextTime = timeFromClientX(e.clientX)
              setDragValue(nextTime)
              onSeek(nextTime)
            }
          }}
          onPointerUp={(e) => {
            if (isDragging) {
              setIsDragging(false)
              setDragValue(null)
              e.currentTarget.releasePointerCapture?.(e.pointerId)
            }
          }}
          onPointerCancel={() => {
            setIsDragging(false)
            setDragValue(null)
          }}
          onKeyDown={(e) => {
            if (!duration) return
            if (e.key === 'ArrowRight') {
              e.preventDefault()
              onSeek(Math.min(duration, safeValue + 5))
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault()
              onSeek(Math.max(0, safeValue - 5))
            }
          }}
          className={cn(
            'relative h-12 w-full py-1 touch-none',
            duration > 0 ? 'cursor-pointer' : 'cursor-not-allowed opacity-50',
          )}
        >
          <WaveformBars
            bars={bars}
            barClassName={
              highContrast
                ? 'bg-white/40 drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]'
                : 'bg-[var(--echo-wave-idle)]'
            }
          />
          <div
            aria-hidden="true"
            style={{ clipPath: `inset(0 ${100 - percent}% 0 0)` }}
            className={cn(
              'pointer-events-none absolute inset-x-0 inset-y-1',
              !isDragging && 'transition-[clip-path] duration-200 ease-linear',
            )}
          >
            <WaveformBars
              bars={bars}
              barClassName={
                highContrast
                  ? 'bg-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]'
                  : 'bg-[var(--echo-wave-active)]'
              }
            />
          </div>
        </div>

        {showTimes && (
          <div
            className={cn(
              'mt-1.5 flex items-center justify-between text-xs font-medium tabular-nums',
              highContrast
                ? 'text-white [text-shadow:0_1px_6px_rgba(0,0,0,0.95)]'
                : 'text-echo-muted',
            )}
          >
            <span>{formatDuration(safeValue)}</span>
            <span>{formatDuration(duration)}</span>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className={cn('flex w-full items-center gap-2.5', className)}>
      {showTimes && (
        <span className="w-9 text-right text-[11px] tabular-nums text-echo-muted">
          {formatDuration(safeValue)}
        </span>
      )}

      <div className="group relative flex flex-1 items-center py-1">
        <div
          className={cn(
            'relative w-full overflow-hidden rounded-full bg-[var(--echo-wave-idle)]',
            size === 'lg' ? 'h-2' : 'h-1.5',
          )}
        >
          <div
            className={cn(
              'h-full rounded-full bg-[var(--echo-wave-active)]',
              !isDragging && 'transition-[width] duration-200 ease-linear',
            )}
            style={{ width: `${percent}%` }}
          />
        </div>

        <input
          type="range"
          min={0}
          max={duration > 0 ? duration : 0}
          step={0.1}
          value={duration > 0 ? safeValue : 0}
          disabled={!duration}
          onPointerDown={() => setIsDragging(true)}
          onPointerUp={() => {
            setIsDragging(false)
            setDragValue(null)
          }}
          onPointerCancel={() => {
            setIsDragging(false)
            setDragValue(null)
          }}
          onChange={(e) => {
            const val = Number(e.target.value)
            setDragValue(val)
            onSeek(val)
          }}
          aria-label="Seek audio position"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
      </div>

      {showTimes && (
        <span className="w-9 text-right text-[11px] tabular-nums text-echo-muted">
          {formatDuration(duration)}
        </span>
      )}
    </div>
  )
}
