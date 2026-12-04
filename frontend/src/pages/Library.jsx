import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowUpToLine,
  BookmarkMinus,
  ChevronLeft,
  Compass,
  Heart,
  Info,
  ListMusic,
  ListPlus,
  MoreHorizontal,
  Music2,
  Pencil,
  Play,
  PlayCircle,
  Plus,
  Search,
  Shuffle,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { AddToPlaylistModal } from '../components/playlist/AddToPlaylistModal'
import { EditSongModal } from '../components/song/EditSongModal'
import { AddYoutubeModal } from '../components/youtube/AddYoutubeModal'
import {
  Button,
  Card,
  Dropdown,
  ErrorMessage,
  Input,
  Modal,
  Skeleton,
  Tabs,
} from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { enqueueTrackWithFeedback } from '../utils/queueFeedback'
import { useFavoriteStore } from '../store/favoriteStore.js'
import { useLibraryStore } from '../store/libraryStore.js'
import { usePlayerStore } from '../store/playerStore.js'
import { useSongStore } from '../store/songStore.js'
import { resolveArtworkUrl } from '../utils/artwork.js'
import { cn } from '../utils/cn'
import { formatDuration } from '../utils/format'
import {
  COLLECTION_SORT_OPTIONS,
  filterTracks,
  shuffleTracksForPlayback,
  sortTracks,
  splitTracksBySource,
} from '../utils/trackCollections.js'

const WAVE_BARS = [
  { delay: 0, heights: [0.35, 1, 0.45] },
  { delay: 0.14, heights: [0.65, 0.3, 0.95] },
  { delay: 0.28, heights: [0.4, 0.9, 0.35] },
  { delay: 0.18, heights: [0.85, 0.4, 0.75] },
]

function EqualizerIndicator({ isPlaying }) {
  return (
    <span
      aria-label={isPlaying ? 'Playing now' : 'Paused'}
      className="flex h-4 items-end gap-[2.5px]"
    >
      {WAVE_BARS.map((bar, idx) => (
        <motion.span
          key={idx}
          animate={isPlaying ? { scaleY: bar.heights } : { scaleY: 0.35 }}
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
          className="h-3.5 w-[2.5px] rounded-full bg-echo-text"
        />
      ))}
    </span>
  )
}

