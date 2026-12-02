import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ListMusic, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CreatePlaylistModal } from '../components/playlist/CreatePlaylistModal'
import { EditSongModal } from '../components/song/EditSongModal'
import { TrackCard } from '../components/song/TrackCard'
import {
  Button,
  Card,
  ErrorMessage,
  Loader,
  Modal,
  Tabs,
} from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useToast } from '../hooks/useToast'
import { useFavoriteStore } from '../store/favoriteStore.js'
import { normalizePlayerTrack, usePlayerStore } from '../store/playerStore.js'
import { usePlaylistStore } from '../store/playlistStore.js'
import { useSongStore } from '../store/songStore.js'
import { useYoutubeStore } from '../store/youtubeStore.js'
import { formatDuration } from '../utils/format'

const ADD_TABS = [
  { label: 'Uploaded Songs', value: 'audio' },
  { label: 'YouTube Tracks', value: 'youtube' },
]

export function PlaylistDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()

  const currentPlaylist = usePlaylistStore((state) => state.currentPlaylist)
  const isLoading = usePlaylistStore((state) => state.isLoading)
  const error = usePlaylistStore((state) => state.error)
  const fetchPlaylist = usePlaylistStore((state) => state.fetchPlaylist)
  const deletePlaylist = usePlaylistStore((state) => state.deletePlaylist)
  const addSong = usePlaylistStore((state) => state.addSong)
  const removeSong = usePlaylistStore((state) => state.removeSong)
  const addYoutubeTrack = usePlaylistStore((state) => state.addYoutubeTrack)
  const removeYoutubeTrack = usePlaylistStore((state) => state.removeYoutubeTrack)

  const allSongs = useSongStore((state) => state.songs)
  const fetchSongs = useSongStore((state) => state.fetchSongs)
  const allYoutubeTracks = useYoutubeStore((state) => state.tracks)
  const fetchYoutubeTracks = useYoutubeStore((state) => state.fetchTracks)
  const fetchFavorites = useFavoriteStore((state) => state.fetchFavorites)
  const hasLoadedFavorites = useFavoriteStore((state) => state.hasLoaded)

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const playTrack = usePlayerStore((state) => state.play)
  const togglePlay = usePlayerStore((state) => state.togglePlay)
  const addToQueue = usePlayerStore((state) => state.addToQueue)
  const playNext = usePlayerStore((state) => state.playNext)

  const [isAddSongOpen, setIsAddSongOpen] = useState(false)
  const [addTab, setAddTab] = useState('audio')
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const [songToEdit, setSongToEdit] = useState(null)
  const [busyTrackId, setBusyTrackId] = useState(null)

  useEffect(() => {
    if (id) fetchPlaylist(id).catch(() => {})
    fetchSongs({ limit: 100 }).catch(() => {})
    fetchYoutubeTracks().catch(() => {})
    if (!hasLoadedFavorites) fetchFavorites().catch(() => {})
  }, [id, fetchPlaylist, fetchSongs, fetchYoutubeTracks, fetchFavorites, hasLoadedFavorites])

  const playlistItems = useMemo(() => {
    const audioItems = (currentPlaylist?.songs || [])
      .filter((song) => song && typeof song === 'object')
      .map((song) => normalizePlayerTrack({ ...song, type: 'audio' }))
    const youtubeItems = (currentPlaylist?.youtubeTracks || [])
      .filter((track) => track && typeof track === 'object')
      .map((track) => normalizePlayerTrack({ ...track, type: 'youtube' }))
    return [...audioItems, ...youtubeItems]
  }, [currentPlaylist])

  const availableSongsToAdd = useMemo(() => {
    const existingIds = new Set(
      playlistItems.filter((item) => item.type === 'audio').map((s) => s._id),
    )
    return allSongs.filter((song) => !existingIds.has(song._id))
  }, [allSongs, playlistItems])

  const availableYoutubeToAdd = useMemo(() => {
    const existingIds = new Set(
      playlistItems.filter((item) => item.type === 'youtube').map((t) => t._id),
    )
    return allYoutubeTracks.filter((track) => !existingIds.has(track._id))
  }, [allYoutubeTracks, playlistItems])

  const handlePlayAll = () => {
    if (playlistItems.length === 0) return
    playTrack(playlistItems[0], playlistItems)
  }

  const handlePlayItem = (item) => {
    if (currentTrack?.id === item.id) {
      togglePlay()
      return
    }
    const idx = playlistItems.findIndex((entry) => entry.id === item.id)
    const upcoming = idx >= 0 ? playlistItems.slice(idx + 1) : playlistItems
    playTrack(item, upcoming)
  }

  const handleAddAudioSong = async (song) => {
    setBusyTrackId(song._id)
    try {
      await addSong(id, song._id)
      toast.success('Added to playlist', song.title)
    } catch {
      toast.error('Failed to add song', 'Please try again.')
    } finally {
      setBusyTrackId(null)
    }
  }

  const handleAddYoutube = async (track) => {
    setBusyTrackId(track._id)
    try {
      await addYoutubeTrack(id, track._id)
      toast.success('Added to playlist', track.title)
    } catch {
      toast.error('Failed to add YouTube track', 'Please try again.')
    } finally {
      setBusyTrackId(null)
    }
  }

  const handleRemoveItem = async (item) => {
    try {
      if (item.type === 'youtube') {
        await removeYoutubeTrack(id, item._id)
      } else {
        await removeSong(id, item._id)
      }
      toast.info('Removed from playlist', item.title)
    } catch {
      toast.error('Failed to remove track', 'Please try again.')
    }
  }

  const handleDeletePlaylist = async () => {
    try {
      await deletePlaylist(id)
      toast.success('Playlist deleted', currentPlaylist?.name || '')
      navigate(ROUTES.PLAYLISTS, { replace: true })
    } catch {
      toast.error('Delete failed', 'Unable to delete playlist.')
    }
  }

  if (isLoading && !currentPlaylist) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader size="lg" label="Loading playlist..." />
      </div>
    )
  }

  return (
    <section className="min-w-0 space-y-8">
      <div>
        <Link
          to={ROUTES.PLAYLISTS}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-echo-muted hover:text-echo-text"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Playlists
        </Link>
      </div>

      <ErrorMessage message={error} />

      {currentPlaylist && (
        <>
          <Card variant="glass" className="flex flex-col gap-6 sm:flex-row sm:items-end">
            <div className="h-36 w-36 shrink-0 overflow-hidden rounded-2xl border border-echo-border bg-gradient-to-br from-echo-primary/35 via-echo-surface to-echo-secondary/25 sm:h-44 sm:w-44">
              {currentPlaylist.coverImage ? (
                <img
                  src={currentPlaylist.coverImage}
                  alt={currentPlaylist.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-echo-muted">
                  <ListMusic className="h-14 w-14" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-3">
              <p className="text-xs font-medium uppercase tracking-widest text-echo-secondary">
                Playlist
              </p>
              <h1 className="truncate text-2xl font-bold text-echo-text sm:text-4xl">
                {currentPlaylist.name}
              </h1>
              {currentPlaylist.description && (
                <p className="max-w-2xl text-sm text-echo-muted">
                  {currentPlaylist.description}
                </p>
              )}
              <p className="text-xs text-echo-muted">
                {playlistItems.length} {playlistItems.length === 1 ? 'track' : 'tracks'}
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button
                  onClick={handlePlayAll}
                  disabled={playlistItems.length === 0}
                  leftIcon={<Play className="h-4 w-4 ml-0.5" />}
                >
                  Play all
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setIsAddSongOpen(true)}
                  leftIcon={<Plus className="h-4 w-4" />}
                >
                  Add tracks
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setIsEditOpen(true)}
                  leftIcon={<Pencil className="h-4 w-4" />}
                >
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setIsDeleteOpen(true)}
                  leftIcon={<Trash2 className="h-4 w-4 text-echo-highlight" />}
                >
                  Delete
                </Button>
              </div>
            </div>
          </Card>

          {playlistItems.length === 0 ? (
            <Card variant="glass" className="flex flex-col items-center justify-center py-14 text-center">
              <p className="text-base font-semibold text-echo-text">This playlist has no tracks</p>
              <p className="mt-1 text-sm text-echo-muted">
                Add uploaded audio or YouTube tracks to start listening.
              </p>
              <Button
                className="mt-4"
                variant="secondary"
                onClick={() => setIsAddSongOpen(true)}
                leftIcon={<Plus className="h-4 w-4" />}
              >
                Add tracks
              </Button>
            </Card>
          ) : (
            <div className="space-y-2.5">
              {playlistItems.map((item) => (
                <TrackCard
                  key={item.id}
                  track={item}
                  viewMode="list"
                  isSelected={(currentTrack?.id || currentTrack?._id) === item.id}
                  isPlaying={isPlaying}
                  onPlay={handlePlayItem}
                  onAddToQueue={(entry) => {
                    addToQueue(entry)
                    toast.info('Added to queue', entry.title)
                  }}
                  onPlayNext={(entry) => {
                    playNext(entry)
                    toast.info('Playing next', entry.title)
                  }}
                  onEdit={setSongToEdit}
                  onRemoveFromPlaylist={handleRemoveItem}
                />
              ))}
            </div>
          )}

          <Modal
            isOpen={isAddSongOpen}
            onClose={() => setIsAddSongOpen(false)}
            title="Add tracks to playlist"
            description="Choose uploaded songs or saved YouTube tracks."
            size="lg"
          >
            <div className="space-y-4">
              <Tabs items={ADD_TABS} activeValue={addTab} onChange={setAddTab} />

              {addTab === 'audio' ? (
                availableSongsToAdd.length === 0 ? (
                  <p className="py-6 text-center text-sm text-echo-muted">
                    No remaining uploaded songs available to add.
                  </p>
                ) : (
                  <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {availableSongsToAdd.map((song) => (
                      <li
                        key={song._id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-echo-border bg-echo-surface/70 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-echo-text">{song.title}</p>
                          <p className="truncate text-xs text-echo-muted">
                            {song.artist || 'Unknown Artist'} · {formatDuration(song.duration)}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          isLoading={busyTrackId === song._id}
                          onClick={() => handleAddAudioSong(song)}
                          leftIcon={<Plus className="h-3.5 w-3.5" />}
                        >
                          Add
                        </Button>
                      </li>
                    ))}
                  </ul>
                )
              ) : availableYoutubeToAdd.length === 0 ? (
                <p className="py-6 text-center text-sm text-echo-muted">
                  No remaining saved YouTube tracks available to add.
                </p>
              ) : (
                <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {availableYoutubeToAdd.map((track) => (
                    <li
                      key={track._id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-echo-border bg-echo-surface/70 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-echo-text">{track.title}</p>
                        <p className="truncate text-xs text-echo-muted">
                          {track.artist || track.channel || 'YouTube'}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        isLoading={busyTrackId === track._id}
                        onClick={() => handleAddYoutube(track)}
                        leftIcon={<Plus className="h-3.5 w-3.5" />}
                      >
                        Add
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Modal>

          <CreatePlaylistModal
            isOpen={isEditOpen}
            onClose={() => setIsEditOpen(false)}
            playlist={currentPlaylist}
          />

          <EditSongModal
            song={songToEdit}
            isOpen={Boolean(songToEdit)}
            onClose={() => setSongToEdit(null)}
          />

          <Modal
            isOpen={isDeleteOpen}
            onClose={() => setIsDeleteOpen(false)}
            title="Delete playlist?"
            description="Your uploaded songs and YouTube links remain in your library."
            footer={
              <>
                <Button variant="ghost" onClick={() => setIsDeleteOpen(false)}>
                  Cancel
                </Button>
                <Button variant="highlight" onClick={handleDeletePlaylist}>
                  Delete playlist
                </Button>
              </>
            }
          >
            <p className="text-sm text-echo-text">
              Delete <span className="font-semibold">{currentPlaylist.name}</span>?
            </p>
          </Modal>
        </>
      )}
    </section>
  )
}
