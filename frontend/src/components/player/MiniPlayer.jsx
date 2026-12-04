import { AnimatePresence, motion } from 'framer-motion'
import { Pause, Play } from 'lucide-react'
import { usePlayerStore } from '../../store/playerStore.js'
import { useDynamicArtworkColor } from '../../utils/artworkColor.js'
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
  const palette = useDynamicArtworkColor(currentTrack)

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0

  return (
    <AnimatePresence>
      {!isExpanded && currentTrack && (
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          aria-label="Mobile mini player"
          className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 md:hidden"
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
            style={{
              backgroundImage: `radial-gradient(240px circle at 10% 50%, ${palette.primaryRgba}, transparent 70%)`,
            }}
            className="cursor-pointer overflow-hidden rounded-full border border-echo-border/90 bg-echo-surface/92 text-echo-text shadow-[0_14px_34px_rgba(0,0,0,0.22)] backdrop-blur-2xl transition-transform active:scale-[0.985] dark:border-white/12 dark:shadow-[0_14px_38px_rgba(0,0,0,0.65)]"
          >
            <div className="flex items-center justify-between gap-2.5 py-2 pl-2.5 pr-3">
              <div className="flex min-w-0 items-center gap-3">
                <PlayerArtwork
                  track={currentTrack}
                  isBuffering={isBuffering}
                  size="sm"
                  spinning
                  spinActive={isPlaying}
                />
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
                <LibraryButton track={currentTrack} size="md" />

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    togglePlay()
                  }}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="ml-0.5 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--echo-player-cta-bg)] text-[var(--echo-player-cta-text)] shadow-sm transition-transform active:scale-90 hover:opacity-90"
                >
                  {isPlaying ? (
                    <Pause className="h-4 w-4 fill-current" />
                  ) : (
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  )}
                </button>
              </div>
            </div>

            <div className="mx-5 h-[2px] overflow-hidden rounded-full bg-[var(--echo-wave-idle)]">
              <div
                className="h-full transition-[width] duration-200 ease-linear"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: palette.accentHex,
                }}
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