function LibraryTrackRow({
  track,
  index,
  currentUserId,
  isSelected,
  isPlaying,
  isLiked,
  onPlay,
  onViewDetails,
  onPlayNext,
  onAddToQueue,
  onToggleFavorite,
  onAddToPlaylist,
  onRemoveFromLibrary,
  onEdit,
  onDelete,
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [openUpward, setOpenUpward] = useState(false)
  const menuRef = useRef(null)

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

  const rowNumber = String(index + 1).padStart(2, '0')
  const isYoutube =
    track.sourceType === 'external' ||
    track.sourceType === 'youtube' ||
    track.type === 'youtube' ||
    Boolean(track.youtubeId) ||
    Boolean(track.externalUrl)
  const durationLabel = track.duration > 0 ? formatDuration(track.duration) : isYoutube ? 'YT' : '0:00'
  const uploaderId = track.uploadedBy?._id || track.uploadedBy?.id || track.uploadedBy
  const uploaderName = typeof track.uploadedBy === 'object' ? track.uploadedBy?.name : ''
  const isUploader = Boolean(currentUserId && uploaderId && String(uploaderId) === String(currentUserId))

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onPlay(track)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onPlay(track)
        }
      }}
      className={cn(
        'group relative flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-3 transition-colors select-none',
        menuOpen && 'z-40',
        isSelected
          ? 'bg-echo-surface shadow-sm shadow-black/5 ring-1 ring-echo-border dark:shadow-black/30'
          : 'hover:bg-[var(--echo-hover)]',
      )}
    >
      <div className="flex w-9 shrink-0 items-center justify-center">
        {isSelected ? (
          <EqualizerIndicator isPlaying={isPlaying} />
        ) : (
          <span className="text-sm font-medium tabular-nums text-echo-muted">{rowNumber}</span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-[15px] font-semibold leading-snug text-echo-text">
            {track.title}
          </p>
          {isYoutube && (
            <span className="shrink-0 rounded bg-echo-highlight/15 px-1.5 py-0.5 text-[10px] font-medium text-echo-highlight">
              YouTube
            </span>
          )}
        </div>
        <p className="mt-0.5 truncate text-xs text-echo-muted">
          {track.artist || 'Unknown Artist'} · {durationLabel}
          {!isYoutube && uploaderName ? ` · Uploaded to Echo by ${uploaderName}` : ''}
        </p>
      </div>

      <div ref={menuRef} className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => {
            if (!menuOpen && menuRef.current) {
              const rect = menuRef.current.getBoundingClientRect()
              setOpenUpward(window.innerHeight - rect.bottom < 260)
            }
            setMenuOpen((prev) => !prev)
          }}
          aria-label={`Track actions for ${track.title}`}
          aria-expanded={menuOpen}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-echo-muted transition-colors hover:bg-[var(--echo-hover)] hover:text-echo-text"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>

        {menuOpen && (
          <div
            className={cn(
              'absolute right-0 z-50 w-52 rounded-xl border border-echo-border bg-echo-surface p-1.5 shadow-xl shadow-black/15 dark:shadow-black/60',
              openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
            )}
          >
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                onPlay(track)
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)]"
            >
              <Play className="h-3.5 w-3.5 text-echo-primary" />
              <span>{isSelected && isPlaying ? 'Pause' : 'Play now'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                onViewDetails(track)
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)]"
            >
              <Info className="h-3.5 w-3.5 text-echo-secondary" />
              <span>Song details</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                onPlayNext(track)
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
                onAddToQueue(track)
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)]"
            >
              <ListPlus className="h-3.5 w-3.5 text-echo-secondary" />
              <span>Add to queue</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                onToggleFavorite(track)
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)]"
            >
              <Heart className={cn('h-3.5 w-3.5 text-echo-highlight', isLiked && 'fill-current')} />
              <span>{isLiked ? 'Remove favorite' : 'Add favorite'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                onAddToPlaylist(track)
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)]"
            >
              <ListMusic className="h-3.5 w-3.5 text-echo-primary" />
              <span>Add to Playlist</span>
            </button>
            {isUploader && !isYoutube && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  onEdit(track)
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)]"
              >
                <Pencil className="h-3.5 w-3.5 text-echo-secondary" />
                <span>Edit Details</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                onRemoveFromLibrary(track)
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-text hover:bg-[var(--echo-hover)]"
            >
              <BookmarkMinus className="h-3.5 w-3.5 text-echo-muted" />
              <span>Remove from Library</span>
            </button>
            {isUploader && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  onDelete(track)
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-echo-highlight hover:bg-echo-highlight/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{isYoutube ? 'Delete link' : 'Delete upload'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export function Library() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const tracks = useLibraryStore((state) => state.tracks)
  const isLoading = useLibraryStore((state) => state.isLoading)
  const error = useLibraryStore((state) => state.error)
  const hasLoaded = useLibraryStore((state) => state.hasLoaded)
  const fetchLibrary = useLibraryStore((state) => state.fetchLibrary)
  const removeLibraryTrack = useLibraryStore((state) => state.removeTrack)
  const removeFromLibrary = useLibraryStore((state) => state.removeFromLibrary)

  const deleteSong = useSongStore((state) => state.deleteSong)
  const favorites = useFavoriteStore((state) => state.favorites)
  const fetchFavorites = useFavoriteStore((state) => state.fetchFavorites)
  const hasLoadedFavorites = useFavoriteStore((state) => state.hasLoaded)
  const toggleFavorite = useFavoriteStore((state) => state.toggleFavorite)

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const shuffleMode = usePlayerStore((state) => state.shuffleMode)
  const playTrack = usePlayerStore((state) => state.play)
  const togglePlay = usePlayerStore((state) => state.togglePlay)
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle)
  const addToQueue = usePlayerStore((state) => state.addToQueue)
  const playNext = usePlayerStore((state) => state.playNext)
  const removeFromQueue = usePlayerStore((state) => state.removeFromQueue)
  const resetPlayer = usePlayerStore((state) => state.resetPlayer)

  const toast = useToast()

  const [sourceTab, setSourceTab] = useState('uploaded')
  const [searchOpen, setSearchOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState('recent')
  const [selectedArtist, setSelectedArtist] = useState('')
  const [trackToDelete, setTrackToDelete] = useState(null)
  const [songToEdit, setSongToEdit] = useState(null)
  const [trackForPlaylist, setTrackForPlaylist] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isYoutubeModalOpen, setIsYoutubeModalOpen] = useState(false)

  const refreshLibrary = useCallback(() => {
    fetchLibrary().catch(() => {})
  }, [fetchLibrary])

  useEffect(() => {
    if (!hasLoadedFavorites) {
      fetchFavorites().catch(() => {})
    }
  }, [fetchFavorites, hasLoadedFavorites])

  useEffect(() => {
    if (!hasLoaded) {
      refreshLibrary()
    }
  }, [hasLoaded, refreshLibrary])

  useEffect(() => {
    window.addEventListener('echo:refresh', refreshLibrary)
    return () => window.removeEventListener('echo:refresh', refreshLibrary)
  }, [refreshLibrary])

  const { uploaded: echoTracks, youtube: youtubeTracks } = useMemo(
    () => splitTracksBySource(tracks),
    [tracks],
  )

  const sourceTabs = useMemo(
    () => [
      { label: `🎵 Echo Songs (${echoTracks.length})`, value: 'uploaded' },
      { label: `▶ YouTube Songs (${youtubeTracks.length})`, value: 'youtube' },
    ],
    [echoTracks.length, youtubeTracks.length],
  )

  const activeSourceTracks = sourceTab === 'youtube' ? youtubeTracks : echoTracks

  const artistOptions = useMemo(() => {
    const unique = Array.from(
      new Set(activeSourceTracks.map((track) => track.artist || track.channel || 'Unknown Artist')),
    ).sort()
    return [
      { label: 'All Artists', value: '' },
      ...unique.map((artist) => ({ label: artist, value: artist })),
    ]
  }, [activeSourceTracks])

  const displayedTracks = useMemo(() => {
    const filtered = filterTracks(activeSourceTracks, { search, artist: selectedArtist })
    return sortTracks(filtered, sortBy)
  }, [activeSourceTracks, search, selectedArtist, sortBy])

  const favoriteIds = useMemo(
    () => new Set(favorites.map((item) => item.id || item._id)),
    [favorites],
  )

  const featuredArtwork = resolveArtworkUrl(
    currentTrack?.coverImage ||
      currentTrack?.thumbnail ||
      displayedTracks[0]?.thumbnail ||
      displayedTracks[0]?.coverImage ||
      '',
  )

  const handlePlay = (track) => {
    const id = track.id || track._id
    if ((currentTrack?.id || currentTrack?._id) === id) {
      togglePlay()
      return
    }
    const idx = displayedTracks.findIndex((item) => (item.id || item._id) === id)
    const upcoming = idx >= 0 ? displayedTracks.slice(idx + 1) : displayedTracks
    playTrack(track, upcoming)
  }

  const handlePlayAll = () => {
    if (displayedTracks.length === 0) return
    playTrack(displayedTracks[0], displayedTracks.slice(1))
  }

  const handleShufflePlay = () => {
    const { first, upcoming } = shuffleTracksForPlayback(displayedTracks)
    if (!first) return
    if (!shuffleMode) toggleShuffle()
    playTrack(first, upcoming)
  }

  const handleAddToQueue = (track) => enqueueTrackWithFeedback(toast, addToQueue, track, 'queue')

  const handlePlayNext = (track) => enqueueTrackWithFeedback(toast, playNext, track, 'next')

  const handleToggleFavorite = async (track) => {
    const id = track.id || track._id
    try {
      const added = await toggleFavorite({ ...track, _id: id })
      toast[added ? 'success' : 'info'](
        added ? 'Added to favorites' : 'Removed from favorites',
        track.title,
      )
    } catch {
      toast.error('Favorite failed', 'Unable to update favorite status.')
    }
  }

  const handleRemoveFromLibrary = async (track) => {
    const id = track.id || track._id
    try {
      await removeFromLibrary(id)
      toast.info('Removed from Library', `${track.title} removed from your library.`)
    } catch {
      toast.error('Remove failed', 'Unable to remove from library.')
    }
  }

  const confirmDelete = async () => {
    if (!trackToDelete) return
    const id = trackToDelete.id || trackToDelete._id
    setIsDeleting(true)
    try {
      await deleteSong(id)
      removeLibraryTrack(id)
      removeFromQueue(id)
      if ((currentTrack?.id || currentTrack?._id) === id) {
        resetPlayer()
      }
      toast.success('Song deleted', `${trackToDelete.title} was permanently removed.`)
      setTrackToDelete(null)
    } catch {
      toast.error('Delete failed', 'Unable to delete track.')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <section className="mx-auto max-w-2xl min-w-0 space-y-5">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Go back"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-echo-text transition-colors hover:bg-[var(--echo-hover)]"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => setSearchOpen((prev) => !prev)}
          aria-label={searchOpen ? 'Close search' : 'Search library'}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-echo-text transition-colors hover:bg-[var(--echo-hover)]"
        >
          {searchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
        </button>
      </div>

      {searchOpen && (
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search title, artist, album..."
          leftIcon={<Search className="h-4 w-4" />}
          aria-label="Search library"
          autoFocus
        />
      )}

      <div className="flex items-center gap-4 sm:gap-5">
        <div className="h-28 w-28 shrink-0 overflow-hidden rounded-2xl border border-echo-border bg-gradient-to-br from-echo-surface-elevated via-echo-surface to-echo-primary/20 shadow-lg shadow-black/10 dark:shadow-black/40 sm:h-32 sm:w-32">
          {featuredArtwork ? (
            <img
              src={featuredArtwork}
              alt="Library artwork"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-echo-muted">
              <Music2 className="h-10 w-10" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs font-medium text-echo-muted">
            Library · {echoTracks.length} Echo · {youtubeTracks.length} YouTube
          </p>
          <h1 className="truncate text-2xl font-bold tracking-tight text-echo-text sm:text-3xl">
            My Library
          </h1>
          <p className="truncate text-sm text-echo-muted underline decoration-echo-border underline-offset-4">
            {sourceTab === 'youtube' ? 'Saved YouTube Songs' : 'Echo Uploaded Songs'}
          </p>

          <div className="flex items-center gap-2 pt-2">
            <Link
              to={ROUTES.BROWSE}
              aria-label="Browse community songs"
              title="Browse Songs"
              className="flex h-8 w-8 items-center justify-center rounded-full text-echo-text transition-colors hover:bg-[var(--echo-hover)]"
            >
              <Compass className="h-4 w-4" />
            </Link>

            <button
              type="button"
              onClick={() => setIsYoutubeModalOpen(true)}
              aria-label="Add YouTube track or playlist"
              title="Add YouTube"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-echo-text transition-colors hover:bg-[var(--echo-hover)]"
            >
              <ListPlus className="h-4 w-4" />
            </button>

            <Link
              to={ROUTES.UPLOAD}
              aria-label="Upload audio"
              title="Upload music"
              className="flex h-8 w-8 items-center justify-center rounded-full text-echo-text transition-colors hover:bg-[var(--echo-hover)]"
            >
              <Upload className="h-4 w-4" />
            </Link>

            <button
              type="button"
              onClick={() => setFiltersOpen((prev) => !prev)}
              aria-label="Filter and sort options"
              aria-expanded={filtersOpen}
              className={cn(
                'flex h-7 cursor-pointer items-center justify-center rounded-full border px-2.5 text-echo-text transition-colors',
                filtersOpen || sortBy !== 'recent' || selectedArtist
                  ? 'border-echo-text bg-echo-text/10'
                  : 'border-echo-text/40 hover:bg-[var(--echo-hover)]',
              )}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <Tabs
        items={sourceTabs}
        activeValue={sourceTab}
        onChange={(value) => {
          setSourceTab(value)
          setSelectedArtist('')
        }}
      />

      {(filtersOpen || sortBy !== 'recent' || selectedArtist) && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Dropdown
            options={COLLECTION_SORT_OPTIONS}
            value={sortBy}
            onChange={setSortBy}
            placeholder="Sort tracks"
          />
          <Dropdown
            options={artistOptions}
            value={selectedArtist}
            onChange={setSelectedArtist}
            placeholder="Filter by artist"
          />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={handlePlayAll}
          disabled={displayedTracks.length === 0}
          className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--echo-player-cta-bg)] px-4 text-sm font-semibold text-[var(--echo-player-cta-text)] shadow-sm transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <PlayCircle className="h-4 w-4" />
          <span>Play</span>
        </button>

        <button
          type="button"
          onClick={handleShufflePlay}
          disabled={displayedTracks.length === 0}
          className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-echo-border bg-echo-surface-elevated px-4 text-sm font-semibold text-echo-text transition-colors hover:bg-[var(--echo-hover)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Shuffle className="h-4 w-4" />
          <span>Shuffle</span>
        </button>
      </div>

      <ErrorMessage message={error} />

      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-14 w-full rounded-2xl" />
          <Skeleton className="h-14 w-full rounded-2xl" />
          <Skeleton className="h-14 w-full rounded-2xl" />
          <Skeleton className="h-14 w-full rounded-2xl" />
        </div>
      ) : displayedTracks.length === 0 ? (
        <Card variant="glass" className="flex flex-col items-center justify-center py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-echo-primary/15 text-echo-primary">
            <Music2 className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-echo-text">
            {search || selectedArtist ? 'No matching tracks' : 'Your library is empty'}
          </h2>
          <p className="mt-1 max-w-sm text-sm text-echo-muted">
            {search || selectedArtist
              ? 'Try clearing your search or selecting another artist.'
              : 'Browse community Echo songs, upload an audio file, or save a YouTube link.'}
          </p>
          {!search && !selectedArtist && (
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <Link to={ROUTES.BROWSE}>
                <Button leftIcon={<Compass className="h-4 w-4" />}>Browse Songs</Button>
              </Link>
              <Link to={ROUTES.UPLOAD}>
                <Button variant="secondary" leftIcon={<Upload className="h-4 w-4" />}>
                  Upload audio
                </Button>
              </Link>
              <Button
                variant="outline"
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={() => setIsYoutubeModalOpen(true)}
              >
                Add YouTube URL
              </Button>
            </div>
          )}
        </Card>
      ) : (
        <div className="space-y-1">
          {displayedTracks.map((track, idx) => {
            const id = track.id || track._id
            return (
              <LibraryTrackRow
                key={`${track.type}-${id}`}
                track={track}
                index={idx}
                currentUserId={user?.id}
                isSelected={(currentTrack?.id || currentTrack?._id) === id}
                isPlaying={isPlaying}
                isLiked={favoriteIds.has(id)}
                onPlay={handlePlay}
                onViewDetails={(item) => navigate(`${ROUTES.SONG_DETAIL}/${item.id || item._id}`)}
                onPlayNext={handlePlayNext}
                onAddToQueue={handleAddToQueue}
                onToggleFavorite={handleToggleFavorite}
                onAddToPlaylist={setTrackForPlaylist}
                onRemoveFromLibrary={handleRemoveFromLibrary}
                onEdit={setSongToEdit}
                onDelete={setTrackToDelete}
              />
            )
          })}
        </div>
      )}

      <AddYoutubeModal
        isOpen={isYoutubeModalOpen}
        onClose={() => setIsYoutubeModalOpen(false)}
        onSuccess={() => fetchLibrary().catch(() => {})}
      />

      <EditSongModal
        song={songToEdit}
        isOpen={Boolean(songToEdit)}
        onClose={() => setSongToEdit(null)}
      />

      <AddToPlaylistModal
        track={trackForPlaylist}
        isOpen={Boolean(trackForPlaylist)}
        onClose={() => setTrackForPlaylist(null)}
      />

      <Modal
        isOpen={Boolean(trackToDelete)}
        onClose={() => !isDeleting && setTrackToDelete(null)}
        title="Delete uploaded song?"
        description="This permanently removes the song file from Echo for all listeners."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setTrackToDelete(null)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button variant="highlight" isLoading={isDeleting} onClick={confirmDelete}>
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-echo-muted">
          Track: <span className="font-medium text-echo-text">{trackToDelete?.title}</span>
        </p>
      </Modal>
    </section>
  )
}
