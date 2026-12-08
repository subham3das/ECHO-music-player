import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ChevronDown,
  ExternalLink,
  Info,
  ListMusic,
  ListPlus,
  MessageSquareQuote,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Timer,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { useToast } from '../../hooks/useToast'
import { usePlayerStore } from '../../store/playerStore.js'
import { formatSleepCountdown, useSleepTimerStore } from '../../store/sleepTimerStore.js'
import { resolveArtworkUrl } from '../../utils/artwork.js'
import { useDynamicArtworkColor } from '../../utils/artworkColor.js'
import { saveEchoMixTrackToEcho } from '../../utils/autoMix.js'
import { cn } from '../../utils/cn'
import { triggerHaptic } from '../../utils/haptics.js'
import { isMongoObjectId } from '../../utils/mongoId.js'
import { shareTrack } from '../../utils/trackShare.js'
import { FavoriteButton } from '../common/FavoriteButton'
import { LibraryButton } from '../common/LibraryButton'
import { AddToPlaylistModal } from '../playlist/AddToPlaylistModal'
import { ErrorMessage } from '../ui'
import { LivingArtworkStage } from './LivingArtworkStage'
import { SeekBar } from './SeekBar'
import { SleepTimerModal } from './SleepTimerModal'

function MotionPlayerButton({
  onClick,
  ariaLabel,
  title,
  className,
  children,
  haptic = 'light',
}) {
  const [rippleKey, setRippleKey] = useState(0)

  const handleClick = (e) => {
    triggerHaptic(haptic)
    setRippleKey((k) => k + 1)
    onClick?.(e)
  }

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.86 }}
      whileHover={{ scale: 1.06 }}
      transition={{ type: 'spring', stiffness: 460, damping: 24 }}
      onClick={handleClick}
      aria-label={ariaLabel}
      title={title}
      className={cn(
        'relative flex shrink-0 touch-manipulation cursor-pointer items-center justify-center overflow-hidden rounded-full select-none',
        className,
      )}
    >
      {rippleKey > 0 && (
        <motion.span
          key={rippleKey}
          aria-hidden="true"
          initial={{ opacity: 0.38, scale: 0.25 }}
          animate={{ opacity: 0, scale: 1.55 }}
          transition={{ duration: 0.42, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-0 rounded-full bg-white/30"
        />
      )}
      {children}
    </motion.button>
  )
}

