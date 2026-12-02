import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Disc3, Upload } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AddToPlaylistModal } from '../components/playlist/AddToPlaylistModal'
import { EditSongModal } from '../components/song/EditSongModal'
import { TrackCard } from '../components/song/TrackCard'
import { Button, Card, PageHeader, Skeleton } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { useFavoriteStore } from '../store/favoriteStore.js'
import { useLibraryStore } from '../store/libraryStore.js'
import { usePlayerStore } from '../store/playerStore.js'
import { useSongStore } from '../store/songStore.js'
import { useYoutubeStore } from '../store/youtubeStore.js'

export function Home() {
  const { user } = useAuth()
  const tracks = useLibraryStore((state) => state.tracks)
  const isLoading = useLibraryStore((state) => state.isLoading)
  const fetchLibrary = useLibraryStore((state) => state.fetchLibrary)
  const removeLibraryTrack = useLibraryStore((state) => state.removeTrack)

  const deleteSong = useSongStore((state) => state.deleteSong)
  const deleteYoutubeTrack = useYoutubeStore((state) => state.deleteTrack)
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
  const [songToEdit, setSongToEdit] = useState(null)
  const [trackForPlaylist, setTrackForPlaylist] = useState(null)

  useEffect(() => {
    fetchLibrary().catch(() => {})
    if (!hasLoadedFavorites) fetchFavorites().catch(() => {})
  }, [fetchLibrary, fetchFavorites, hasLoadedFavorites])

  const recentlyAdded = useMemo(() => tracks.slice(0, 6), [tracks])
  const continueListening = useMemo(() => {
    const played = tracks.filter((track) => track.playCount > 0)
    return (played.length > 0 ? played : tracks).slice(0, 4)
  }, [tracks])
  const quickLibrary = useMemo(() => tracks.slice(0, 5), [tracks])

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

  const handleDelete = async (track) => {
    const id = track.id || track._id
    try {
      if (track.type === 'youtube') {
        await deleteYoutubeTrack(id)
      } else {
        await deleteSong(id)
      }
      removeLibraryTrack(id)
      removeFromQueue(id)
      if ((currentTrack?.id || currentTrack?._id) === id) {
        resetPlayer()
      }
      toast.success('Track deleted', `${track.title} removed.`)
    } catch {
      toast.error('Delete failed', 'Could not delete track.')
    }
  }

  return (
    <section className="min-w-0 space-y-10">
      <PageHeader
        title={`Welcome back, ${user?.name || 'Listener'}`}
        description="Your personal audio space — local uploads and YouTube music unified."
        actions={
          <Link to={ROUTES.UPLOAD}>
            <Button leftIcon={<Upload className="h-4 w-4" />}>Upload music</Button>
          </Link>
        }
      />

      {isLoading && tracks.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full hidden sm:block" />
          <Skeleton className="h-48 w-full hidden lg:block" />
        </div>
      ) : tracks.length === 0 ? (
        <Card variant="glass" className="flex flex-col items-center justify-center py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-echo-primary/15 text-echo-primary">
            <Disc3 className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-echo-text">No tracks in your library yet</h2>
          <p className="mt-1 max-w-sm text-sm text-echo-muted">
            Upload audio files or save YouTube links to populate Continue Listening, Recently Added, and Quick Library.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <Link to={ROUTES.UPLOAD}>
              <Button leftIcon={<Upload className="h-4 w-4" />}>Upload audio</Button>
            </Link>
            <Link to={ROUTES.YOUTUBE}>
              <Button variant="secondary">Add YouTube link</Button>
            </Link>
          </div>
        </Card>
      ) : (
        <>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-echo-text">Continue Listening</h2>
              <Link
                to={ROUTES.LIBRARY}
                className="inline-flex items-center gap-1 text-xs font-medium text-echo-secondary hover:underline"
              >
                Open library <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {continueListening.map((track) => {
                const id = track.id || track._id
                return (
                  <TrackCard
                    key={`${track.type}-${id}`}
                    track={track}
                    isSelected={(currentTrack?.id || currentTrack?._id) === id}
                    isPlaying={isPlaying}
                    onPlay={(item) => handlePlay(item, continueListening)}
                    onAddToQueue={handleAddToQueue}
                    onPlayNext={handlePlayNext}
                    onEdit={setSongToEdit}
                    onAddToPlaylist={setTrackForPlaylist}
                    onDelete={handleDelete}
                  />
                )
              })}
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-echo-text">Recently Added</h2>
            <div className="flex items-stretch gap-3 overflow-x-auto pb-2 snap-x sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-3">
              {recentlyAdded.map((track) => {
                const id = track.id || track._id
                return (
                  <div
                    key={`${track.type}-${id}`}
                    className="w-[82vw] max-w-[300px] shrink-0 snap-start sm:h-full sm:w-auto sm:max-w-none"
                  >
                    <TrackCard
                      track={track}
                      isSelected={(currentTrack?.id || currentTrack?._id) === id}
                      isPlaying={isPlaying}
                      onPlay={(item) => handlePlay(item, recentlyAdded)}
                      onAddToQueue={handleAddToQueue}
                      onPlayNext={handlePlayNext}
                      onEdit={setSongToEdit}
                      onAddToPlaylist={setTrackForPlaylist}
                      onDelete={handleDelete}
                    />
                  </div>
                )
              })}
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-echo-text">Quick Library</h2>
              <Link
                to={ROUTES.LIBRARY}
                className="inline-flex items-center gap-1 text-xs font-medium text-echo-secondary hover:underline"
              >
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="space-y-2.5">
              {quickLibrary.map((track) => {
                const id = track.id || track._id
                return (
                  <TrackCard
                    key={`${track.type}-${id}`}
                    track={track}
                    viewMode="list"
                    isSelected={(currentTrack?.id || currentTrack?._id) === id}
                    isPlaying={isPlaying}
                    onPlay={(item) => handlePlay(item, quickLibrary)}
                    onAddToQueue={handleAddToQueue}
                    onPlayNext={handlePlayNext}
                    onEdit={setSongToEdit}
                    onAddToPlaylist={setTrackForPlaylist}
                    onDelete={handleDelete}
                  />
                )
              })}
            </div>
          </div>
        </>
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
