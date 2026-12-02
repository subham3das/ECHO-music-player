import { useEffect, useState } from 'react'
import { Plus, Video } from 'lucide-react'
import { TrackCard } from '../components/song/TrackCard'
import { AddYoutubeModal } from '../components/youtube/AddYoutubeModal'
import {
  Button,
  Card,
  ErrorMessage,
  Modal,
  PageHeader,
  Skeleton,
} from '../components/ui'
import { useToast } from '../hooks/useToast'
import { enqueueTrackWithFeedback } from '../utils/queueFeedback'
import { useLibraryStore } from '../store/libraryStore.js'
import { usePlayerStore } from '../store/playerStore.js'
import { useYoutubeStore } from '../store/youtubeStore.js'
import { consumeShareIntent, subscribeShareIntents } from '../utils/shareIntent.js'

function toPlayerYoutubeTrack(track) {
  const artwork = track.coverImage || track.thumbnail || ''
  return {
    ...track,
    id: track._id || track.id,
    type: 'youtube',
    sourceType: 'external',
    platform: track.platform || 'youtube',
    artist: track.artist || track.channel || 'Unknown Artist',
    thumbnail: artwork,
    coverImage: artwork,
  }
}

export function YouTube() {
  const tracks = useYoutubeStore((state) => state.tracks)
  const isLoading = useYoutubeStore((state) => state.isLoading)
  const error = useYoutubeStore((state) => state.error)
  const fetchTracks = useYoutubeStore((state) => state.fetchTracks)
  const deleteTrack = useYoutubeStore((state) => state.deleteTrack)
  const setCurrentYoutubeTrack = useYoutubeStore((state) => state.setCurrentYoutubeTrack)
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
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [sharedYoutubeUrl, setSharedYoutubeUrl] = useState('')
  const [trackToDelete, setTrackToDelete] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    fetchTracks().catch(() => {})
  }, [fetchTracks])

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

  const normalizedTracks = tracks.map(toPlayerYoutubeTrack)

  const handlePlay = (track) => {
    setCurrentYoutubeTrack(track)
    const id = track.id || track._id
    if ((currentTrack?.id || currentTrack?._id) === id) {
      togglePlay()
      return
    }
    const idx = normalizedTracks.findIndex((item) => item.id === id)
    const upcoming = idx >= 0 ? normalizedTracks.slice(idx + 1) : normalizedTracks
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
    } catch {
      toast.error('Delete failed', 'Unable to remove YouTube track.')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <section className="min-w-0 space-y-6">
      <PageHeader
        title="Community Links"
        description={`${tracks.length} shared external ${tracks.length === 1 ? 'link' : 'links'} — plays inside the app using the YouTube player. Background playback is not supported.`}
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setIsAddOpen(true)}>
            Add External URL
          </Button>
        }
      />

      <ErrorMessage message={error} />

      {isLoading && tracks.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-60 w-full" />
          <Skeleton className="h-60 w-full" />
          <Skeleton className="h-60 w-full hidden lg:block" />
        </div>
      ) : tracks.length === 0 ? (
        <Card variant="glass" className="flex flex-col items-center justify-center py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-echo-highlight/15 text-echo-highlight">
            <Video className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-echo-text">No Community Links yet</h2>
          <p className="mt-1 max-w-sm text-sm text-echo-muted">
            Paste a YouTube song or playlist link to share external music for foreground in-app playback — never mixed with Echo Library audio.
          </p>
          <Button
            className="mt-5"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setIsAddOpen(true)}
          >
            Add External URL
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {normalizedTracks.map((track) => (
            <TrackCard
              key={track.id}
              track={track}
              isSelected={(currentTrack?.id || currentTrack?._id) === track.id}
              isPlaying={isPlaying}
              onPlay={handlePlay}
              onAddToQueue={handleAddToQueue}
              onPlayNext={handlePlayNext}
              onDelete={setTrackToDelete}
            />
          ))}
        </div>
      )}

      <AddYoutubeModal
        isOpen={isAddOpen}
        initialUrl={sharedYoutubeUrl}
        onClose={() => {
          setIsAddOpen(false)
          setSharedYoutubeUrl('')
        }}
      />

      <Modal
        isOpen={Boolean(trackToDelete)}
        onClose={() => !isDeleting && setTrackToDelete(null)}
        title="Delete YouTube track?"
        description="This removes the saved link from your Echo YouTube library."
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
