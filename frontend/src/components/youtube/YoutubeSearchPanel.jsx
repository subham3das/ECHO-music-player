import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  ListMusic,
  ListPlus,
  Pause,
  Play,
  Plus,
  Search,
  Video,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { useToast } from '../../hooks/useToast'
import { usePlayerStore } from '../../store/playerStore.js'
import { useYoutubeStore } from '../../store/youtubeStore.js'
import { formatDuration } from '../../utils/format'
import { enqueueTrackWithFeedback } from '../../utils/queueFeedback'
import { toPlayerYoutubeTrack } from '../../utils/trackSource.js'
import { FavoriteButton } from '../common/FavoriteButton'
import { Button, Card, ErrorMessage, Skeleton } from '../ui'

const YOUTUBE_URL_RE = /^(https?:\/\/)?(www\.|music\.|m\.)?(youtube\.com|youtu\.be)\//i

function YoutubeSearchResultCard({
  result,
  isAdding,
  isSelected,
  isPlaying,
  onAdd,
  onPlayExisting,
  onAddExistingToQueue,
  onAddExistingToPlaylist,
}) {
  const existing = result.alreadyExists ? result.existingSong : null
  const existingId = existing?.id || existing?._id
  const sharerName = existing?.sharedBy?.name || 'Echo Member'

  return (
    <Card
      variant="glass"
      className="flex flex-col justify-between gap-3 p-3.5 transition-colors hover:border-echo-text/20"
    >
      <div className="flex items-start gap-3">
        <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-xl border border-echo-border bg-echo-bg">
          {result.thumbnail ? (
            <img
              src={result.thumbnail}
              alt={result.title}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-echo-highlight">
              <Video className="h-6 w-6" />
            </div>
          )}
          {(result.duration > 0 || result.durationLabel) && (
            <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
              {result.duration > 0 ? formatDuration(result.duration) : result.durationLabel}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            {existingId ? (
              <Link
                to={`${ROUTES.SONG_DETAIL}/${existingId}`}
                className="line-clamp-2 text-sm font-semibold text-echo-text hover:underline"
              >
                {result.title}
              </Link>
            ) : (
              <p className="line-clamp-2 text-sm font-semibold text-echo-text">{result.title}</p>
            )}
            <span className="shrink-0 rounded bg-echo-highlight/15 px-1.5 py-0.5 text-[10px] font-medium text-echo-highlight">
              ▶ YouTube
            </span>
          </div>

          <p className="mt-0.5 truncate text-xs text-echo-muted">
            {result.channel || result.artist || 'YouTube'}
          </p>

          {result.artist &&
            result.channel &&
            result.artist.toLowerCase() !== result.channel.toLowerCase() && (
              <p className="mt-0.5 truncate text-[11px] text-echo-muted/80">
                Artist: {result.artist}
              </p>
            )}
        </div>
      </div>

      {existing ? (
        <div className="space-y-2 border-t border-echo-border pt-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
            <span className="inline-flex items-center gap-1 font-medium text-echo-secondary">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Already in Echo
            </span>
            <span className="truncate text-[11px] text-echo-muted">
              Shared by {sharerName}
            </span>
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onPlayExisting(toPlayerYoutubeTrack(existing))}
              leftIcon={
                isSelected && isPlaying ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="ml-0.5 h-3.5 w-3.5" />
                )
              }
              className="flex-1"
            >
              {isSelected && isPlaying ? 'Pause' : 'Play'}
            </Button>

            <FavoriteButton track={existing} size="sm" />

            <Button
              size="icon"
              variant="ghost"
              onClick={() => onAddExistingToQueue(toPlayerYoutubeTrack(existing))}
              aria-label={`Add ${result.title} to queue`}
              title="Add to queue"
              className="h-8 w-8 shrink-0"
            >
              <ListPlus className="h-4 w-4 text-echo-secondary" />
            </Button>

            {onAddExistingToPlaylist && (
              <Button
                size="icon"
                variant="ghost"
                onClick={() => onAddExistingToPlaylist(existing)}
                aria-label={`Add ${result.title} to playlist`}
                title="Add to playlist"
                className="h-8 w-8 shrink-0"
              >
                <ListMusic className="h-4 w-4 text-echo-primary" />
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="border-t border-echo-border pt-2.5">
          <Button
            size="sm"
            variant="primary"
            onClick={() => onAdd(result)}
            isLoading={isAdding}
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            className="w-full"
          >
            Add to Echo
          </Button>
        </div>
      )}
    </Card>
  )
}

export function YoutubeSearchPanel({
  title,
  description,
  badge,
  compact = false,
  onTrackAdded,
  onAddExistingToPlaylist,
  onOpenUrlModal,
}) {
  const saveTrack = useYoutubeStore((state) => state.saveTrack)
  const searchQueryInStore = useYoutubeStore((state) => state.searchQuery)
  const searchResults = useYoutubeStore((state) => state.searchResults)
  const recentSearches = useYoutubeStore((state) => state.recentSearches)
  const isSearching = useYoutubeStore((state) => state.isSearching)
  const searchError = useYoutubeStore((state) => state.searchError)
  const searchYoutube = useYoutubeStore((state) => state.searchYoutube)
  const clearSearch = useYoutubeStore((state) => state.clearSearch)

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const playTrack = usePlayerStore((state) => state.play)
  const togglePlay = usePlayerStore((state) => state.togglePlay)
  const addToQueue = usePlayerStore((state) => state.addToQueue)

  const toast = useToast()
  const [searchInput, setSearchInput] = useState(searchQueryInStore || '')
  const [addingYoutubeId, setAddingYoutubeId] = useState(null)
  const debounceTimerRef = useRef(null)

  useEffect(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
    const trimmed = searchInput.trim()

    if (!trimmed) {
      clearSearch()
      return undefined
    }

    if (YOUTUBE_URL_RE.test(trimmed)) {
      return undefined
    }

    debounceTimerRef.current = setTimeout(() => {
      searchYoutube(trimmed).catch(() => {})
    }, 350)

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
    }
  }, [searchInput, searchYoutube, clearSearch])

  const handleSearchSubmit = (e) => {
    e.preventDefault()
    const trimmed = searchInput.trim()
    if (!trimmed) return
    if (YOUTUBE_URL_RE.test(trimmed) && onOpenUrlModal) {
      onOpenUrlModal(trimmed)
      return
    }
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
    searchYoutube(trimmed).catch(() => {})
  }

  const handleClearSearch = () => {
    setSearchInput('')
    clearSearch()
  }

  const handleAddSearchResult = async (result) => {
    if (addingYoutubeId) return
    setAddingYoutubeId(result.youtubeId)
    try {
      const res = await saveTrack({
        url: result.youtubeUrl,
        youtubeId: result.youtubeId,
        title: result.title,
        artist: result.artist,
        channel: result.channel,
        thumbnail: result.thumbnail,
        duration: result.duration,
      })
      if (res?.duplicate) {
        toast.info(
          'Already in Echo',
          `Already shared by ${res.track?.sharedBy?.name || 'Echo Member'}`,
        )
      } else {
        toast.success('Added to Community Links', result.title)
        onTrackAdded?.(res?.track)
      }
    } catch (err) {
      toast.error('Failed to add', err?.message || 'Could not save YouTube link.')
    } finally {
      setAddingYoutubeId(null)
    }
  }

  const handlePlayExisting = (track) => {
    const id = track.id || track._id
    if ((currentTrack?.id || currentTrack?._id) === id) {
      togglePlay()
      return
    }
    playTrack(track, [])
  }

  const handleAddExistingToQueue = (track) =>
    enqueueTrackWithFeedback(toast, addToQueue, track, 'queue')

  const hasActiveSearch = Boolean(
    searchInput.trim() && (searchQueryInStore || isSearching || searchError),
  )

  const searchBar = (
    <form
      onSubmit={handleSearchSubmit}
      className="flex items-center gap-2 rounded-full border border-echo-border/90 bg-echo-surface/80 py-1.5 pl-4 pr-1.5 backdrop-blur-xl transition-colors focus-within:border-echo-primary/60"
    >
      <input
        type="text"
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
        placeholder="Search any song..."
        aria-label="Search any song on YouTube"
        className="h-9 min-w-0 flex-1 bg-transparent text-sm text-echo-text placeholder:text-echo-muted focus:outline-none"
      />
      {searchInput && (
        <button
          type="button"
          onClick={handleClearSearch}
          aria-label="Clear YouTube search"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-echo-muted hover:bg-[var(--echo-hover)] hover:text-echo-text"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      <Button
        type="submit"
        size="icon"
        isLoading={isSearching}
        aria-label="Search YouTube"
        title="Search"
        className="!h-9 !w-9 shrink-0 rounded-full"
      >
        {!isSearching && <Search className="h-4 w-4" />}
      </Button>
    </form>
  )

  return (
    <div data-testid="youtube-search-panel" className="space-y-4">
      {compact && !title ? (
        searchBar
      ) : (
        <Card
          variant="glass"
          className={
            title
              ? 'space-y-3 border-echo-highlight/25 bg-gradient-to-r from-echo-highlight/10 via-echo-surface/90 to-echo-primary/10 p-4 sm:p-5'
              : 'space-y-3 p-4'
          }
        >
          {title && (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-echo-highlight/20 text-echo-highlight">
                  <Video className="h-3.5 w-3.5" />
                </span>
                <h2 className="text-base font-semibold text-echo-text">{title}</h2>
                {badge && (
                  <span className="rounded-full bg-echo-highlight/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-echo-highlight">
                    {badge}
                  </span>
                )}
              </div>
              {description && <p className="text-xs text-echo-muted sm:text-sm">{description}</p>}
            </div>
          )}

          {searchBar}

          {!compact && recentSearches.length > 0 && !searchInput.trim() && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-echo-muted">Recent searches:</span>
              {recentSearches.map((recent) => (
                <button
                  key={recent}
                  type="button"
                  onClick={() => {
                    setSearchInput(recent)
                    searchYoutube(recent).catch(() => {})
                  }}
                  className="cursor-pointer rounded-full border border-echo-border bg-echo-surface px-2.5 py-0.5 text-[11px] text-echo-text transition-colors hover:border-echo-primary/50 hover:text-echo-primary"
                >
                  {recent}
                </button>
              ))}
            </div>
          )}
        </Card>
      )}

      <ErrorMessage message={searchError} />

      {hasActiveSearch && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Video className="h-4 w-4 text-echo-highlight" />
              <h2 className="text-lg font-semibold text-echo-text">
                {isSearching
                  ? `Searching YouTube for "${searchInput.trim()}"...`
                  : `YouTube Results (${searchResults.length})`}
              </h2>
            </div>
            <Button variant="ghost" size="sm" onClick={handleClearSearch}>
              Clear results
            </Button>
          </div>

          {isSearching ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Skeleton className="h-36 w-full" />
              <Skeleton className="h-36 w-full" />
              <Skeleton className="h-36 w-full hidden sm:block" />
              <Skeleton className="h-36 w-full hidden lg:block" />
            </div>
          ) : searchResults.length === 0 && !searchError ? (
            <Card variant="glass" className="py-10 text-center">
              <p className="text-sm font-medium text-echo-text">No results found</p>
              <p className="mt-1 text-xs text-echo-muted">
                Try another song name, artist, or paste a direct YouTube link.
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {searchResults.map((result) => {
                const existingId = result.existingSong?.id || result.existingSong?._id
                return (
                  <YoutubeSearchResultCard
                    key={`yt-search-${result.youtubeId}`}
                    result={result}
                    isAdding={addingYoutubeId === result.youtubeId}
                    isSelected={Boolean(
                      existingId && (currentTrack?.id || currentTrack?._id) === existingId,
                    )}
                    isPlaying={isPlaying}
                    onAdd={handleAddSearchResult}
                    onPlayExisting={handlePlayExisting}
                    onAddExistingToQueue={handleAddExistingToQueue}
                    onAddExistingToPlaylist={onAddExistingToPlaylist}
                  />
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
