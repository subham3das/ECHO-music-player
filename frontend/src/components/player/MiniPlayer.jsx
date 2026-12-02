import { AnimatePresence, motion } from 'framer-motion'
import { Pause, Play } from 'lucide-react'
import { usePlayerStore } from '../../store/playerStore.js'
import { FavoriteButton } from '../common/FavoriteButton'
import { LibraryButton } from '../common/LibraryButton'
import { PlayerArtwork } from './PlayerArtwork'

export function MiniPlayer() {
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isExpanded = usePlayerStore((state) => state.isExpanded)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const currentTime = usePlayerStore((state) => state.currentTime)
  const duration = usePlayerStore((state) => state.duration)
  const isBuffering = usePlayerStore((state) => state.isBuffering)
  const togglePlay = usePlayerStore((state) => state.togglePlay)
  const setExpanded = usePlayerStore((state) => state.setExpanded)

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0

  return (
    <AnimatePresence>
      {!isExpanded && currentTrack && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          transition={{ duration: 0.18 }}
          aria-label="Mobile mini player"
          className="fixed inset-x-3 bottom-[calc(4.35rem+env(safe-area-inset-bottom))] z-40 md:hidden"
        >
          <div
            role="button"
            tabIndex={0}
            onClick={() => setExpanded(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setExpanded(true)
              }
            }}
            className="cursor-pointer overflow-hidden rounded-2xl border border-echo-border bg-echo-surface/95 text-echo-text shadow-xl shadow-black/10 backdrop-blur-xl dark:shadow-black/55"
          >
            <div className="flex items-center justify-between gap-2.5 px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-3">
                <PlayerArtwork track={currentTrack} isBuffering={isBuffering} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-semibold text-echo-text">
                      {currentTrack.title}
                    </p>
                    <span className="shrink-0 rounded px-1 py-0.5 text-[9px] font-medium leading-none bg-echo-surface-elevated text-echo-muted">
                      {currentTrack.type === 'youtube' ? '▶ YT' : '🎵 Echo'}
                    </span>
                  </div>
                  <p className="truncate text-xs text-echo-muted">
                    {currentTrack.artist || 'Unknown Artist'}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <FavoriteButton track={currentTrack} size="md" />
                {currentTrack.type !== 'youtube' && (
                  <LibraryButton track={currentTrack} size="md" />
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    togglePlay()
                  }}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="ml-0.5 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[var(--echo-player-cta-bg)] text-[var(--echo-player-cta-text)] shadow-sm transition-transform active:scale-95 hover:opacity-90"
                >
                  {isPlaying ? (
                    <Pause className="h-4 w-4 fill-current" />
                  ) : (
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  )}
                </button>
              </div>
            </div>

            <div className="h-[2px] w-full bg-[var(--echo-wave-idle)]">
              <div
                className="h-full bg-[var(--echo-wave-active)] transition-[width] duration-200 ease-linear"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
