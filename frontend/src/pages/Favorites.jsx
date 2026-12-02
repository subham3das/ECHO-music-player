import { useEffect, useState } from 'react'
import { Heart, Play } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AddToPlaylistModal } from '../components/playlist/AddToPlaylistModal'
import { EditSongModal } from '../components/song/EditSongModal'
import { TrackCard } from '../components/song/TrackCard'
import { Button, Card, ErrorMessage, PageHeader, Skeleton } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useToast } from '../hooks/useToast'
import { useFavoriteStore } from '../store/favoriteStore.js'
import { usePlayerStore } from '../store/playerStore.js'

export function Favorites() {
  const favorites = useFavoriteStore((state) => state.favorites)
  const isLoading = useFavoriteStore((state) => state.isLoading)
  const error = useFavoriteStore((state) => state.error)
  const fetchFavorites = useFavoriteStore((state) => state.fetchFavorites)
  const removeFavorite = useFavoriteStore((state) => state.removeFavorite)

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const playTrack = usePlayerStore((state) => state.play)
  const togglePlay = usePlayerStore((state) => state.togglePlay)
  const addToQueue = usePlayerStore((state) => state.addToQueue)
  const playNext = usePlayerStore((state) => state.playNext)

  const toast = useToast()
  const [songToEdit, setSongToEdit] = useState(null)
  const [trackForPlaylist, setTrackForPlaylist] = useState(null)

  useEffect(() => {
    fetchFavorites().catch(() => {})
  }, [fetchFavorites])

  const handlePlayAll = () => {
    if (favorites.length === 0) return
    playTrack(favorites[0], favorites)
  }

  const handlePlaySong = (song) => {
    const songId = song.id || song._id
    if ((currentTrack?.id || currentTrack?._id) === songId) {
      togglePlay()
      return
    }
    const idx = favorites.findIndex((item) => (item.id || item._id) === songId)
    const upcoming = idx >= 0 ? favorites.slice(idx + 1) : favorites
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

  return (
    <section className="min-w-0 space-y-6">
      <PageHeader
        title="Favorites"
        description={`${favorites.length} ${favorites.length === 1 ? 'liked song' : 'liked songs'}`}
        actions={
          favorites.length > 0 && (
            <Button onClick={handlePlayAll} leftIcon={<Play className="h-4 w-4 ml-0.5" />}>
              Play all
            </Button>
          )
        }
      />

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
            Tap the heart on any song in your library to collect your top tracks here.
          </p>
          <Link to={ROUTES.LIBRARY} className="mt-5">
            <Button variant="secondary">Browse Library</Button>
          </Link>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {favorites.map((song) => {
            const songId = song.id || song._id
            return (
              <TrackCard
                key={songId}
                track={{ ...song, isFavorite: true }}
                viewMode="list"
                isSelected={(currentTrack?.id || currentTrack?._id) === songId}
                isPlaying={isPlaying}
                onPlay={handlePlaySong}
                onFavorite={handleRemoveFavorite}
              onAddToQueue={(item) => {
                addToQueue(item)
                toast.info('Added to queue', item.title)
              }}
              onPlayNext={(item) => {
                playNext(item)
                toast.info('Playing next', item.title)
              }}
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
