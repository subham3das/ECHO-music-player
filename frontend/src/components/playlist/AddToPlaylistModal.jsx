import { useEffect, useState } from 'react'
import { ListMusic, Loader2, Plus } from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { usePlaylistStore } from '../../store/playlistStore.js'
import { Button, Modal } from '../ui'

export function AddToPlaylistModal({ track, isOpen, onClose }) {
  const playlists = usePlaylistStore((state) => state.playlists)
  const isLoading = usePlaylistStore((state) => state.isLoading)
  const fetchPlaylists = usePlaylistStore((state) => state.fetchPlaylists)
  const addSong = usePlaylistStore((state) => state.addSong)
  const addYoutubeTrack = usePlaylistStore((state) => state.addYoutubeTrack)
  const toast = useToast()

  const [busyId, setBusyId] = useState(null)

  useEffect(() => {
    if (isOpen && playlists.length === 0) {
      fetchPlaylists().catch(() => {})
    }
  }, [isOpen, playlists.length, fetchPlaylists])

  const handleAdd = async (playlist) => {
    if (!track || busyId) return
    const trackId = track.id || track._id
    const isYoutube = track.type === 'youtube' || Boolean(track.youtubeId)
    setBusyId(playlist._id)
    try {
      if (isYoutube) {
        await addYoutubeTrack(playlist._id, trackId)
      } else {
        await addSong(playlist._id, trackId)
      }
      toast.success('Added to playlist', `${track.title} → ${playlist.name}`)
      onClose()
    } catch {
      toast.error('Failed to add', 'Could not add track to playlist.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Add to Playlist"
      description={track ? `Choose a playlist for "${track.title}"` : ''}
      footer={
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      }
    >
      {isLoading && playlists.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-echo-muted">
          <Loader2 className="h-4 w-4 animate-spin text-echo-primary" />
          <span>Loading playlists...</span>
        </div>
      ) : playlists.length === 0 ? (
        <div className="py-6 text-center text-sm text-echo-muted">
          No playlists yet. Create one in Playlists first.
        </div>
      ) : (
        <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
          {playlists.map((playlist) => (
            <li
              key={playlist._id}
              className="flex items-center justify-between gap-3 rounded-xl border border-echo-border bg-echo-bg/60 px-3.5 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-echo-primary/15 text-echo-primary">
                  <ListMusic className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-echo-text">{playlist.name}</p>
                  <p className="text-xs text-echo-muted">
                    {(playlist.songs?.length || 0) + (playlist.youtubeTracks?.length || 0)} tracks
                  </p>
                </div>
              </div>

              <Button
                size="sm"
                variant="secondary"
                isLoading={busyId === playlist._id}
                onClick={() => handleAdd(playlist)}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
              >
                Add
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
