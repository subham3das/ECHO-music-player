import { useCallback, useEffect, useMemo, useState } from 'react'
import { Heart, ListPlus, Play, Search, Shuffle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AddToPlaylistModal } from '../components/playlist/AddToPlaylistModal'
import { EditSongModal } from '../components/song/EditSongModal'
import { TrackCard } from '../components/song/TrackCard'
import { Button, Card, Dropdown, ErrorMessage, Input, PageHeader, Skeleton, Tabs } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useToast } from '../hooks/useToast'
import { useFavoriteStore } from '../store/favoriteStore.js'
import { usePlayerStore } from '../store/playerStore.js'
import { enqueueTrackWithFeedback } from '../utils/queueFeedback'
import {
  filterTracks,
  shuffleTracksForPlayback,
  sortTracks,
  splitTracksBySource,
} from '../utils/trackCollections.js'

const FAVORITES_SORT_OPTIONS = [
  { label: 'Recently Liked', value: 'recent' },
  { label: 'Title A–Z', value: 'title' },
  { label: 'Artist A–Z', value: 'artist' },
  { label: 'Most Played', value: 'plays' },
]

export function Favorites() {
  const favorites = useFavoriteStore((state) => state.favorites)
  const isLoading = useFavoriteStore((state) => state.isLoading)
  const hasLoaded = useFavoriteStore((state) => state.hasLoaded)
  const error = useFavoriteStore((state) => state.error)
  const fetchFavorites = useFavoriteStore((state) => state.fetchFavorites)
  const removeFavorite = useFavoriteStore((state) => state.removeFavorite)

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const shuffleMode = usePlayerStore((state) => state.shuffleMode)
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle)
  const playTrack = usePlayerStore((state) => state.play)
  const togglePlay = usePlayerStore((state) => state.togglePlay)
  const addToQueue = usePlayerStore((state) => state.addToQueue)
  const playNext = usePlayerStore((state) => state.playNext)

  const toast = useToast()
  const [sourceTab, setSourceTab] = useState('uploaded')
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState('recent')
  const [songToEdit, setSongToEdit] = useState(null)
  const [trackForPlaylist, setTrackForPlaylist] = useState(null)

  const refreshFavorites = useCallback(() => {
    fetchFavorites().catch(() => {})
  }, [fetchFavorites])

  useEffect(() => {
    if (!hasLoaded) {
      refreshFavorites()
    }
  }, [hasLoaded, refreshFavorites])

  useEffect(() => {
    window.addEventListener('echo:refresh', refreshFavorites)
    return () => window.removeEventListener('echo:refresh', refreshFavorites)
  }, [refreshFavorites])

  const { uploaded, youtube } = useMemo(() => splitTracksBySource(favorites), [favorites])

  const sourceTabs = useMemo(
    () => [
      { label: `🎵 Favorite Echo (${uploaded.length})`, value: 'uploaded' },
      { label: `▶ Favorite YouTube (${youtube.length})`, value: 'youtube' },
    ],
    [uploaded.length, youtube.length],
  )

  const activeTab =
    sourceTab === 'uploaded' && uploaded.length === 0 && youtube.length > 0
      ? 'youtube'
      : sourceTab === 'youtube' && youtube.length === 0 && uploaded.length > 0
        ? 'uploaded'
        : sourceTab

  const activeSourceTracks = activeTab === 'youtube' ? youtube : uploaded

  const visibleTracks = useMemo(() => {
    const filtered = filterTracks(activeSourceTracks, { search })
    return sortTracks(filtered, sortBy)
  }, [activeSourceTracks, search, sortBy])

  const handlePlayAll = () => {
    if (visibleTracks.length === 0) return
    playTrack(visibleTracks[0], visibleTracks.slice(1))
  }

  const handleShuffleAll = () => {
    const { first, upcoming } = shuffleTracksForPlayback(visibleTracks)
    if (!first) return
    if (!shuffleMode) toggleShuffle()
    playTrack(first, upcoming)
  }

  const handleQueueAll = () => {
    if (visibleTracks.length === 0) return
    if (!currentTrack) {
      playTrack(visibleTracks[0], visibleTracks.slice(1))
      toast.info('Playing and queued favorites', `${visibleTracks.length} tracks ready`)
      return
    }

    let addedCount = 0
    let rejectedMsg = ''
    for (const track of visibleTracks) {
      const res = addToQueue(track)
      if (res?.rejected) {
        rejectedMsg = res.message || 'Switch player to queue this source type.'
        break
      }
      if (res?.added) addedCount += 1
    }

    if (rejectedMsg) {
      if (toast.warning) {
        toast.warning(rejectedMsg)
      } else {
        toast.error('Cannot mix queues', rejectedMsg)
      }
    } else if (addedCount > 0) {
      toast.info('Queued favorite tracks', `${addedCount} ${addedCount === 1 ? 'song' : 'songs'} added to queue`)
    } else {
      toast.info('Already in queue', 'All selected favorites are already queued.')
    }
  }

  const handlePlaySong = (song) => {
    const songId = song.id || song._id
    if ((currentTrack?.id || currentTrack?._id) === songId) {
      togglePlay()
      return
    }
    const idx = visibleTracks.findIndex((item) => (item.id || item._id) === songId)
    const upcoming = idx >= 0 ? visibleTracks.slice(idx + 1) : visibleTracks
    playTrack(song, upcoming)
  }

  const handleRemoveFavorite = async (song) => {
    const songId = song.id || song._id
    try {
      await removeFavorite(songId)
      toast.info('Removed from favorites', song.title)
    } catch {
      toast.error('Failed to remove favorite', 'Please try again.')
    }
  }

  const activeLabel = activeTab === 'youtube' ? 'Favorite YouTube Songs' : 'Favorite Echo Songs'

  return (
    <section className="min-w-0 space-y-6">
      <PageHeader
        title="Favorites"
        description={`${favorites.length} ${favorites.length === 1 ? 'liked song' : 'liked songs'} · Echo & YouTube kept separate`}
        actions={
          visibleTracks.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={handlePlayAll} leftIcon={<Play className="ml-0.5 h-4 w-4" />}>
                Play All
              </Button>
              <Button
                variant="secondary"
                onClick={handleShuffleAll}
                leftIcon={<Shuffle className="h-4 w-4" />}
              >
                Shuffle
              </Button>
              <Button
                variant="outline"
                onClick={handleQueueAll}
                leftIcon={<ListPlus className="h-4 w-4" />}
              >
                Queue All
              </Button>
            </div>
          )
        }
      />

      {favorites.length > 0 && (
        <div className="space-y-3">
          <Tabs items={sourceTabs} activeValue={activeTab} onChange={setSourceTab} />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex-1">
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${activeLabel.toLowerCase()}...`}
                leftIcon={<Search className="h-4 w-4" />}
                aria-label="Search favorites"
              />
            </div>
            <div className="w-full sm:w-48">
              <Dropdown
                options={FAVORITES_SORT_OPTIONS}
                value={sortBy}
                onChange={setSortBy}
                placeholder="Sort by"
              />
            </div>
          </div>
        </div>
      )}

      <ErrorMessage message={error} />

      {isLoading && favorites.length === 0 ? (
        <div className="space-y-2.5">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : favorites.length === 0 ? (
        <Card variant="glass" className="flex flex-col items-center justify-center py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-echo-highlight/15 text-echo-highlight">
            <Heart className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-echo-text">No favorites yet</h2>
          <p className="mt-1 max-w-sm text-sm text-echo-muted">
            Tap the heart on any Echo or YouTube song to collect your favorite tracks here.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <Link to={ROUTES.LIBRARY}>
              <Button variant="secondary">Open Library</Button>
            </Link>
            <Link to={ROUTES.BROWSE}>
              <Button variant="outline">Browse Songs</Button>
            </Link>
          </div>
        </Card>
      ) : visibleTracks.length === 0 ? (
        <Card variant="glass" className="flex flex-col items-center justify-center py-12 text-center">
          <p className="text-sm font-medium text-echo-text">
            {search ? 'No matching favorite songs found' : `No ${activeLabel.toLowerCase()} yet`}
          </p>
          <p className="mt-1 text-xs text-echo-muted">
            {search
              ? 'Try another title or artist name.'
              : activeTab === 'youtube'
                ? 'Favorite any YouTube song from Browse, Search, or the Player.'
                : 'Favorite any Echo song from Browse, Library, or the Player.'}
          </p>
        </Card>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-semibold text-echo-text">{activeLabel}</h2>
            <span className="text-xs text-echo-muted">
              {visibleTracks.length} {visibleTracks.length === 1 ? 'song' : 'songs'}
            </span>
          </div>
          {visibleTracks.map((song) => {
            const songId = song.id || song._id
            return (
              <TrackCard
                key={`${activeTab}-${songId}`}
                track={{ ...song, isFavorite: true }}
                viewMode="list"
                isSelected={(currentTrack?.id || currentTrack?._id) === songId}
                isPlaying={isPlaying}
                onPlay={handlePlaySong}
                onFavorite={handleRemoveFavorite}
                onAddToQueue={(item) => enqueueTrackWithFeedback(toast, addToQueue, item, 'queue')}
                onPlayNext={(item) => enqueueTrackWithFeedback(toast, playNext, item, 'next')}
                onEdit={setSongToEdit}
                onAddToPlaylist={setTrackForPlaylist}
              />
            )
          })}
        </div>
      )}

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
    </section>
  )
}
