import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ChevronDown,
  ExternalLink,
  Info,
  ListMusic,
  MoreHorizontal,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { usePlayerStore } from '../../store/playerStore.js'
import { cn } from '../../utils/cn'
import { FavoriteButton } from '../common/FavoriteButton'
import { LibraryButton } from '../common/LibraryButton'
import { Button, ErrorMessage } from '../ui'
import { PlayerArtwork } from './PlayerArtwork'
import { SeekBar } from './SeekBar'

export function ExpandedPlayer() {
  const isExpanded = usePlayerStore((state) => state.isExpanded)
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const queueCount = usePlayerStore((state) => state.queue.length)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const currentTime = usePlayerStore((state) => state.currentTime)
  const duration = usePlayerStore((state) => state.duration)
  const volume = usePlayerStore((state) => state.volume)
  const isMuted = usePlayerStore((state) => state.isMuted)
  const repeatMode = usePlayerStore((state) => state.repeatMode)
  const shuffleMode = usePlayerStore((state) => state.shuffleMode)
  const isBuffering = usePlayerStore((state) => state.isBuffering)
  const error = usePlayerStore((state) => state.error)

  const setExpanded = usePlayerStore((state) => state.setExpanded)
  const togglePlay = usePlayerStore((state) => state.togglePlay)
  const next = usePlayerStore((state) => state.next)
  const previous = usePlayerStore((state) => state.previous)
  const seek = usePlayerStore((state) => state.seek)
  const setVolume = usePlayerStore((state) => state.setVolume)
  const toggleMute = usePlayerStore((state) => state.toggleMute)
  const toggleRepeat = usePlayerStore((state) => state.toggleRepeat)
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle)
  const toggleQueueOpen = usePlayerStore((state) => state.toggleQueueOpen)

  const [menuOpen, setMenuOpen] = useState(false)

  const RepeatIcon = repeatMode === 'one' ? Repeat1 : Repeat
  const trackId = currentTrack?.id || currentTrack?._id
  const uploaderId = currentTrack?.uploadedBy?._id || currentTrack?.uploadedBy?.id

  return (
    <AnimatePresence>
      {isExpanded && currentTrack && (
        <motion.div
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', stiffness: 320, damping: 32 }}
          role="dialog"
          aria-modal="true"
          aria-label="Expanded audio player"
          className={cn(
            'fixed inset-x-0 top-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] md:inset-0 z-[51] flex flex-col justify-between overflow-y-auto px-6 pt-4 pb-5',
            currentTrack.type === 'youtube' ? 'bg-transparent' : 'bg-echo-bg echo-glow',
          )}
        >
          <div className="mx-auto flex w-full max-w-md items-center justify-between">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                setMenuOpen(false)
                setExpanded(false)
              }}
              aria-label="Collapse player"
              className="text-echo-text"
            >
              <ChevronDown className="h-6 w-6" />
            </Button>

            <span className="text-sm font-semibold tracking-tight text-echo-text">
              Now Playing
            </span>

            <Button
              variant="ghost"
              size="icon"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="Track options"
              className="text-echo-text"
            >
              <MoreHorizontal className="h-5 w-5" />
            </Button>
          </div>

          <div className="mx-auto my-auto flex w-full max-w-md flex-col items-center gap-6 py-2">
            <PlayerArtwork
              track={currentTrack}
              isBuffering={isBuffering}
              size="lg"
              className="shadow-2xl shadow-black/15 dark:shadow-black/50"
            />

            <div className="relative flex w-full items-start justify-between gap-2 pt-1">
              <div className="flex shrink-0 items-center">
                <FavoriteButton track={currentTrack} size="lg" />
              </div>

              <div className="min-w-0 flex-1 text-center">
                <span
                  className={cn(
                    'mb-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium',
                    currentTrack.type === 'youtube'
                      ? 'bg-echo-highlight/15 text-echo-highlight'
                      : 'bg-echo-secondary/15 text-echo-secondary',
                  )}
                >
                  {currentTrack.type === 'youtube' ? '▶ YouTube' : '🎵 Echo'}
                </span>
                <h2 className="truncate text-[22px] sm:text-2xl font-bold tracking-tight text-echo-text">
                  {currentTrack.title}
                </h2>
                <p className="mt-1 truncate text-sm text-echo-muted">
                  {currentTrack.artist || 'Unknown Artist'}
                </p>
                {currentTrack.type === 'youtube' ? (
                  <p className="mt-0.5 text-[11px] text-echo-highlight/90">
                    {currentTrack.sharedBy?.name
                      ? `Shared by ${currentTrack.sharedBy.name} · `
                      : ''}
                    Background playback is not supported
                  </p>
                ) : (
                  currentTrack.uploadedBy?.name && (
                    <p className="mt-0.5 truncate text-[11px] text-echo-muted/80">
                      Uploaded to Echo by{' '}
                      {uploaderId ? (
                        <Link
                          to={`${ROUTES.UPLOADERS}/${uploaderId}`}
                          onClick={() => setExpanded(false)}
                          className="font-medium text-echo-text/90 hover:underline"
                        >
                          {currentTrack.uploadedBy.name}
                        </Link>
                      ) : (
                        currentTrack.uploadedBy.name
                      )}
                    </p>
                  )
                )}
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                {currentTrack.type !== 'youtube' && (
                  <LibraryButton track={currentTrack} size="lg" />
                )}
                <button
                  type="button"
                  onClick={toggleQueueOpen}
                  aria-label="Open queue"
                  className="relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-echo-muted transition-colors hover:bg-[var(--echo-hover)] hover:text-echo-text"
                >
                  <ListMusic className="h-5 w-5" />
                  {queueCount > 0 && (
                    <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--echo-player-cta-bg)] px-1 text-[10px] font-bold text-[var(--echo-player-cta-text)]">
                      {queueCount}
                    </span>
                  )}
                </button>
              </div>

              {menuOpen && (
                <div className="absolute right-0 top-11 z-20 w-56 rounded-2xl border border-echo-border bg-echo-surface p-2 shadow-xl shadow-black/15 dark:shadow-black/55">
                  <div className="flex items-center gap-2 rounded-xl px-2.5 py-2">
                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={isMuted ? 'Unmute' : 'Mute'}
                      className="shrink-0 cursor-pointer text-echo-muted hover:text-echo-text"
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="h-4 w-4 text-echo-highlight" />
                      ) : (
                        <Volume2 className="h-4 w-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={isMuted ? 0 : volume}
                      onChange={(e) => setVolume(Number(e.target.value))}
                      aria-label="Volume"
                      className="h-1 flex-1 cursor-pointer accent-[var(--echo-wave-active)]"
                    />
                  </div>
                  {trackId && (
                    <Link
                      to={`${ROUTES.SONG_DETAIL}/${trackId}`}
                      onClick={() => {
                        setMenuOpen(false)
                        setExpanded(false)
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-echo-text hover:bg-[var(--echo-hover)]"
                    >
                      <Info className="h-3.5 w-3.5 text-echo-muted" />
                      <span>Song details</span>
                    </Link>
                  )}
                  {uploaderId && (
                    <Link
                      to={`${ROUTES.UPLOADERS}/${uploaderId}`}
                      onClick={() => {
                        setMenuOpen(false)
                        setExpanded(false)
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-echo-text hover:bg-[var(--echo-hover)]"
                    >
                      <UserCheck className="h-3.5 w-3.5 text-echo-muted" />
                      <span>Uploader profile</span>
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      toggleQueueOpen()
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-echo-text hover:bg-[var(--echo-hover)]"
                  >
                    <ListMusic className="h-3.5 w-3.5 text-echo-muted" />
                    <span>Open play queue ({queueCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      toggleRepeat()
                      setMenuOpen(false)
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-echo-text hover:bg-[var(--echo-hover)]"
                  >
                    <RepeatIcon className="h-3.5 w-3.5 text-echo-muted" />
                    <span>Repeat: {repeatMode}</span>
                  </button>
                  {currentTrack.youtubeUrl && (
                    <a
                      href={currentTrack.youtubeUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => setMenuOpen(false)}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-echo-text hover:bg-[var(--echo-hover)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-echo-muted" />
                      <span>Watch on YouTube</span>
                    </a>
                  )}
                </div>
              )}
            </div>

            <ErrorMessage message={error} className="w-full" />

            <SeekBar
              variant="waveform"
              trackId={trackId}
              currentTime={currentTime}
              duration={duration}
              onSeek={seek}
            />

            <div className="flex w-full items-center justify-between px-1 pt-1">
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleShuffle}
                aria-label="Toggle shuffle"
                className={cn(
                  'h-11 w-11 rounded-full',
                  shuffleMode ? 'text-echo-primary' : 'text-echo-muted/70',
                )}
              >
                <Shuffle className="h-5 w-5" />
              </Button>

              <Button
                variant="ghost"
                size="icon"
                onClick={previous}
                aria-label="Previous track"
                className="h-12 w-12 rounded-full text-echo-text"
              >
                <SkipBack className="h-6 w-6 fill-current" />
              </Button>

              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="flex h-16 w-16 cursor-pointer items-center justify-center rounded-full bg-[var(--echo-player-cta-bg)] text-[var(--echo-player-cta-text)] shadow-xl shadow-black/20 dark:shadow-black/50 transition-transform active:scale-95 hover:scale-[1.03]"
              >
                {isPlaying ? (
                  <Pause className="h-6 w-6 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-6 w-6 fill-current" />
                )}
              </button>

              <Button
                variant="ghost"
                size="icon"
                onClick={next}
                aria-label="Next track"
                className="h-12 w-12 rounded-full text-echo-text"
              >
                <SkipForward className="h-6 w-6 fill-current" />
              </Button>

              <Button
                variant="ghost"
                size="icon"
                onClick={toggleRepeat}
                aria-label={`Repeat mode: ${repeatMode}`}
                className={cn(
                  'h-11 w-11 rounded-full',
                  repeatMode !== 'off' ? 'text-echo-primary' : 'text-echo-muted/70',
                )}
              >
                <RepeatIcon className="h-5 w-5" />
              </Button>
            </div>
          </div>

          <div className="h-1 shrink-0" />
        </motion.div>
      )}
    </AnimatePresence>
  )
}
