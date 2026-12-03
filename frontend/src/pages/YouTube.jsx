import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CheckCircle2,
  Clock,
  Link2,
  ListMusic,
  ListPlus,
  Pause,
  Play,
  Plus,
  Search,
  TrendingUp,
  Video,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { FavoriteButton } from '../components/common/FavoriteButton'
import { AddToPlaylistModal } from '../components/playlist/AddToPlaylistModal'
import { EditSongModal } from '../components/song/EditSongModal'
import { TrackCard } from '../components/song/TrackCard'
import { AddYoutubeModal } from '../components/youtube/AddYoutubeModal'
import {
  Button,
  Card,
  ErrorMessage,
  Input,
  Modal,
  PageHeader,
  Skeleton,
} from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useToast } from '../hooks/useToast'
import * as youtubeService from '../services/youtubeService.js'
import { useLibraryStore } from '../store/libraryStore.js'
import { usePlayerStore } from '../store/playerStore.js'
import { useYoutubeStore } from '../store/youtubeStore.js'
import { formatDuration } from '../utils/format'
import { enqueueTrackWithFeedback } from '../utils/queueFeedback'
import { consumeShareIntent, subscribeShareIntents } from '../utils/shareIntent.js'

function toPlayerYoutubeTrack(track) {
  const artwork = track.coverImage || track.thumbnail || ''
  return {
    ...track,
    id: track._id || track.id,
    type: 'youtube',
    sourceType: 'youtube',
    platform: track.platform || 'youtube',
    artist: track.artist || track.channel || 'Unknown Artist',
    thumbnail: artwork,
    coverImage: artwork,
  }
}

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
    <Card variant="glass" className="flex flex-col justify-between gap-3 p-3.5 transition-colors hover:border-echo-text/20">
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

