import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion'
import {
  ExternalLink,
  Info,
  ListMusic,
  ListPlus,
  Maximize2,
  MessageSquareQuote,
  Minimize2,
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
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { useToast } from '../../hooks/useToast'
import { usePlayerStore } from '../../store/playerStore.js'
import { formatSleepCountdown, useSleepTimerStore } from '../../store/sleepTimerStore.js'
import { resolveArtworkUrl } from '../../utils/artwork.js'
import { useDynamicArtworkColor } from '../../utils/artworkColor.js'
import { saveEchoMixTrackToEcho } from '../../utils/autoMix.js'
import { cn } from '../../utils/cn'
import { formatDuration } from '../../utils/format'
import { isMongoObjectId } from '../../utils/mongoId.js'
import { shareTrack } from '../../utils/trackShare.js'
import { FavoriteButton } from '../common/FavoriteButton'
import { LibraryButton } from '../common/LibraryButton'
import { AddToPlaylistModal } from '../playlist/AddToPlaylistModal'
import { ErrorMessage } from '../ui'
import { DesktopRightPanel } from './DesktopRightPanel'
import { LivingArtworkStage } from './LivingArtworkStage'
import { MotionPlayerButton } from './MotionPlayerButton'
import { PlayerArtwork } from './PlayerArtwork'
import { SeekBar } from './SeekBar'
import { SleepTimerModal } from './SleepTimerModal'

function resolveQualityLabel(track, isYoutube) {
  if (isYoutube) return 'YouTube HD'
  const mime = String(track?.mimeType || '').toLowerCase()
  if (mime.includes('flac')) return 'Lossless · FLAC'
  if (mime.includes('wav')) return 'Lossless · WAV'
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return 'Echo · AAC'
  return 'Echo · Audio'
}

const MORPH_SPRING = { type: 'spring', stiffness: 280, damping: 28, mass: 0.9 }

export function DesktopPlayerShell() {
  const isDesktop = useMediaQuery('(min-width: 1024px)')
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
  const resetPlayer = usePlayerStore((state) => state.resetPlayer)

  const [rightTab, setRightTab] = useState('queue')
  const [menuOpen, setMenuOpen] = useState(false)
  const [sleepModalOpen, setSleepModalOpen] = useState(false)
  const [playlistTrack, setPlaylistTrack] = useState(null)
  const [savingToEcho, setSavingToEcho] = useState(false)

  const menuRef = useRef(null)
  const pointerRef = useRef({ x: 0, y: 0 })

  const palette = useDynamicArtworkColor(currentTrack)
  const artworkUrl = resolveArtworkUrl(currentTrack)
  const sleepMode = useSleepTimerStore((state) => state.mode)
  const sleepRemainingMs = useSleepTimerStore((state) => state.remainingMs)
  const toast = useToast()

  useEffect(() => {
    if (!menuOpen) return undefined
    const handleOutside = (e) => {
      if (!menuRef.current?.contains(e.target)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [menuOpen])

  useEffect(() => {
    if (!isDesktop || !isExpanded || !currentTrack) return undefined
    const html = document.documentElement
    const body = document.body
    const prevHtmlOverflow = html.style.overflow
    const prevBodyOverflow = body.style.overflow
    html.style.overflow = 'hidden'
    body.style.overflow = 'hidden'
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
        setExpanded(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      html.style.overflow = prevHtmlOverflow
      body.style.overflow = prevBodyOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isDesktop, isExpanded, currentTrack, setExpanded])

  if (!isDesktop || !currentTrack) return null

  const trackId = currentTrack.id || currentTrack._id
  const uploaderId = currentTrack.uploadedBy?._id || currentTrack.uploadedBy?.id
  const isYoutube = currentTrack.type === 'youtube'
  const isUnsavedMixTrack = Boolean(
    isYoutube && trackId && !isMongoObjectId(trackId) && currentTrack.youtubeId,
  )
  const RepeatIcon = repeatMode === 'one' ? Repeat1 : Repeat
  const qualityLabel = resolveQualityLabel(currentTrack, isYoutube)

  const handleSaveToEcho = async () => {
    if (savingToEcho) return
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

  return (
    <LayoutGroup id="echo-desktop-player">
      <AnimatePresence mode="wait">
        {!isExpanded ? (
          <motion.div
            key="desktop-mini"
            layoutId="echo-desktop-surface"
            initial={{ opacity: 0, y: 28, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.92 }}
            transition={MORPH_SPRING}
            aria-label="Desktop mini player"
            style={{
              boxShadow: `0 22px 48px -12px rgba(0,0,0,0.65), 0 0 0 1px ${palette.primaryRgba}`,
            }}
            className="fixed bottom-5 right-6 z-40 w-[392px] overflow-hidden rounded-2xl border border-white/15 bg-[#121218]/88 text-white backdrop-blur-2xl"
          >
            <div
              aria-hidden="true"
              style={{
                backgroundImage: `radial-gradient(260px circle at 12% 30%, ${palette.primaryRgba}, transparent 72%)`,
              }}
              className="pointer-events-none absolute inset-0"
            />

            <div className="relative z-10 flex items-center justify-between gap-3 px-3.5 pt-3 pb-2.5">
              <button
                type="button"
                onClick={() => setExpanded(true)}
                aria-label="Expand player"
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
              >
                <motion.div layoutId="echo-desktop-artwork" transition={MORPH_SPRING} className="shrink-0">
                  <PlayerArtwork
                    track={currentTrack}
                    isBuffering={isBuffering}
                    size="sm"
                    spinning={isPlaying}
                    spinActive={isPlaying}
                    className="h-12 w-12 rounded-xl"
                  />
                </motion.div>

                <div className="min-w-0 flex-1">
                  <motion.p
                    layoutId="echo-desktop-title"
                    transition={MORPH_SPRING}
                    className="truncate text-sm font-semibold text-white"
                  >
                    {currentTrack.title}
                  </motion.p>
                  <p className="truncate text-xs text-white/65">
                    {currentTrack.artist || 'Unknown Artist'}
                  </p>
                </div>
              </button>

              <div className="flex shrink-0 items-center gap-1">
                <FavoriteButton track={currentTrack} size="sm" className="text-white/75 hover:text-white" />

                <MotionPlayerButton
                  onClick={previous}
                  ariaLabel="Previous track"
                  className="h-8 w-8 text-white/80 hover:bg-white/10 hover:text-white"
                >
                  <SkipBack className="h-4 w-4 fill-current" />
                </MotionPlayerButton>

                <motion.div layoutId="echo-desktop-play" transition={MORPH_SPRING}>
                  <MotionPlayerButton
                    onClick={togglePlay}
                    haptic="medium"
                    ariaLabel={isPlaying ? 'Pause' : 'Play'}
                    className="h-9 w-9 bg-white text-black shadow-md hover:bg-white/95"
                  >
                    {isPlaying ? (
                      <Pause className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="ml-0.5 h-4 w-4 fill-current" />
                    )}
                  </MotionPlayerButton>
                </motion.div>

                <MotionPlayerButton
                  onClick={next}
                  ariaLabel="Next track"
                  className="h-8 w-8 text-white/80 hover:bg-white/10 hover:text-white"
                >
                  <SkipForward className="h-4 w-4 fill-current" />
                </MotionPlayerButton>

                <MotionPlayerButton
                  onClick={() => setExpanded(true)}
                  ariaLabel="Expand desktop player"
                  title="Expand"
                  className="h-8 w-8 text-white/75 hover:bg-white/10 hover:text-white"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </MotionPlayerButton>

                <MotionPlayerButton
                  onClick={resetPlayer}
                  ariaLabel="Close mini player"
                  title="Close player"
                  className="h-8 w-8 text-white/55 hover:bg-white/10 hover:text-rose-300"
                >
                  <X className="h-3.5 w-3.5" />
                </MotionPlayerButton>
              </div>
            </div>

            <div className="relative z-10 px-3.5 pb-2">
              <SeekBar
                variant="modern"
                trackId={trackId}
                currentTime={currentTime}
                bufferedTime={bufferedTime}
                duration={duration}
                accentColor={palette.accentHex}
                showTimes={false}
                highContrast
                onSeek={seek}
              />
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="desktop-full"
            layoutId="echo-desktop-surface"
            initial={{ opacity: 0.7 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={MORPH_SPRING}
            role="dialog"
            aria-modal="true"
            aria-label="Echo desktop music player"
            className={cn(
              'fixed inset-0 z-[55] flex flex-col justify-between overflow-hidden text-white',
              isYoutube ? 'bg-transparent' : 'bg-[#09090d]',
            )}
          >
            {/* Dynamic Blurred Fullscreen Gradient Backdrop */}
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4 }}
              className="pointer-events-none fixed inset-0 -z-20 overflow-hidden"
            >
              {!isYoutube && (
                <AnimatePresence mode="sync">
                  {artworkUrl && (
                    <motion.img
                      key={`desk-bg-${artworkUrl}`}
                      src={artworkUrl}
                      alt=""
                      initial={{ opacity: 0, scale: 1.15 }}
                      animate={{
                        opacity: isPlaying ? 0.28 : 0.18,
                        scale: isPlaying ? [1.14, 1.22, 1.14] : 1.14,
                      }}
                      exit={{ opacity: 0 }}
                      transition={{
                        opacity: { duration: 0.85 },
                        scale: isPlaying ? { duration: 15, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.6 },
                      }}
                      className="absolute inset-0 h-full w-full object-cover blur-3xl saturate-150"
                    />
                  )}
                </AnimatePresence>
              )}

              <AnimatePresence mode="sync">
                <motion.div
                  key={`desk-grad-${trackId}-${palette.accentHex}`}
                  initial={{ opacity: 0 }}
                  animate={{
                    opacity: isPlaying ? [0.8, 0.98, 0.8] : 0.65,
                    scale: isPlaying ? [1, 1.08, 1] : 1,
                  }}
                  exit={{ opacity: 0 }}
                  transition={{
                    opacity: isPlaying ? { duration: 7, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.6 },
                    scale: isPlaying ? { duration: 12, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.6 },
                  }}
                  style={{
                    backgroundImage: `radial-gradient(760px circle at 22% 45%, ${palette.primaryRgba}, transparent 62%), radial-gradient(680px circle at 78% 60%, ${palette.secondaryRgba}, transparent 60%)`,
                  }}
                  className="absolute inset-0"
                />
              </AnimatePresence>

              <div
                className={cn(
                  'absolute inset-0',
                  isYoutube
                    ? 'bg-gradient-to-b from-black/25 via-black/15 to-black/60'
                    : 'bg-gradient-to-b from-black/45 via-black/35 to-black/80',
                )}
              />
            </motion.div>

            {/* Top Bar */}
            <header className="relative z-20 mx-auto flex w-full max-w-7xl items-center justify-between px-8 pt-6 pb-2">
              <div className="flex items-center gap-2.5">
                <span className="rounded-full border border-white/15 bg-white/8 px-3 py-1 text-[11px] font-semibold tracking-wide text-white/90 backdrop-blur-md">
                  {isYoutube ? '▶ YouTube · Living Player' : '🎵 Echo · Living Player'}
                </span>
                {sleepMode && (
                  <button
                    type="button"
                    onClick={() => setSleepModalOpen(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-echo-primary/90 px-3 py-1 text-[11px] font-semibold text-white"
                  >
                    <Timer className="h-3.5 w-3.5" />
                    {sleepMode === 'duration' ? formatSleepCountdown(sleepRemainingMs) : 'End of song'}
                  </button>
                )}
              </div>

              <div ref={menuRef} className="relative flex items-center gap-2">
                <MotionPlayerButton
                  onClick={() => setMenuOpen((prev) => !prev)}
                  ariaLabel="More track options"
                  className="h-10 w-10 bg-white/10 text-white hover:bg-white/18"
                >
                  <MoreHorizontal className="h-5 w-5" />
                </MotionPlayerButton>

                <MotionPlayerButton
                  onClick={() => {
                    setMenuOpen(false)
                    setExpanded(false)
                  }}
                  ariaLabel="Minimize to mini player"
                  title="Minimize"
                  className="h-10 gap-2 bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/18"
                >
                  <Minimize2 className="h-4 w-4" />
                  <span>Minimize</span>
                </MotionPlayerButton>

                {menuOpen && (
                  <div className="absolute right-0 top-12 z-40 w-56 rounded-2xl border border-white/15 bg-[#15151d]/95 p-2 shadow-2xl backdrop-blur-xl">
                    {trackId && isMongoObjectId(trackId) && (
                      <Link
                        to={`${ROUTES.SONG_DETAIL}/${trackId}`}
                        onClick={() => {
                          setMenuOpen(false)
                          setExpanded(false)
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-white/90 hover:bg-white/10"
                      >
                        <Info className="h-3.5 w-3.5 text-white/60" />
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
                        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-white/90 hover:bg-white/10"
                      >
                        <UserCheck className="h-3.5 w-3.5 text-white/60" />
                        <span>Uploader profile</span>
                      </Link>
                    )}
                    {currentTrack.youtubeUrl && (
                      <a
                        href={currentTrack.youtubeUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => setMenuOpen(false)}
                        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-white/90 hover:bg-white/10"
                      >
                        <ExternalLink className="h-3.5 w-3.5 text-white/60" />
                        <span>Watch on YouTube</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        resetPlayer()
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-rose-300 hover:bg-rose-500/15"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Stop & close player</span>
                    </button>
                  </div>
                )}
              </div>
            </header>

            {/* 3-Panel Desktop Stage */}
            <div className="relative z-10 mx-auto grid w-full max-w-7xl flex-1 items-center gap-8 px-8 py-4 lg:grid-cols-[minmax(280px,1fr)_minmax(340px,1.05fr)_minmax(320px,1fr)]">
              {/* LEFT PANEL: Living Artwork + Song Metadata */}
              <section className="flex flex-col items-center text-center lg:items-start lg:text-left">
                <LivingArtworkStage
                  track={currentTrack}
                  palette={palette}
                  isPlaying={isPlaying}
                  isBuffering={isBuffering}
                  isYoutube={isYoutube}
                  isActive={isExpanded}
                  showLyrics={false}
                  pointerRef={pointerRef}
                  artworkLayoutId="echo-desktop-artwork"
                  artworkClassName="w-64 xl:w-80"
                />

                <div className="mt-5 w-full max-w-sm space-y-1.5">
                  <motion.h1
                    layoutId="echo-desktop-title"
                    transition={MORPH_SPRING}
                    className="truncate text-2xl font-bold tracking-tight text-white xl:text-3xl"
                  >
                    {currentTrack.title}
                  </motion.h1>
                  <p className="truncate text-sm font-medium text-white/80">
                    {currentTrack.artist || 'Unknown Artist'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-xs text-white/60 lg:justify-start">
                    {currentTrack.album && currentTrack.album !== 'Unknown Album' && (
                      <span>{currentTrack.album}</span>
                    )}
                    {duration > 0 && <span>· {formatDuration(duration)}</span>}
                    <span className="rounded-full border border-white/15 bg-white/8 px-2 py-0.5 text-[10px] font-semibold text-white/85">
                      {qualityLabel}
                    </span>
                  </div>
                </div>
              </section>

              {/* CENTER PANEL: Symmetrical Large Controls, Progress Bar, Actions, Volume */}
              <section className="flex w-full flex-col items-center justify-center gap-6 px-2">
                {isUnsavedMixTrack && (
                  <button
                    type="button"
                    disabled={savingToEcho}
                    onClick={handleSaveToEcho}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-echo-primary px-4 py-1.5 text-xs font-semibold text-white shadow-lg hover:opacity-95 disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{savingToEcho ? 'Adding...' : 'Add to Echo'}</span>
                  </button>
                )}

                {/* Quick Utility Row */}
                <div className="grid w-full max-w-md grid-cols-7 items-center justify-items-center gap-1">
                  <FavoriteButton track={currentTrack} size="lg" className="bg-white/8 text-white hover:bg-white/16" />
                  <LibraryButton track={currentTrack} size="lg" className="bg-white/8 text-white hover:bg-white/16" />
                  <MotionPlayerButton
                    onClick={handleOpenAddToPlaylist}
                    ariaLabel="Add to playlist"
                    title="Playlist"
                    className="h-10 w-10 bg-white/8 text-white hover:bg-white/16"
                  >
                    <ListPlus className="h-4.5 w-4.5" />
                  </MotionPlayerButton>
                  <MotionPlayerButton
                    onClick={() => setRightTab('queue')}
                    ariaLabel="Focus Queue tab"
                    title={`Queue (${queueCount})`}
                    className={cn(
                      'h-10 w-10',
                      rightTab === 'queue'
                        ? 'bg-white text-black'
                        : 'bg-white/8 text-white hover:bg-white/16',
                    )}
                  >
                    <ListMusic className="h-4.5 w-4.5" />
                  </MotionPlayerButton>
                  <MotionPlayerButton
                    onClick={() => setRightTab('lyrics')}
                    ariaLabel="Focus Lyrics tab"
                    title="Lyrics (future)"
                    className={cn(
                      'h-10 w-10',
                      rightTab === 'lyrics'
                        ? 'bg-white text-black'
                        : 'bg-white/8 text-white hover:bg-white/16',
                    )}
                  >
                    <MessageSquareQuote className="h-4.5 w-4.5" />
                  </MotionPlayerButton>
                  <MotionPlayerButton
                    onClick={() => setSleepModalOpen(true)}
                    ariaLabel="Sleep timer"
                    title="Sleep Timer"
                    className={cn(
                      'h-10 w-10',
                      sleepMode ? 'bg-echo-primary text-white' : 'bg-white/8 text-white hover:bg-white/16',
                    )}
                  >
                    <Timer className="h-4.5 w-4.5" />
                  </MotionPlayerButton>
                  <MotionPlayerButton
                    onClick={() => shareTrack(currentTrack, toast)}
                    ariaLabel="Share song"
                    title="Share"
                    className="h-10 w-10 bg-white/8 text-white hover:bg-white/16"
                  >
                    <Share2 className="h-4.5 w-4.5" />
                  </MotionPlayerButton>
                </div>

                <ErrorMessage message={error} className="w-full max-w-md" />

                {/* Modern Progress Bar */}
                <div className="w-full max-w-md">
                  <SeekBar
                    variant="modern"
                    trackId={trackId}
                    currentTime={currentTime}
                    bufferedTime={bufferedTime}
                    duration={duration}
                    accentColor={palette.accentHex}
                    highContrast
                    onSeek={seek}
                  />
                </div>

                {/* Large Symmetrical Transport */}
                <div className="grid w-full max-w-sm grid-cols-5 items-center justify-items-center">
                  <MotionPlayerButton
                    onClick={toggleShuffle}
                    ariaLabel="Toggle shuffle"
                    ariaPressed={shuffleMode}
                    className={cn(
                      'h-11 w-11',
                      shuffleMode
                        ? 'bg-white text-black shadow-md'
                        : 'bg-white/8 text-white/75 hover:bg-white/16 hover:text-white',
                    )}
                  >
                    <Shuffle className="h-5 w-5" />
                  </MotionPlayerButton>

                  <MotionPlayerButton
                    onClick={previous}
                    ariaLabel="Previous track"
                    className="h-13 w-13 bg-white/10 text-white hover:bg-white/20"
                  >
                    <SkipBack className="h-6 w-6 fill-current" />
                  </MotionPlayerButton>

                  <motion.div layoutId="echo-desktop-play" transition={MORPH_SPRING}>
                    <MotionPlayerButton
                      onClick={togglePlay}
                      haptic="medium"
                      ariaLabel={isPlaying ? 'Pause' : 'Play'}
                      className="h-20 w-20 bg-white text-black shadow-2xl shadow-black/50 hover:bg-white/95"
                    >
                      {isPlaying ? (
                        <Pause className="h-8 w-8 fill-current" />
                      ) : (
                        <Play className="ml-1 h-8 w-8 fill-current" />
                      )}
                    </MotionPlayerButton>
                  </motion.div>

                  <MotionPlayerButton
                    onClick={next}
                    ariaLabel="Next track"
                    className="h-13 w-13 bg-white/10 text-white hover:bg-white/20"
                  >
                    <SkipForward className="h-6 w-6 fill-current" />
                  </MotionPlayerButton>

                  <MotionPlayerButton
                    onClick={toggleRepeat}
                    ariaLabel={`Repeat mode: ${repeatMode}`}
                    ariaPressed={repeatMode !== 'off'}
                    className={cn(
                      'h-11 w-11',
                      repeatMode !== 'off'
                        ? 'bg-white text-black shadow-md'
                        : 'bg-white/8 text-white/75 hover:bg-white/16 hover:text-white',
                    )}
                  >
                    <RepeatIcon className="h-5 w-5" />
                  </MotionPlayerButton>
                </div>

                {/* Inline Volume */}
                <div className="flex items-center gap-3 rounded-full border border-white/12 bg-black/35 px-4 py-2 backdrop-blur-md">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted || volume === 0 ? 'Unmute sound' : 'Mute sound'}
                    className="cursor-pointer text-white/80 hover:text-white"
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="h-4 w-4 text-rose-400" />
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
                    className="h-1.5 w-36 cursor-pointer accent-white"
                  />
                  <span className="w-9 text-right text-[11px] font-medium tabular-nums text-white/75">
                    {Math.round((isMuted ? 0 : volume) * 100)}%
                  </span>
                </div>
              </section>

              {/* RIGHT PANEL: Dynamic Tabs (Queue with drag reorder / Lyrics / Similar Songs) */}
              <DesktopRightPanel activeTab={rightTab} onChangeTab={setRightTab} />
            </div>

            <div className="h-4 shrink-0" />
          </motion.div>
        )}
      </AnimatePresence>

      <SleepTimerModal isOpen={sleepModalOpen} onClose={() => setSleepModalOpen(false)} />
      <AddToPlaylistModal
        track={playlistTrack}
        isOpen={Boolean(playlistTrack)}
        onClose={() => setPlaylistTrack(null)}
      />
    </LayoutGroup>
  )
}
