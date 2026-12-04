import { memo, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowUpToLine,
  Check,
  Info,
  ListMusic,
  ListPlus,
  MoreVertical,
  Music2,
  Pause,
  Play,
  Plus,
  Share2,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { useToast } from '../../hooks/useToast'
import { usePlayerStore } from '../../store/playerStore.js'
import { saveEchoMixTrackToEcho } from '../../utils/autoMix.js'
import { cn } from '../../utils/cn'
import { formatDuration } from '../../utils/format'
import { getTrackId, isMongoObjectId } from '../../utils/mongoId.js'
import { enqueueTrackWithFeedback } from '../../utils/queueFeedback.js'
import { shareTrack } from '../../utils/trackShare.js'
import { FavoriteButton } from '../common/FavoriteButton'
import { LibraryButton } from '../common/LibraryButton'
import { Button } from '../ui'

export const EchoRecommendationCard = memo(function EchoRecommendationCard({
  item,
  playerTrack,
  isSelected,
  isPlaying,
  isSaving,
  onPlay,
  onAddToEcho,
  onAddToPlaylist,
  className,
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef(null)
  const longPressRef = useRef(null)
  const longPressFiredRef = useRef(false)
  const navigate = useNavigate()
  const toast = useToast()

  const playNext = usePlayerStore((state) => state.playNext)
  const addToQueue = usePlayerStore((state) => state.addToQueue)
  const isSaved = Boolean(item.alreadyExists || item.existingSong)
  const savedId = getTrackId(item.existingSong || playerTrack)

  useEffect(() => {
    if (!menuOpen) return undefined
    const handleOutside = (e) => {
      if (!menuRef.current?.contains(e.target)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [menuOpen])

  const ensurePersisted = async () => {
    if (isMongoObjectId(savedId)) return item.existingSong || playerTrack
    const saved = await saveEchoMixTrackToEcho(item)
    return saved || playerTrack
  }

  const handleTouchStart = () => {
    clearTimeout(longPressRef.current)
    longPressFiredRef.current = false
    longPressRef.current = setTimeout(() => {
      longPressFiredRef.current = true
      setMenuOpen(true)
    }, 520)
  }

  const clearLongPress = () => clearTimeout(longPressRef.current)

  return (
    <article
      onClick={() => {
        if (longPressFiredRef.current) {
          longPressFiredRef.current = false
          return
        }
        onPlay(playerTrack)
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={clearLongPress}
      onTouchMove={clearLongPress}
      onTouchCancel={clearLongPress}
      onContextMenu={(e) => {
        e.preventDefault()
        setMenuOpen(true)
      }}
      className={cn(
        'group relative flex flex-col justify-between gap-3 rounded-2xl echo-glass p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-echo-text/25 active:scale-[0.985] cursor-pointer select-none',
        menuOpen && 'z-40',
        isSelected && 'border-echo-primary/55 bg-echo-primary/12 shadow-[0_8px_26px_rgba(124,58,237,0.16)]',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-echo-border bg-echo-surface-elevated">
          {item.thumbnail ? (
            <img
              src={item.thumbnail}
              alt={item.title}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-echo-muted">
              <Music2 className="h-5 w-5" />
            </div>
          )}
          {item.duration > 0 && (
            <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 py-0.5 text-[10px] font-medium tabular-nums text-white">
              {formatDuration(item.duration)}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex shrink-0 items-center rounded-full bg-echo-highlight/15 px-1.5 py-0.5 text-[10px] font-medium text-echo-highlight">
              ▶ YouTube
            </span>
            {isSaved && (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-medium text-echo-secondary">
                <Check className="h-3 w-3" />
                In Echo
              </span>
            )}
          </div>
          <h3
            className={cn(
              'mt-1 truncate text-sm font-semibold',
              isSelected ? 'text-echo-primary' : 'text-echo-text',
            )}
            title={item.title}
          >
            {item.title}
          </h3>
          <p className="truncate text-xs text-echo-muted">
            {item.artist || item.channel || 'YouTube'}
          </p>
        </div>
      </div>

      <div
        className="flex items-center justify-between gap-1.5 border-t border-echo-border pt-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        <Button
          size="sm"
          variant={isSelected ? 'primary' : 'secondary'}
          onClick={() => onPlay(playerTrack)}
          leftIcon={
            isSelected && isPlaying ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="ml-0.5 h-3.5 w-3.5" />
            )
          }
        >
          {isSelected && isPlaying ? 'Pause' : 'Play'}
        </Button>

        <div className="flex items-center gap-0.5">
          <FavoriteButton track={playerTrack} size="sm" />
          <LibraryButton track={playerTrack} size="sm" />

          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label={`Actions for ${item.title}`}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-echo-muted transition-colors hover:bg-[var(--echo-hover)] hover:text-echo-text"
            >
              <MoreVertical className="h-4 w-4" />
            </button>

            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: -4 }}
                  transition={{ duration: 0.12 }}
                  className="absolute right-0 bottom-full z-50 mb-1.5 w-48 rounded-xl border border-echo-border bg-echo-surface p-1.5 shadow-2xl"
                >
                  {!isSaved && onAddToEcho && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => {
                        setMenuOpen(false)
                        onAddToEcho(item)
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)]"
                    >
                      <Plus className="h-3.5 w-3.5 text-echo-primary" />
                      <span>Add to Community Links</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      enqueueTrackWithFeedback(toast, playNext, playerTrack, 'next')
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)]"
                  >
                    <ArrowUpToLine className="h-3.5 w-3.5 text-echo-secondary" />
                    <span>Play next</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      enqueueTrackWithFeedback(toast, addToQueue, playerTrack, 'queue')
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)]"
                  >
                    <ListPlus className="h-3.5 w-3.5 text-echo-secondary" />
                    <span>Add to queue</span>
                  </button>
                  {onAddToPlaylist && (
                    <button
                      type="button"
                      onClick={async () => {
                        setMenuOpen(false)
                        try {
                          const target = await ensurePersisted()
                          onAddToPlaylist(target)
                        } catch {
                          toast.error('Save failed', 'Could not prepare song for playlist.')
                        }
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)]"
                    >
                      <ListMusic className="h-3.5 w-3.5 text-echo-primary" />
                      <span>Add to Playlist</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      shareTrack(playerTrack, toast)
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)]"
                  >
                    <Share2 className="h-3.5 w-3.5 text-echo-primary" />
                    <span>Share</span>
                  </button>
                  {isMongoObjectId(savedId) && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        navigate(`${ROUTES.SONG_DETAIL}/${savedId}`)
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)]"
                    >
                      <Info className="h-3.5 w-3.5 text-echo-muted" />
                      <span>Song info</span>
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
})
