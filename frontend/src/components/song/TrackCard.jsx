import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowUpToLine,
  BookmarkMinus,
  BookmarkPlus,
  Heart,
  Info,
  ListMinus,
  ListMusic,
  ListPlus,
  MoreVertical,
  Pencil,
  Play,
  Share2,
  Trash2,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../hooks/useToast'
import { useFavoriteStore } from '../../store/favoriteStore.js'
import { cn } from '../../utils/cn'
import { formatDuration } from '../../utils/format'
import { isMongoObjectId } from '../../utils/mongoId.js'
import { shareTrack } from '../../utils/trackShare.js'
import { FavoriteButton } from '../common/FavoriteButton'
import { LibraryButton } from '../common/LibraryButton'
import { TrackCover } from '../common/TrackCover'
import { Button } from '../ui'

const WAVE_BARS = [
  { delay: 0, heights: [0.35, 1, 0.45] },
  { delay: 0.15, heights: [0.65, 0.3, 0.95] },
  { delay: 0.3, heights: [0.4, 0.9, 0.35] },
  { delay: 0.2, heights: [0.85, 0.4, 0.75] },
]

function PlayingWaves({ isPlaying }) {
  return (
    <span
      aria-label={isPlaying ? 'Playing now' : 'Paused'}
      className="flex h-4 items-end gap-[2.5px] px-1.5"
    >
      {WAVE_BARS.map((bar, idx) => (
        <motion.span
          key={idx}
          animate={
            isPlaying
              ? { scaleY: bar.heights }
              : { scaleY: 0.35 }
          }
          transition={
            isPlaying
              ? {
                  duration: 0.75,
                  repeat: Infinity,
                  repeatType: 'reverse',
                  ease: 'easeInOut',
                  delay: bar.delay,
                }
              : { duration: 0.2 }
          }
          style={{ originY: 1 }}
          className="h-3.5 w-[2.5px] rounded-full bg-echo-primary"
        />
      ))}
    </span>
  )
}