export function YouTube() {
  const tracks = useYoutubeStore((state) => state.tracks)
  const isLoading = useYoutubeStore((state) => state.isLoading)
  const error = useYoutubeStore((state) => state.error)
  const fetchTracks = useYoutubeStore((state) => state.fetchTracks)
  const saveTrack = useYoutubeStore((state) => state.saveTrack)
  const deleteTrack = useYoutubeStore((state) => state.deleteTrack)
  const setCurrentYoutubeTrack = useYoutubeStore((state) => state.setCurrentYoutubeTrack)

  const searchQueryInStore = useYoutubeStore((state) => state.searchQuery)
  const searchResults = useYoutubeStore((state) => state.searchResults)
  const recentSearches = useYoutubeStore((state) => state.recentSearches)
  const isSearching = useYoutubeStore((state) => state.isSearching)
  const searchError = useYoutubeStore((state) => state.searchError)
  const searchYoutube = useYoutubeStore((state) => state.searchYoutube)
  const clearSearch = useYoutubeStore((state) => state.clearSearch)

  const removeLibraryTrack = useLibraryStore((state) => state.removeTrack)

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const playTrack = usePlayerStore((state) => state.play)
  const togglePlay = usePlayerStore((state) => state.togglePlay)
  const addToQueue = usePlayerStore((state) => state.addToQueue)
  const playNext = usePlayerStore((state) => state.playNext)
  const removeFromQueue = usePlayerStore((state) => state.removeFromQueue)
  const resetPlayer = usePlayerStore((state) => state.resetPlayer)

  const toast = useToast()
  const [searchInput, setSearchInput] = useState(searchQueryInStore || '')
  const [addingYoutubeId, setAddingYoutubeId] = useState(null)
  const [communityFeed, setCommunityFeed] = useState({ recentlyShared: [], trending: [] })
  const [feedError, setFeedError] = useState(null)
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [sharedYoutubeUrl, setSharedYoutubeUrl] = useState('')
  const [trackToDelete, setTrackToDelete] = useState(null)
  const [songToEdit, setSongToEdit] = useState(null)
  const [trackForPlaylist, setTrackForPlaylist] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const debounceTimerRef = useRef(null)

  const applyFeedResult = useCallback((globalTracks, feedData) => {
    setFeedError(null)
    if (feedData) {
      setCommunityFeed({
        recentlyShared: feedData.recentlyShared || feedData.tracks || [],
        trending: feedData.trending || [],
      })
    } else {
      setCommunityFeed({ recentlyShared: globalTracks || [], trending: [] })
    }
  }, [])

  const loadCommunityLinks = useCallback(async () => {
    try {
      const [globalTracks, feedData] = await Promise.all([
        fetchTracks(),
        youtubeService.browseYoutubeFeed({ limit: 30 }).catch(() => null),
      ])
      applyFeedResult(globalTracks, feedData)
    } catch {
      setFeedError('Unable to load community links.')
    }
  }, [fetchTracks, applyFeedResult])

  useEffect(() => {
    let active = true
    Promise.all([
      fetchTracks(),
      youtubeService.browseYoutubeFeed({ limit: 30 }).catch(() => null),
    ])
      .then(([globalTracks, feedData]) => {
        if (active) applyFeedResult(globalTracks, feedData)
      })
      .catch(() => {
        if (active) setFeedError('Unable to load community links.')
      })
    return () => {
      active = false
    }
  }, [fetchTracks, applyFeedResult])

  useEffect(() => {
    const consumePending = () => {
      const shared = consumeShareIntent('youtube')
      if (shared?.url) {
        setSharedYoutubeUrl(shared.url)
        setIsAddOpen(true)
      }
    }
    consumePending()
    return subscribeShareIntents((payload) => {
      if (payload?.type === 'youtube') consumePending()
    })
  }, [])

  // Debounced YouTube search as the user types in "Search any song..."
  useEffect(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
    const trimmed = searchInput.trim()

    if (!trimmed) {
      clearSearch()
      return undefined
    }

    // If the user pastes a direct YouTube URL, let them open quick-add modal smoothly or skip remote text search
    if (/^(https?:\/\/)?(www\.|music\.|m\.)?(youtube\.com|youtu\.be)\//i.test(trimmed)) {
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
    if (/^(https?:\/\/)?(www\.|music\.|m\.)?(youtube\.com|youtu\.be)\//i.test(trimmed)) {
      setSharedYoutubeUrl(trimmed)
      setIsAddOpen(true)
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
        loadCommunityLinks()
      }
    } catch (err) {
      toast.error('Failed to add', err?.message || 'Could not save YouTube link.')
    } finally {
      setAddingYoutubeId(null)
    }
  }

  const recentlySharedTracks = useMemo(() => {
    const base = communityFeed.recentlyShared.length > 0 ? communityFeed.recentlyShared : tracks
    return base.map(toPlayerYoutubeTrack)
  }, [communityFeed.recentlyShared, tracks])

  const trendingTracks = useMemo(() => {
    return (communityFeed.trending || []).map(toPlayerYoutubeTrack).slice(0, 8)
  }, [communityFeed.trending])

  const handlePlay = (track, list) => {
    setCurrentYoutubeTrack(track)
    const id = track.id || track._id
    if ((currentTrack?.id || currentTrack?._id) === id) {
      togglePlay()
      return
    }
    const sourceList = list || recentlySharedTracks
    const idx = sourceList.findIndex((item) => item.id === id)
    const upcoming = idx >= 0 ? sourceList.slice(idx + 1) : sourceList
    playTrack(track, upcoming)
  }

  const handleAddToQueue = (track) => enqueueTrackWithFeedback(toast, addToQueue, track, 'queue')

  const handlePlayNext = (track) => enqueueTrackWithFeedback(toast, playNext, track, 'next')

  const confirmDelete = async () => {
    if (!trackToDelete) return
    const id = trackToDelete.id || trackToDelete._id
    setIsDeleting(true)
    try {
      await deleteTrack(id)
      removeLibraryTrack(id)
      removeFromQueue(id)
      if ((currentTrack?.id || currentTrack?._id) === id) {
        resetPlayer()
      }
      toast.success('YouTube track removed', trackToDelete.title)
      setTrackToDelete(null)
      loadCommunityLinks()
    } catch {
      toast.error('Delete failed', 'Unable to remove YouTube track.')
    } finally {
      setIsDeleting(false)
    }
  }

  const hasActiveSearch = Boolean(searchInput.trim() && (searchQueryInStore || isSearching || searchError))

  return (
    <section className="min-w-0 space-y-6">
      <PageHeader
        title="Community Links"
        description={`${recentlySharedTracks.length} shared YouTube ${recentlySharedTracks.length === 1 ? 'link' : 'links'} across Echo — search any song on YouTube or paste a link to add.`}
        actions={
          <Button
            variant="secondary"
            leftIcon={<Link2 className="h-4 w-4" />}
            onClick={() => setIsAddOpen(true)}
          >
            Paste URL / Playlist
          </Button>
        }
      />

      <Card variant="glass" className="space-y-3 p-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search any song..."
              leftIcon={<Search className="h-4 w-4" />}
              aria-label="Search any song on YouTube"
              className="pr-9"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Clear YouTube search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-echo-muted hover:text-echo-text cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <Button type="submit" isLoading={isSearching} leftIcon={<Search className="h-4 w-4" />}>
            Search
          </Button>
        </form>

        {recentSearches.length > 0 && !searchInput.trim() && (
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

      <ErrorMessage message={error || feedError || searchError} />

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
                    onPlayExisting={(track) => handlePlay(track, [track])}
                    onAddExistingToQueue={handleAddToQueue}
                    onAddExistingToPlaylist={setTrackForPlaylist}
                  />
                )
              })}
            </div>
          )}
        </div>
      )}

      {isLoading && recentlySharedTracks.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-60 w-full" />
          <Skeleton className="h-60 w-full" />
          <Skeleton className="h-60 w-full hidden lg:block" />
        </div>
      ) : recentlySharedTracks.length === 0 ? (
        !hasActiveSearch && (
          <Card variant="glass" className="flex flex-col items-center justify-center py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-echo-highlight/15 text-echo-highlight">
              <Video className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-echo-text">No Community Links yet</h2>
            <p className="mt-1 max-w-sm text-sm text-echo-muted">
              Search any song above or paste a YouTube link to share music with the Echo community.
            </p>
          </Card>
        )
      ) : (
        <div className="space-y-8">
          {trendingTracks.length > 0 && (
            <div className="space-y-3.5">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-echo-highlight" />
                <h2 className="text-lg font-semibold text-echo-text">Trending YouTube Links</h2>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {trendingTracks.map((track) => (
                  <TrackCard
                    key={`yt-trending-${track.id}`}
                    track={track}
                    isSelected={(currentTrack?.id || currentTrack?._id) === track.id}
                    isPlaying={isPlaying}
                    onPlay={(item) => handlePlay(item, trendingTracks)}
                    onAddToQueue={handleAddToQueue}
                    onPlayNext={handlePlayNext}
                    onAddToPlaylist={setTrackForPlaylist}
                    onEdit={setSongToEdit}
                    onDelete={setTrackToDelete}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3.5">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-echo-primary" />
              <h2 className="text-lg font-semibold text-echo-text">Recently Shared YouTube Links</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {recentlySharedTracks.map((track) => (
                <TrackCard
                  key={`yt-recent-${track.id}`}
                  track={track}
                  isSelected={(currentTrack?.id || currentTrack?._id) === track.id}
                  isPlaying={isPlaying}
                  onPlay={(item) => handlePlay(item, recentlySharedTracks)}
                  onAddToQueue={handleAddToQueue}
                  onPlayNext={handlePlayNext}
                  onAddToPlaylist={setTrackForPlaylist}
                  onEdit={setSongToEdit}
                  onDelete={setTrackToDelete}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      <AddYoutubeModal
        isOpen={isAddOpen}
        initialUrl={sharedYoutubeUrl}
        onClose={() => {
          setIsAddOpen(false)
          setSharedYoutubeUrl('')
          loadCommunityLinks()
        }}
      />

      <EditSongModal
        song={songToEdit}
        isOpen={Boolean(songToEdit)}
        onClose={() => setSongToEdit(null)}
        onSuccess={() => loadCommunityLinks()}
      />

      <AddToPlaylistModal
        track={trackForPlaylist}
        isOpen={Boolean(trackForPlaylist)}
        onClose={() => setTrackForPlaylist(null)}
      />

      <Modal
        isOpen={Boolean(trackToDelete)}
        onClose={() => !isDeleting && setTrackToDelete(null)}
        title="Delete YouTube track?"
        description="This removes the shared link from Echo."
        footer={
          <>
            <Button variant="ghost" onClick={() => setTrackToDelete(null)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button variant="highlight" onClick={confirmDelete} isLoading={isDeleting}>
              Delete track
            </Button>
          </>
        }
      >
        <p className="text-sm text-echo-text">
          Remove <span className="font-semibold">{trackToDelete?.title}</span>?
        </p>
      </Modal>
    </section>
  )
}
