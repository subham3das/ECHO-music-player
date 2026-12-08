import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertCircle,
  ListMusic,
  Maximize2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { usePlayerStore } from '../../store/playerStore.js'
import { saveEchoMixTrackToEcho } from '../../utils/autoMix.js'
import { cn } from '../../utils/cn'
import { isMongoObjectId } from '../../utils/mongoId.js'
import { FavoriteButton } from '../common/FavoriteButton'
import { LibraryButton } from '../common/LibraryButton'
import { Button } from '../ui'
import { PlayerArtwork } from './PlayerArtwork'
import { SeekBar } from './SeekBar'

export function FloatingPlayer() {
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const queueCount = usePlayerStore((state) => state.queue.length)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const currentTime = usePlayerStore((state) => state.currentTime)
  const duration = usePlayerStore((state) => state.duration)
  const volume = usePlayerStore((state) => state.volume)
  const isMuted = usePlayerStore((state) => state.isMuted)
  const repeatMode = usePlayerStore((state) => state.repeatMode)
  const shuffleMode = usePlayerStore((state) => state.shuffleMode)
  const isQueueOpen = usePlayerStore((state) => state.isQueueOpen)
  const isBuffering = usePlayerStore((state) => state.isBuffering)
  const [savingToEcho, setSavingToEcho] = useState(false)
  const toast = useToast()
  const error = usePlayerStore((state) => state.error)

  const togglePlay = usePlayerStore((state) => state.togglePlay)
  const next = usePlayerStore((state) => state.next)
  const previous = usePlayerStore((state) => state.previous)
  const seek = usePlayerStore((state) => state.seek)
  const setVolume = usePlayerStore((state) => state.setVolume)
  const toggleMute = usePlayerStore((state) => state.toggleMute)
  const toggleRepeat = usePlayerStore((state) => state.toggleRepeat)
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle)
  const toggleQueueOpen = usePlayerStore((state) => state.toggleQueueOpen)
  const setExpanded = usePlayerStore((state) => state.setExpanded)

  const RepeatIcon = repeatMode === 'one' ? Repeat1 : Repeat

  return (
    <AnimatePresence>
      {currentTrack && (
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          aria-label="Desktop floating player"
          className="hidden md:block lg:hidden fixed bottom-5 left-[calc(16rem+1.5rem)] right-6 z-30"
        >
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-6 rounded-2xl border border-echo-border bg-echo-surface/95 px-5 py-3 shadow-xl shadow-black/10 backdrop-blur-xl dark:shadow-black/50">
            <div className="flex w-72 min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setExpanded(true)}
                aria-label="Expand player"
                className="group relative shrink-0 cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-echo-primary"
              >
                <PlayerArtwork track={currentTrack} isBuffering={isBuffering} size="md" />
                <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100">
                  <Maximize2 className="h-4 w-4" />
                </span>
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-sm font-semibold text-echo-text">
                    {currentTrack.title}
                  </p>
                  <span
                    className={cn(
                      'shrink-0 rounded px-1.5 py-0.5 text-[9px] font-medium leading-none',
                      currentTrack.type === 'youtube'
                        ? 'bg-echo-highlight/15 text-echo-highlight'
                        : 'bg-echo-secondary/15 text-echo-secondary',
                    )}
                  >
                    {currentTrack.type === 'youtube' ? '▶ YouTube' : '🎵 Echo'}
                  </span>
                </div>
                <p className="truncate text-xs text-echo-muted">
                  {currentTrack.artist || 'Unknown Artist'}
                  {currentTrack.type === 'youtube'
                    ? ' · In-app only'
                    : currentTrack.uploadedBy?.name
                      ? ` · Uploaded to Echo by ${currentTrack.uploadedBy.name}`
                      : ''}
                </p>
                {error && (
                  <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-echo-highlight">
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    <span className="truncate">{error}</span>
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                {currentTrack.type === 'youtube' &&
                  currentTrack.youtubeId &&
                  !isMongoObjectId(currentTrack.id || currentTrack._id) && (
                    <button
                      type="button"
                      disabled={savingToEcho}
                      onClick={async () => {
                        setSavingToEcho(true)
                        try {
                          await saveEchoMixTrackToEcho(currentTrack)
                          toast.success('Added to Echo', `${currentTrack.title} saved.`)
                        } catch {
                          toast.error('Add failed', 'Could not save to Echo.')
                        } finally {
                          setSavingToEcho(false)
                        }
                      }}
                      className="mr-1 inline-flex cursor-pointer items-center gap-1 rounded-full bg-echo-primary px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-95 disabled:opacity-60"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{savingToEcho ? 'Adding...' : 'Echo'}</span>
                    </button>
                  )}
                <FavoriteButton track={currentTrack} size="sm" />
                <LibraryButton track={currentTrack} size="sm" />
              </div>
            </div>

            <div className="flex flex-1 max-w-lg flex-col items-center gap-1.5">
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={toggleShuffle}
                  aria-label="Toggle shuffle"
                  aria-pressed={shuffleMode}
                  className={cn(
                    'h-8 w-8 rounded-full',
                    shuffleMode ? 'text-echo-primary' : 'text-echo-muted/75',
                  )}
                >
                  <Shuffle className="h-4 w-4" />
                </Button>

                <Button
                  variant="ghost"
                  size="icon"
                  onClick={previous}
                  aria-label="Previous track"
                  className="h-8 w-8 rounded-full text-echo-text"
                >
                  <SkipBack className="h-4 w-4 fill-current" />
                </Button>

                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-[var(--echo-player-cta-bg)] text-[var(--echo-player-cta-text)] shadow-md shadow-black/15 dark:shadow-black/40 transition-transform active:scale-95 hover:scale-[1.04]"
                >
                  {isPlaying ? (
                    <Pause className="h-4 w-4 fill-current" />
                  ) : (
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  )}
                </button>

                <Button
                  variant="ghost"
                  size="icon"
                  onClick={next}
                  aria-label="Next track"
                  className="h-8 w-8 rounded-full text-echo-text"
                >
                  <SkipForward className="h-4 w-4 fill-current" />
                </Button>

                <Button
                  variant="ghost"
                  size="icon"
                  onClick={toggleRepeat}
                  aria-label={`Repeat mode: ${repeatMode}`}
                  aria-pressed={repeatMode !== 'off'}
                  className={cn(
                    'h-8 w-8 rounded-full',
                    repeatMode !== 'off' ? 'text-echo-primary' : 'text-echo-muted/75',
                  )}
                >
                  <RepeatIcon className="h-4 w-4" />
                </Button>
              </div>

              <SeekBar currentTime={currentTime} duration={duration} onSeek={seek} />
            </div>

            <div className="flex w-48 items-center justify-end gap-2">
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className="h-8 w-8 shrink-0 rounded-full"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4 text-echo-highlight" />
                ) : (
                  <Volume2 className="h-4 w-4 text-echo-muted" />
                )}
              </Button>

              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={isMuted ? 0 : volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Volume"
                className="h-1 w-20 cursor-pointer accent-[var(--echo-wave-active)]"
              />

              <Button
                variant={isQueueOpen ? 'secondary' : 'ghost'}
                size="icon"
                onClick={toggleQueueOpen}
                aria-label="Toggle queue"
                aria-pressed={isQueueOpen}
                className="relative h-8 w-8 shrink-0 rounded-full"
              >
                <ListMusic className="h-4 w-4" />
                {queueCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--echo-player-cta-bg)] px-1 text-[10px] font-bold text-[var(--echo-player-cta-text)]">
                    {queueCount}
                  </span>
                )}
              </Button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