export function TrackCard({
  track,
  viewMode = 'grid',
  isSelected = false,
  isPlaying = false,
  inLibrary,
  onPlay,
  onAddToQueue,
  onPlayNext,
  onAddToLibrary,
  onRemoveFromLibrary,
  onFavorite,
  onEdit,
  onAddToPlaylist,
  onRemoveFromPlaylist,
  onDelete,
  className,
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [openUpward, setOpenUpward] = useState(false)
  const menuRef = useRef(null)
  const longPressTimerRef = useRef(null)
  const longPressTriggeredRef = useRef(false)
  const navigate = useNavigate()
  const { user } = useAuth()
  const toast = useToast()

  const trackId = track.id || track._id
  const isYoutube =
    track.sourceType === 'external' ||
    track.sourceType === 'youtube' ||
    track.type === 'youtube' ||
    Boolean(track.youtubeId) ||
    Boolean(track.externalUrl)
  const uploaderId = !isYoutube
    ? track.uploadedBy?._id || track.uploadedBy?.id || track.uploadedBy
    : ''
  const uploaderName = !isYoutube && typeof track.uploadedBy === 'object' ? track.uploadedBy?.name : ''
  const sharerId = isYoutube
    ? track.sharedBy?._id || track.sharedBy?.id || track.uploadedBy?._id || track.uploadedBy?.id
    : ''
  const sharerName = isYoutube
    ? track.sharedBy?.name || track.uploadedBy?.name || ''
    : ''
  const ownerId = isYoutube ? sharerId || track.uploadedBy : uploaderId
  const isOwner = Boolean(user?.id && ownerId && String(ownerId) === String(user.id))
  const isAdmin = user?.role === 'admin'
  const canModify = isYoutube ? isOwner || isAdmin : isOwner
  const resolvedInLibrary = inLibrary !== undefined ? inLibrary : Boolean(track.inLibrary)

  const isLikedInStore = useFavoriteStore((state) =>
    state.favorites.some((item) => (item.id || item._id) === trackId),
  )
  const toggleFavorite = useFavoriteStore((state) => state.toggleFavorite)
  const isLiked = isLikedInStore || Boolean(track.isFavorite)

  useEffect(() => {
    if (!menuOpen) return
    const handleOutside = (event) => {
      if (!menuRef.current?.contains(event.target)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [menuOpen])

  const handleFavoriteClick = () => {
    if (onFavorite) {
      onFavorite(track)
      return
    }
    toggleFavorite({ ...track, _id: trackId }).catch(() => {})
  }

  const isList = viewMode === 'list'
  const showPauseIcon = isSelected && isPlaying

  const openMenuAtCard = () => {
    if (menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect()
      setOpenUpward(window.innerHeight - rect.bottom < 280)
    }
    setMenuOpen(true)
  }

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
  }

  const handleTouchStart = () => {
    clearLongPress()
    longPressTriggeredRef.current = false
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true
      openMenuAtCard()
    }, 520)
  }

  const handleCardClick = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false
      return
    }
    onPlay?.(track)
  }

  return (
    <article
      onClick={handleCardClick}
      onTouchStart={handleTouchStart}
      onTouchEnd={clearLongPress}
      onTouchCancel={clearLongPress}
      onTouchMove={clearLongPress}
      onContextMenu={(e) => {
        e.preventDefault()
        openMenuAtCard()
      }}
      className={cn(
        'group relative w-full min-w-0 cursor-pointer rounded-2xl echo-glass transition-all duration-200 hover:border-echo-text/25 hover:bg-echo-surface-elevated/55 active:scale-[0.985] select-none',
        menuOpen && 'z-40',
        isSelected && 'border-echo-primary/55 bg-echo-primary/12 shadow-[0_6px_26px_rgba(124,58,237,0.14)]',
        isList
          ? 'flex items-center justify-between gap-2.5 p-3'
          : 'flex h-full flex-row items-center gap-3 p-3 sm:flex-col sm:items-stretch sm:p-4',
        className,
      )}
    >
      <div
        className={cn(
          'relative shrink-0 overflow-hidden rounded-xl border border-echo-border',
          isList ? 'h-12 w-12' : 'h-12 w-12 sm:aspect-square sm:h-auto sm:w-full',
        )}
      >
        <TrackCover
          track={track}
          iconClassName={cn(isList ? 'h-5 w-5' : 'h-6 w-6 sm:h-10 sm:w-10')}
        />
      </div>

      <div className={cn('min-w-0 flex-1', !isList && 'sm:mt-3')}>
        <h3 className={cn('truncate text-sm font-semibold', isSelected ? 'text-echo-primary' : 'text-echo-text')}>
          {track.title}
        </h3>
        <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
          <p className="truncate text-xs text-echo-muted">
            {track.artist || 'Unknown Artist'}
          </p>
          <span
            className={cn(
              'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium leading-none',
              isYoutube
                ? 'bg-echo-highlight/15 text-echo-highlight'
                : 'bg-echo-secondary/15 text-echo-secondary',
            )}
          >
            {isYoutube ? '▶ YouTube' : '🎵 Echo'}
          </span>
        </div>
        {isYoutube ? (
          <p className="mt-0.5 truncate text-[11px] text-echo-muted/80" onClick={(e) => e.stopPropagation()}>
            {sharerName ? `Shared by ${sharerName} · ` : ''}
            YouTube player only
          </p>
        ) : (
          uploaderName && (
            <p className="mt-0.5 truncate text-[11px] text-echo-muted/80" onClick={(e) => e.stopPropagation()}>
              Uploaded to Echo by{' '}
              {uploaderId ? (
                <Link
                  to={`${ROUTES.UPLOADERS}/${uploaderId}`}
                  className="font-medium text-echo-text/90 hover:underline"
                >
                  {uploaderName}
                </Link>
              ) : (
                uploaderName
              )}
            </p>
          )
        )}
        {!isList &&
          track.album &&
          track.album !== 'Unknown Album' &&
          track.album !== 'YouTube' && (
            <p className="mt-0.5 hidden truncate text-[11px] text-echo-muted/75 sm:block">
              {track.album}
            </p>
          )}
      </div>

      <div
        className={cn(
          'flex shrink-0 items-center gap-1.5',
          !isList && 'sm:mt-auto sm:justify-between sm:border-t sm:border-echo-border sm:pt-2.5',
        )}
      >
        <div className="flex items-center gap-1.5">
          {isSelected && <PlayingWaves isPlaying={isPlaying} />}
          <span className="mr-1 hidden text-xs tabular-nums text-echo-muted sm:inline">
            {track.duration > 0 ? formatDuration(track.duration) : isYoutube ? 'YT' : '0:00'}
          </span>
        </div>

        <div className="flex items-center gap-0.5">
          <FavoriteButton
            track={track}
            size="sm"
            onToggle={onFavorite}
          />
          <LibraryButton track={track} size="sm" />
          <div ref={menuRef} className="relative" onClick={(e) => e.stopPropagation()}>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                if (!menuOpen && menuRef.current) {
                  const rect = menuRef.current.getBoundingClientRect()
                  setOpenUpward(window.innerHeight - rect.bottom < 250)
                }
                setMenuOpen((prev) => !prev)
              }}
              aria-label={`Track actions for ${track.title}`}
              aria-expanded={menuOpen}
              className="h-8 w-8"
            >
              <MoreVertical className="h-4 w-4" />
            </Button>

            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: openUpward ? 4 : -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: openUpward ? 4 : -4 }}
                  transition={{ duration: 0.12 }}
                  className={cn(
                    'absolute right-0 z-50 w-52 rounded-xl border border-echo-border bg-echo-surface p-1.5 shadow-xl shadow-black/15 dark:shadow-black/60',
                    openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      onPlay?.(track)
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)] cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 text-echo-primary" />
                    {showPauseIcon ? 'Pause' : 'Play now'}
                  </button>
                  {trackId && isMongoObjectId(trackId) && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        navigate(`${ROUTES.SONG_DETAIL}/${trackId}`)
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)] cursor-pointer"
                    >
                      <Info className="h-3.5 w-3.5 text-echo-secondary" />
                      Song info
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      shareTrack(track, toast)
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)] cursor-pointer"
                  >
                    <Share2 className="h-3.5 w-3.5 text-echo-primary" />
                    Share track
                  </button>
                  {onAddToLibrary && !resolvedInLibrary && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        onAddToLibrary(track)
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)] cursor-pointer"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5 text-echo-secondary" />
                      Add to Library
                    </button>
                  )}
                  {onRemoveFromLibrary && resolvedInLibrary && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        onRemoveFromLibrary(track)
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)] cursor-pointer"
                    >
                      <BookmarkMinus className="h-3.5 w-3.5 text-echo-muted" />
                      Remove from Library
                    </button>
                  )}
                  {onPlayNext && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        onPlayNext(track)
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)] cursor-pointer"
                    >
                      <ArrowUpToLine className="h-3.5 w-3.5 text-echo-secondary" />
                      Play next
                    </button>
                  )}
                  {onAddToQueue && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        onAddToQueue(track)
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)] cursor-pointer"
                    >
                      <ListPlus className="h-3.5 w-3.5 text-echo-secondary" />
                      Add to queue
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      handleFavoriteClick()
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)] cursor-pointer"
                  >
                    <Heart className="h-3.5 w-3.5 text-echo-highlight" />
                    {isLiked ? 'Remove favorite' : 'Add favorite'}
                  </button>
                  {onAddToPlaylist && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        onAddToPlaylist(track)
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)] cursor-pointer"
                    >
                      <ListMusic className="h-3.5 w-3.5 text-echo-primary" />
                      Add to Playlist
                    </button>
                  )}
                  {onEdit && canModify && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        onEdit(track)
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5 text-echo-secondary" />
                      Edit Details
                    </button>
                  )}
                  {onRemoveFromPlaylist && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        onRemoveFromPlaylist(track)
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-highlight hover:bg-echo-highlight/10 cursor-pointer"
                    >
                      <ListMinus className="h-3.5 w-3.5" />
                      Remove from playlist
                    </button>
                  )}
                  {onDelete && canModify && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        onDelete(track)
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-highlight hover:bg-echo-highlight/10 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete track
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </article>
  )
}