export function ExpandedPlayer() {
  const isExpanded = usePlayerStore((state) => state.isExpanded)
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const queueCount = usePlayerStore((state) => state.queue.length)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const currentTime = usePlayerStore((state) => state.currentTime)
  const bufferedTime = usePlayerStore((state) => state.bufferedTime)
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
  const [sleepModalOpen, setSleepModalOpen] = useState(false)
  const [playlistTrack, setPlaylistTrack] = useState(null)
  const [savingToEcho, setSavingToEcho] = useState(false)
  const [lyricsTrackId, setLyricsTrackId] = useState(null)
  const [dragOffsetY, setDragOffsetY] = useState(0)

  const containerRef = useRef(null)
  const menuRef = useRef(null)
  const swipeStartYRef = useRef(null)
  const pointerRef = useRef({ x: 0, y: 0 })

  const palette = useDynamicArtworkColor(currentTrack)
  const artworkUrl = resolveArtworkUrl(currentTrack)

  const sleepMode = useSleepTimerStore((state) => state.mode)
  const sleepRemainingMs = useSleepTimerStore((state) => state.remainingMs)
  const toast = useToast()

  const RepeatIcon = repeatMode === 'one' ? Repeat1 : Repeat
  const trackId = currentTrack?.id || currentTrack?._id
  const showLyrics = Boolean(trackId && lyricsTrackId === trackId)
  const uploaderId = currentTrack?.uploadedBy?._id || currentTrack?.uploadedBy?.id
  const isYoutube = currentTrack?.type === 'youtube'
  const isUnsavedMixTrack = Boolean(
    isYoutube && trackId && !isMongoObjectId(trackId) && currentTrack?.youtubeId,
  )

  const handleSaveToEcho = async () => {
    if (!currentTrack || savingToEcho) return
    triggerHaptic('light')
    setSavingToEcho(true)
    try {
      await saveEchoMixTrackToEcho(currentTrack)
      toast.success('Added to Echo', `${currentTrack.title} saved to Community Links.`)
    } catch {
      toast.error('Save failed', 'Could not add song to Echo.')
    } finally {
      setSavingToEcho(false)
    }
  }

  const handleOpenAddToPlaylist = async () => {
    if (!currentTrack) return
    setMenuOpen(false)
    try {
      if (!isMongoObjectId(trackId) && currentTrack.youtubeId) {
        const saved = await saveEchoMixTrackToEcho(currentTrack)
        if (saved) {
          setPlaylistTrack(saved)
          return
        }
      }
      setPlaylistTrack(currentTrack)
    } catch {
      toast.error('Playlist unavailable', 'Could not prepare track for playlist.')
    }
  }

  useEffect(() => {
    if (!menuOpen) return undefined
    const handleOutside = (e) => {
      if (!menuRef.current?.contains(e.target)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [menuOpen])

  useEffect(() => {
    if (!isExpanded || !currentTrack) return undefined
    const html = document.documentElement
    const body = document.body
    const prevHtmlOverflow = html.style.overflow
    const prevBodyOverflow = body.style.overflow
    const prevBodyOverscroll = body.style.overscrollBehavior
    html.style.overflow = 'hidden'
    body.style.overflow = 'hidden'
    body.style.overscrollBehavior = 'none'
    return () => {
      html.style.overflow = prevHtmlOverflow
      body.style.overflow = prevBodyOverflow
      body.style.overscrollBehavior = prevBodyOverscroll
    }
  }, [isExpanded, currentTrack])

  const handleTouchStart = (e) => {
    if (e.target?.closest?.('input,button,a,[role="slider"],[aria-label="Playback progress"]')) {
      swipeStartYRef.current = null
      return
    }
    if ((containerRef.current?.scrollTop ?? 0) > 2) {
      swipeStartYRef.current = null
      return
    }
    swipeStartYRef.current = e.touches?.[0]?.clientY ?? null
  }

  const handleTouchMove = (e) => {
    if (swipeStartYRef.current === null) return
    const currentY = e.touches?.[0]?.clientY ?? swipeStartYRef.current
    const delta = currentY - swipeStartYRef.current
    if (delta > 8) {
      setDragOffsetY(Math.min(220, delta - 8))
    } else {
      setDragOffsetY(0)
    }
  }

  const handleTouchEnd = () => {
    if (dragOffsetY > 90) {
      setDragOffsetY(0)
      swipeStartYRef.current = null
      setMenuOpen(false)
      setExpanded(false)
      return
    }
    setDragOffsetY(0)
    swipeStartYRef.current = null
  }

  const controlGlassClass = isYoutube
    ? 'bg-black/35 text-white hover:bg-black/55'
    : 'bg-white/[0.06] text-echo-text hover:bg-white/[0.12]'

  return (
    <>
      <AnimatePresence>
        {isExpanded && currentTrack && (
          <motion.div
            ref={containerRef}
            initial={{ opacity: 0, y: 36 }}
            animate={{ opacity: 1, y: dragOffsetY }}
            exit={{ opacity: 0, y: 28 }}
            transition={dragOffsetY > 0 ? { duration: 0 } : { duration: 0.24, ease: 'easeOut' }}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchEnd}
            style={
              isYoutube
                ? undefined
                : {
                    backgroundColor: '#0a0a0f',
                    backgroundImage: `radial-gradient(circle at 50% 0%, ${palette.primaryRgba}, transparent 68%)`,
                  }
            }
            role="dialog"
            aria-modal="true"
            aria-label="Expanded audio player"
            className={cn(
              'fixed inset-x-0 top-0 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] md:inset-0 z-[52] flex flex-col justify-between overflow-y-auto overflow-x-hidden overscroll-none px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-4 sm:px-8 sm:pt-5 sm:pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
              isYoutube ? 'bg-transparent' : 'bg-echo-bg',
            )}
          >
            {/* Layer 1: Dynamic animated blurred artwork gradient background */}
            <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-20 overflow-hidden">
              {!isYoutube && (
                <AnimatePresence mode="sync">
                  {artworkUrl && (
                    <motion.img
                      key={`bg-art-${artworkUrl}`}
                      src={artworkUrl}
                      alt=""
                      initial={{ opacity: 0, scale: 1.14 }}
                      animate={{
                        opacity: isPlaying ? 0.3 : 0.2,
                        scale: isPlaying ? [1.14, 1.22, 1.14] : 1.14,
                      }}
                      exit={{ opacity: 0 }}
                      transition={{
                        opacity: { duration: 0.85 },
                        scale: isPlaying
                          ? { duration: 13, repeat: Infinity, ease: 'easeInOut' }
                          : { duration: 0.6 },
                      }}
                      className="absolute inset-0 h-full w-full object-cover blur-3xl saturate-150"
                    />
                  )}
                </AnimatePresence>
              )}

              <AnimatePresence mode="sync">
                <motion.div
                  key={`grad-${trackId || 'idle'}-${palette.accentHex}`}
                  initial={{ opacity: 0 }}
                  animate={{
                    opacity: isPlaying ? [0.78, 0.96, 0.78] : 0.65,
                    scale: isPlaying ? [1, 1.09, 1] : 1,
                    x: isPlaying ? [-10, 10, -10] : 0,
                  }}
                  exit={{ opacity: 0 }}
                  transition={{
                    opacity: isPlaying
                      ? { duration: 6.5, repeat: Infinity, ease: 'easeInOut' }
                      : { duration: 0.7 },
                    scale: isPlaying
                      ? { duration: 10, repeat: Infinity, ease: 'easeInOut' }
                      : { duration: 0.6 },
                    x: isPlaying
                      ? { duration: 14, repeat: Infinity, ease: 'easeInOut' }
                      : { duration: 0.6 },
                  }}
                  style={{
                    backgroundImage: `radial-gradient(640px circle at 48% 24%, ${palette.primaryRgba}, transparent 64%), radial-gradient(540px circle at 80% 78%, ${palette.secondaryRgba}, transparent 60%)`,
                  }}
                  className="absolute inset-0"
                />
              </AnimatePresence>

              <div
                className={cn(
                  'absolute inset-0',
                  isYoutube
                    ? 'bg-gradient-to-b from-black/30 via-black/25 to-black/70'
                    : 'bg-gradient-to-b from-black/40 via-black/30 to-black/80',
                )}
              />
            </div>

            <div className="relative z-10 mx-auto mb-1 h-1 w-10 shrink-0 rounded-full bg-white/25 md:hidden" />

            {/* Top Header */}
            <div className="relative z-20 mx-auto grid w-full max-w-lg grid-cols-[1fr_auto_1fr] items-center gap-2">
              <div className="flex justify-start">
                <MotionPlayerButton
                  onClick={() => {
                    setMenuOpen(false)
                    setExpanded(false)
                  }}
                  ariaLabel="Collapse player"
                  className={cn('h-10 w-10', controlGlassClass)}
                >
                  <ChevronDown className="h-5 w-5" />
                </MotionPlayerButton>
              </div>

              <span
                className={cn(
                  'text-center text-xs font-semibold uppercase tracking-[0.16em]',
                  isYoutube
                    ? 'text-white/95 [text-shadow:0_1px_8px_rgba(0,0,0,0.9)]'
                    : 'text-echo-text/90',
                )}
              >
                Now Playing
              </span>

              <div ref={menuRef} className="relative flex items-center justify-end gap-1.5">
                <MotionPlayerButton
                  onClick={() =>
                    setLyricsTrackId((prev) => (prev === trackId ? null : trackId || null))
                  }
                  ariaLabel={showLyrics ? 'Show album artwork' : 'Show lyrics slot'}
                  title="Lyrics"
                  className={cn(
                    'h-9 w-9',
                    showLyrics ? 'bg-echo-primary text-white shadow-sm' : controlGlassClass,
                  )}
                >
                  <MessageSquareQuote className="h-4 w-4" />
                </MotionPlayerButton>

                <MotionPlayerButton
                  onClick={() => {
                    setMenuOpen(false)
                    setSleepModalOpen(true)
                  }}
                  ariaLabel="Sleep timer"
                  className={cn(
                    'h-9 gap-1.5 px-2.5 text-xs font-semibold',
                    sleepMode ? 'bg-echo-primary text-white shadow-sm' : controlGlassClass,
                  )}
                >
                  <Timer className="h-4 w-4 shrink-0" />
                  {sleepMode === 'duration' && (
                    <span className="tabular-nums">{formatSleepCountdown(sleepRemainingMs)}</span>
                  )}
                  {sleepMode === 'end_of_song' && <span className="hidden sm:inline">End</span>}
                </MotionPlayerButton>

                <MotionPlayerButton
                  onClick={() => setMenuOpen((prev) => !prev)}
                  ariaLabel="Track options"
                  className={cn('h-9 w-9', controlGlassClass)}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </MotionPlayerButton>

                {menuOpen && (
                  <div className="absolute right-0 top-11 z-40 w-56 rounded-2xl border border-echo-border bg-echo-surface p-2 shadow-2xl shadow-black/25 dark:shadow-black/65">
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
                    <button
                      type="button"
                      onClick={handleOpenAddToPlaylist}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-echo-text hover:bg-[var(--echo-hover)]"
                    >
                      <ListPlus className="h-3.5 w-3.5 text-echo-primary" />
                      <span>Add to playlist</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        shareTrack(currentTrack, toast)
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-echo-text hover:bg-[var(--echo-hover)]"
                    >
                      <Share2 className="h-3.5 w-3.5 text-echo-secondary" />
                      <span>Share song</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        setSleepModalOpen(true)
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-echo-text hover:bg-[var(--echo-hover)]"
                    >
                      <span className="flex items-center gap-2">
                        <Timer className="h-3.5 w-3.5 text-echo-primary" />
                        <span>Sleep timer</span>
                      </span>
                      {sleepMode === 'duration' && (
                        <span className="text-[11px] font-semibold tabular-nums text-echo-primary">
                          {formatSleepCountdown(sleepRemainingMs)}
                        </span>
                      )}
                      {sleepMode === 'end_of_song' && (
                        <span className="text-[11px] font-semibold text-echo-primary">Track end</span>
                      )}
                    </button>
                    {trackId && isMongoObjectId(trackId) && (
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
            </div>

            {/* Layers 2-6: Centerpiece Artwork Stage + Metadata + Symmetrical Controls */}
            <div className="relative z-10 mx-auto my-auto flex w-full max-w-lg flex-col items-center gap-4 py-2 sm:gap-5">
              <LivingArtworkStage
                track={currentTrack}
                palette={palette}
                isPlaying={isPlaying}
                isBuffering={isBuffering}
                isYoutube={isYoutube}
                isActive={isExpanded}
                showLyrics={showLyrics}
                pointerRef={pointerRef}
              />

              <div className="flex w-full max-w-md flex-col items-center gap-3 text-center">
                <div className="w-full min-w-0 px-2">
                  <span
                    className={cn(
                      'mb-1.5 inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold',
                      isYoutube
                        ? 'border border-white/20 bg-black/55 text-white shadow-sm'
                        : 'bg-echo-secondary/15 text-echo-secondary',
                    )}
                  >
                    {isYoutube ? '▶ YouTube' : '🎵 Echo'}
                  </span>
                  <h2
                    className={cn(
                      'truncate text-[22px] sm:text-2xl font-bold tracking-tight',
                      isYoutube
                        ? 'text-white [text-shadow:0_2px_10px_rgba(0,0,0,0.95)]'
                        : 'text-echo-text',
                    )}
                  >
                    {currentTrack.title}
                  </h2>
                  <p
                    className={cn(
                      'mt-1 truncate text-sm',
                      isYoutube
                        ? 'font-medium text-white/95 [text-shadow:0_1px_8px_rgba(0,0,0,0.95)]'
                        : 'text-echo-muted',
                    )}
                  >
                    {currentTrack.artist || 'Unknown Artist'}
                  </p>
                  {isYoutube ? (
                    <div className="mt-1.5 flex flex-col items-center gap-1.5">
                      <p className="inline-block rounded-full bg-black/50 px-2.5 py-0.5 text-[11px] font-medium text-white/95">
                        {currentTrack.sharedBy?.name ? `Shared by ${currentTrack.sharedBy.name} · ` : ''}
                        {isUnsavedMixTrack ? 'Auto Mix · ' : ''}
                        Foreground playback
                      </p>
                      {isUnsavedMixTrack && (
                        <button
                          type="button"
                          disabled={savingToEcho}
                          onClick={handleSaveToEcho}
                          className="inline-flex touch-manipulation cursor-pointer items-center gap-1 rounded-full bg-echo-primary px-3 py-1 text-[11px] font-semibold text-white shadow-sm transition-transform active:scale-95 hover:opacity-95 disabled:opacity-60"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>{savingToEcho ? 'Adding...' : 'Add to Echo'}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    currentTrack.uploadedBy?.name && (
                      <p className="mt-1 truncate text-[11px] text-echo-muted/80">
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

                {/* Symmetrical 5-action quick bar */}
                <div className="mx-auto grid w-full max-w-xs grid-cols-5 items-center justify-items-center gap-1 pt-0.5">
                  <FavoriteButton
                    track={currentTrack}
                    size="lg"
                    className={controlGlassClass}
                  />
                  <LibraryButton
                    track={currentTrack}
                    size="lg"
                    className={controlGlassClass}
                  />
                  <MotionPlayerButton
                    onClick={handleOpenAddToPlaylist}
                    ariaLabel="Add to playlist"
                    title="Add to playlist"
                    className={cn('h-10 w-10', controlGlassClass)}
                  >
                    <ListPlus className="h-5 w-5" />
                  </MotionPlayerButton>
                  <MotionPlayerButton
                    onClick={toggleQueueOpen}
                    ariaLabel="Open queue"
                    title="Play queue"
                    className={cn('h-10 w-10', controlGlassClass)}
                  >
                    <ListMusic className="h-5 w-5" />
                    {queueCount > 0 && (
                      <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--echo-player-cta-bg)] px-1 text-[10px] font-bold text-[var(--echo-player-cta-text)]">
                        {queueCount}
                      </span>
                    )}
                  </MotionPlayerButton>
                  <MotionPlayerButton
                    onClick={() => shareTrack(currentTrack, toast)}
                    ariaLabel="Share song"
                    title="Share"
                    className={cn('h-10 w-10', controlGlassClass)}
                  >
                    <Share2 className="h-5 w-5" />
                  </MotionPlayerButton>
                </div>
              </div>

              <ErrorMessage message={error} className="w-full max-w-md" />

              {/* Modern Progress Bar with buffered progress, soft glow, draggable thumb */}
              <div className="w-full max-w-md px-1">
                <SeekBar
                  variant="modern"
                  trackId={trackId}
                  currentTime={currentTime}
                  bufferedTime={bufferedTime}
                  duration={duration}
                  accentColor={palette.accentHex}
                  highContrast={isYoutube}
                  onSeek={seek}
                />
              </div>

              {/* Symmetrical Transport Controls */}
              <div className="mx-auto grid w-full max-w-sm grid-cols-5 items-center justify-items-center pt-1">
                <MotionPlayerButton
                  onClick={toggleShuffle}
                  ariaLabel="Toggle shuffle"
                  className={cn(
                    'h-11 w-11',
                    isYoutube
                      ? shuffleMode
                        ? 'bg-white text-black hover:bg-white/90'
                        : 'bg-black/35 text-white hover:bg-black/55'
                      : shuffleMode
                        ? 'bg-echo-primary/15 text-echo-primary'
                        : 'text-echo-muted hover:bg-white/[0.08] hover:text-echo-text',
                  )}
                >
                  <Shuffle className="h-5 w-5" />
                </MotionPlayerButton>

                <MotionPlayerButton
                  onClick={previous}
                  ariaLabel="Previous track"
                  className={cn('h-12 w-12', controlGlassClass)}
                >
                  <SkipBack className="h-6 w-6 fill-current" />
                </MotionPlayerButton>

                <MotionPlayerButton
                  onClick={togglePlay}
                  haptic="medium"
                  ariaLabel={isPlaying ? 'Pause' : 'Play'}
                  className="h-16 w-16 bg-[var(--echo-player-cta-bg)] text-[var(--echo-player-cta-text)] shadow-xl shadow-black/30 dark:shadow-black/60"
                >
                  {isPlaying ? (
                    <Pause className="h-6 w-6 fill-current" />
                  ) : (
                    <Play className="ml-0.5 h-6 w-6 fill-current" />
                  )}
                </MotionPlayerButton>

                <MotionPlayerButton
                  onClick={next}
                  ariaLabel="Next track"
                  className={cn('h-12 w-12', controlGlassClass)}
                >
                  <SkipForward className="h-6 w-6 fill-current" />
                </MotionPlayerButton>

                <MotionPlayerButton
                  onClick={toggleRepeat}
                  ariaLabel={`Repeat mode: ${repeatMode}`}
                  className={cn(
                    'h-11 w-11',
                    isYoutube
                      ? repeatMode !== 'off'
                        ? 'bg-white text-black hover:bg-white/90'
                        : 'bg-black/35 text-white hover:bg-black/55'
                      : repeatMode !== 'off'
                        ? 'bg-echo-primary/15 text-echo-primary'
                        : 'text-echo-muted hover:bg-white/[0.08] hover:text-echo-text',
                  )}
                >
                  <RepeatIcon className="h-5 w-5" />
                </MotionPlayerButton>
              </div>
            </div>

            <div className="relative z-10 mx-auto hidden w-full max-w-md items-center justify-center pb-1 md:flex">
              <div
                className={cn(
                  'flex items-center gap-3 rounded-full border px-4 py-2 shadow-lg backdrop-blur-md',
                  isYoutube
                    ? 'border-white/20 bg-black/50 text-white'
                    : 'border-echo-border bg-echo-surface/85 text-echo-text',
                )}
              >
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted || volume === 0 ? 'Unmute sound' : 'Mute sound'}
                  className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/10"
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
                  aria-label="Volume control"
                  className={cn(
                    'h-1.5 w-32 cursor-pointer',
                    isYoutube ? 'accent-white' : 'accent-[var(--echo-wave-active)]',
                  )}
                />
                <span className="w-9 text-right text-[11px] font-medium tabular-nums">
                  {Math.round((isMuted ? 0 : volume) * 100)}%
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <SleepTimerModal isOpen={sleepModalOpen} onClose={() => setSleepModalOpen(false)} />
      <AddToPlaylistModal
        track={playlistTrack}
        isOpen={Boolean(playlistTrack)}
        onClose={() => setPlaylistTrack(null)}
      />
    </>
  )
}
