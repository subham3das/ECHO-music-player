import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Compass, Disc3, Flame, History, Sparkles, Upload, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AddToPlaylistModal } from '../components/playlist/AddToPlaylistModal'
import { EditSongModal } from '../components/song/EditSongModal'
import { TrackCard } from '../components/song/TrackCard'
import { Avatar, Button, Card, ErrorMessage, PageHeader, Skeleton } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import * as songService from '../services/songService.js'
import { useFavoriteStore } from '../store/favoriteStore.js'
import { useLibraryStore } from '../store/libraryStore.js'
import { usePlayerStore } from '../store/playerStore.js'
import { useSongStore } from '../store/songStore.js'

export function Home() {
  const { user } = useAuth()
  const libraryTracks = useLibraryStore((state) => state.tracks)
  const addToLibrary = useLibraryStore((state) => state.addToLibrary)
  const removeFromLibrary = useLibraryStore((state) => state.removeFromLibrary)
  const fetchLibrary = useLibraryStore((state) => state.fetchLibrary)

  const deleteSong = useSongStore((state) => state.deleteSong)
  const fetchFavorites = useFavoriteStore((state) => state.fetchFavorites)
  const hasLoadedFavorites = useFavoriteStore((state) => state.hasLoaded)

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const playTrack = usePlayerStore((state) => state.play)
  const togglePlay = usePlayerStore((state) => state.togglePlay)
  const addToQueue = usePlayerStore((state) => state.addToQueue)
  const playNext = usePlayerStore((state) => state.playNext)
  const removeFromQueue = usePlayerStore((state) => state.removeFromQueue)
  const resetPlayer = usePlayerStore((state) => state.resetPlayer)

  const toast = useToast()
  const [feed, setFeed] = useState({
    recentlyPlayed: [],
    trending: [],
    newUploads: [],
    earlyContributors: [],
    recommended: [],
    library: [],
    popular: [],
  })
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [songToEdit, setSongToEdit] = useState(null)
  const [trackForPlaylist, setTrackForPlaylist] = useState(null)

  const loadHome = useCallback(async () => {
    try {
      const data = await songService.getHomeFeed()
      setFeed({
        recentlyPlayed: data?.recentlyPlayed || [],
        trending: data?.trending || data?.popular || [],
        newUploads: data?.newUploads || [],
        earlyContributors: data?.earlyContributors || [],
        recommended: data?.recommended || [],
        library: data?.library || [],
        popular: data?.popular || [],
      })
      setError(null)
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Unable to load home feed.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    songService
      .getHomeFeed()
      .then((data) => {
        if (!active) return
        setFeed({
          recentlyPlayed: data?.recentlyPlayed || [],
          trending: data?.trending || data?.popular || [],
          newUploads: data?.newUploads || [],
          earlyContributors: data?.earlyContributors || [],
          recommended: data?.recommended || [],
          library: data?.library || [],
          popular: data?.popular || [],
        })
        setError(null)
      })
      .catch((err) => {
        if (!active) return
        setError(err?.response?.data?.message || err?.message || 'Unable to load home feed.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    fetchLibrary().catch(() => {})
    if (!hasLoadedFavorites) fetchFavorites().catch(() => {})
    return () => {
      active = false
    }
  }, [fetchLibrary, fetchFavorites, hasLoadedFavorites])

  const libraryIdSet = new Set(libraryTracks.map((t) => t.id || t._id))

  const handlePlay = (track, list) => {
    const id = track.id || track._id
    if ((currentTrack?.id || currentTrack?._id) === id) {
      togglePlay()
      return
    }
    const idx = list.findIndex((item) => (item.id || item._id) === id)
    const upcoming = idx >= 0 ? list.slice(idx + 1) : list
    playTrack(track, upcoming)
  }

  const handleAddToQueue = (track) => {
    addToQueue(track)
    toast.info('Added to queue', track.title)
  }

  const handlePlayNext = (track) => {
    playNext(track)
    toast.info('Playing next', track.title)
  }

  const handleAddToLibrary = async (track) => {
    const id = track.id || track._id
    try {
      await addToLibrary(id)
      toast.success('Added to Library', track.title)
      loadHome()
    } catch {
      toast.error('Failed to add', 'Could not add song to library.')
    }
  }

  const handleRemoveFromLibrary = async (track) => {
    const id = track.id || track._id
    try {
      await removeFromLibrary(id)
      toast.info('Removed from Library', track.title)
      loadHome()
    } catch {
      toast.error('Failed to remove', 'Could not remove song from library.')
    }
  }

  const handleDelete = async (track) => {
    const id = track.id || track._id
    try {
      await deleteSong(id)
      await removeFromLibrary(id).catch(() => {})
      removeFromQueue(id)
      if ((currentTrack?.id || currentTrack?._id) === id) {
        resetPlayer()
      }
      toast.success('Song deleted', `${track.title} removed.`)
      loadHome()
    } catch {
      toast.error('Delete failed', 'Could not delete song.')
    }
  }

  const userLibrary = libraryTracks.length > 0 ? libraryTracks.slice(0, 6) : feed.library
  const isAllEmpty =
    feed.recentlyPlayed.length === 0 &&
    feed.trending.length === 0 &&
    feed.newUploads.length === 0 &&
    feed.earlyContributors.length === 0 &&
    feed.recommended.length === 0 &&
    userLibrary.length === 0

  return (
    <section className="min-w-0 space-y-10">
      <PageHeader
        title={`Welcome back, ${user?.name || 'Listener'}`}
        description="Your Echo music space — personal library, community uploads, and in-app YouTube."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to={ROUTES.BROWSE}>
              <Button variant="secondary" leftIcon={<Compass className="h-4 w-4" />}>
                Browse Songs
              </Button>
            </Link>
            <Link to={ROUTES.UPLOAD}>
              <Button leftIcon={<Upload className="h-4 w-4" />}>Upload music</Button>
            </Link>
          </div>
        }
      />

      <ErrorMessage message={error} />

      <Card
        variant="glass"
        className="flex flex-col gap-4 border-echo-primary/25 bg-gradient-to-r from-echo-primary/10 via-echo-surface/80 to-echo-secondary/10 p-5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-echo-text">
            Help build Echo&apos;s community music library 🎵
          </h2>
          <p className="text-xs text-echo-muted sm:text-sm">
            Upload songs with correct artist details and become an early Echo contributor.
          </p>
        </div>
        <Link to={ROUTES.UPLOAD} className="shrink-0">
          <Button size="sm" leftIcon={<Upload className="h-3.5 w-3.5" />}>
            Upload song
          </Button>
        </Link>
      </Card>

      {isLoading && isAllEmpty ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full hidden sm:block" />
          <Skeleton className="h-48 w-full hidden lg:block" />
        </div>
      ) : isAllEmpty ? (
        <Card variant="glass" className="flex flex-col items-center justify-center py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-echo-primary/15 text-echo-primary">
            <Disc3 className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-echo-text">Welcome to Echo</h2>
          <p className="mt-1 max-w-sm text-sm text-echo-muted">
            Browse songs uploaded by the community, upload your own audio tracks, or save YouTube links.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <Link to={ROUTES.BROWSE}>
              <Button leftIcon={<Compass className="h-4 w-4" />}>Browse Songs</Button>
            </Link>
            <Link to={ROUTES.UPLOAD}>
              <Button variant="secondary" leftIcon={<Upload className="h-4 w-4" />}>
                Upload audio
              </Button>
            </Link>
            <Link to={ROUTES.YOUTUBE}>
              <Button variant="outline">YouTube Links</Button>
            </Link>
          </div>
        </Card>
      ) : (
        <>
          {feed.recentlyPlayed.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-echo-primary" />
                <h2 className="text-lg font-semibold text-echo-text">Recently Played</h2>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {feed.recentlyPlayed.slice(0, 4).map((track) => {
                  const id = track.id || track._id
                  return (
                    <TrackCard
                      key={`recent-${id}`}
                      track={track}
                      isSelected={(currentTrack?.id || currentTrack?._id) === id}
                      isPlaying={isPlaying}
                      inLibrary={libraryIdSet.has(id) || Boolean(track.inLibrary)}
                      onPlay={(item) => handlePlay(item, feed.recentlyPlayed)}
                      onAddToQueue={handleAddToQueue}
                      onPlayNext={handlePlayNext}
                      onAddToLibrary={handleAddToLibrary}
                      onRemoveFromLibrary={handleRemoveFromLibrary}
                      onEdit={setSongToEdit}
                      onAddToPlaylist={setTrackForPlaylist}
                      onDelete={handleDelete}
                    />
                  )
                })}
              </div>
            </div>
          )}

          {feed.trending.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Flame className="h-4 w-4 text-echo-highlight" />
                  <h2 className="text-lg font-semibold text-echo-text">Trending on Echo</h2>
                </div>
                <Link
                  to={ROUTES.BROWSE}
                  className="inline-flex items-center gap-1 text-xs font-medium text-echo-secondary hover:underline"
                >
                  Browse Songs <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {feed.trending.slice(0, 4).map((track) => {
                  const id = track.id || track._id
                  return (
                    <TrackCard
                      key={`trend-${id}`}
                      track={track}
                      isSelected={(currentTrack?.id || currentTrack?._id) === id}
                      isPlaying={isPlaying}
                      inLibrary={libraryIdSet.has(id) || Boolean(track.inLibrary)}
                      onPlay={(item) => handlePlay(item, feed.trending)}
                      onAddToQueue={handleAddToQueue}
                      onPlayNext={handlePlayNext}
                      onAddToLibrary={handleAddToLibrary}
                      onRemoveFromLibrary={handleRemoveFromLibrary}
                      onEdit={setSongToEdit}
                      onAddToPlaylist={setTrackForPlaylist}
                      onDelete={handleDelete}
                    />
                  )
                })}
              </div>
            </div>
          )}

          {feed.newUploads.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Upload className="h-4 w-4 text-echo-secondary" />
                  <h2 className="text-lg font-semibold text-echo-text">New Community Uploads</h2>
                </div>
                <Link
                  to={ROUTES.BROWSE}
                  className="inline-flex items-center gap-1 text-xs font-medium text-echo-secondary hover:underline"
                >
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {feed.newUploads.slice(0, 4).map((track) => {
                  const id = track.id || track._id
                  return (
                    <TrackCard
                      key={`new-${id}`}
                      track={track}
                      isSelected={(currentTrack?.id || currentTrack?._id) === id}
                      isPlaying={isPlaying}
                      inLibrary={libraryIdSet.has(id) || Boolean(track.inLibrary)}
                      onPlay={(item) => handlePlay(item, feed.newUploads)}
                      onAddToQueue={handleAddToQueue}
                      onPlayNext={handlePlayNext}
                      onAddToLibrary={handleAddToLibrary}
                      onRemoveFromLibrary={handleRemoveFromLibrary}
                      onEdit={setSongToEdit}
                      onAddToPlaylist={setTrackForPlaylist}
                      onDelete={handleDelete}
                    />
                  )
                })}
              </div>
            </div>
          )}

          {feed.earlyContributors.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-echo-primary" />
                <h2 className="text-lg font-semibold text-echo-text">Early Contributors</h2>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {feed.earlyContributors.slice(0, 6).map((person) => {
                  const primaryBadge = person.badges?.[0]
                  const songsCount = person.approvedUploads ?? person.songsUploaded ?? 0
                  return (
                    <Link
                      key={`contrib-${person.userId}`}
                      to={`${ROUTES.UPLOADERS}/${person.userId}`}
                      className="block"
                    >
                      <Card
                        variant="glass"
                        className="flex items-center gap-3 p-3.5 transition-colors hover:border-echo-text/20"
                      >
                        <Avatar name={person.name} src={person.avatar} size="md" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-echo-text">
                            {person.name}
                          </p>
                          <p className="truncate text-xs text-echo-muted">
                            {songsCount} {songsCount === 1 ? 'song' : 'songs'} uploaded
                            {primaryBadge ? ` · ${primaryBadge.icon} ${primaryBadge.label}` : ''}
                          </p>
                        </div>
                      </Card>
                    </Link>
                  )
                })}
              </div>
            </div>
          )}

          {feed.recommended.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-echo-secondary" />
                  <h2 className="text-lg font-semibold text-echo-text">Recommended Songs</h2>
                </div>
                <Link
                  to={ROUTES.BROWSE}
                  className="inline-flex items-center gap-1 text-xs font-medium text-echo-secondary hover:underline"
                >
                  Browse Songs <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="flex items-stretch gap-3 overflow-x-auto pb-2 snap-x sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-3">
                {feed.recommended.slice(0, 6).map((track) => {
                  const id = track.id || track._id
                  return (
                    <div
                      key={`rec-${id}`}
                      className="w-[82vw] max-w-[300px] shrink-0 snap-start sm:h-full sm:w-auto sm:max-w-none"
                    >
                      <TrackCard
                        track={track}
                        isSelected={(currentTrack?.id || currentTrack?._id) === id}
                        isPlaying={isPlaying}
                        inLibrary={libraryIdSet.has(id) || Boolean(track.inLibrary)}
                        onPlay={(item) => handlePlay(item, feed.recommended)}
                        onAddToQueue={handleAddToQueue}
                        onPlayNext={handlePlayNext}
                        onAddToLibrary={handleAddToLibrary}
                        onRemoveFromLibrary={handleRemoveFromLibrary}
                        onEdit={setSongToEdit}
                        onAddToPlaylist={setTrackForPlaylist}
                        onDelete={handleDelete}
                      />
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </>
      )}

      <EditSongModal
        song={songToEdit}
        isOpen={Boolean(songToEdit)}
        onClose={() => setSongToEdit(null)}
        onSuccess={() => loadHome()}
      />

      <AddToPlaylistModal
        track={trackForPlaylist}
        isOpen={Boolean(trackForPlaylist)}
        onClose={() => setTrackForPlaylist(null)}
      />
    </section>
  )
}
