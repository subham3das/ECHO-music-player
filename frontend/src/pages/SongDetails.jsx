import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ListMusic,
  Music2,
  Pause,
  Pencil,
  Play,
  Trash2,
  Users,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { FavoriteButton } from '../components/common/FavoriteButton'
import { LibraryButton } from '../components/common/LibraryButton'
import { AddToPlaylistModal } from '../components/playlist/AddToPlaylistModal'
import { EditSongModal } from '../components/song/EditSongModal'
import { Button, Card, ErrorMessage, Loader, Modal } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import * as songService from '../services/songService.js'
import { useLibraryStore } from '../store/libraryStore.js'
import { usePlayerStore } from '../store/playerStore.js'
import { useSongStore } from '../store/songStore.js'
import { resolveArtworkUrl } from '../utils/artwork.js'
import { formatDuration } from '../utils/format'

export function SongDetails() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const toast = useToast()

  const removeFromLibrary = useLibraryStore((state) => state.removeFromLibrary)
  const deleteSong = useSongStore((state) => state.deleteSong)

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const playTrack = usePlayerStore((state) => state.play)
  const togglePlay = usePlayerStore((state) => state.togglePlay)
  const removeFromQueue = usePlayerStore((state) => state.removeFromQueue)
  const resetPlayer = usePlayerStore((state) => state.resetPlayer)

  const [song, setSong] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [isPlaylistOpen, setIsPlaylistOpen] = useState(false)
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    if (!id) return undefined
    let active = true
    songService
      .getSong(id)
      .then((data) => {
        if (active) {
          setSong(data)
          setError(null)
        }
      })
      .catch((err) => {
        if (active) {
          setError(err?.response?.data?.message || err?.message || 'Unable to load song details.')
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [id])

  if (isLoading && !song) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader size="lg" label="Loading song details..." />
      </div>
    )
  }

  const songId = song?.id || song?._id
  const isSelected = Boolean(songId && (currentTrack?.id || currentTrack?._id) === songId)
  const isYoutube = song?.sourceType === 'youtube' || Boolean(song?.youtubeId)
  const uploaderId = !isYoutube
    ? song?.uploadedBy?._id || song?.uploadedBy?.id || song?.uploadedBy
    : ''
  const ownerId = isYoutube
    ? song?.sharedBy?._id || song?.sharedBy?.id || song?.uploadedBy?._id || song?.uploadedBy
    : uploaderId
  const isOwner = Boolean(user?.id && ownerId && String(ownerId) === String(user.id))
  const uploaderBadges = !isYoutube && Array.isArray(song?.uploadedBy?.badges) ? song.uploadedBy.badges : []
  const artwork = resolveArtworkUrl(song)

  const handlePlay = () => {
    if (!song) return
    if (isSelected) {
      togglePlay()
      return
    }
    playTrack(song, [])
  }

  const handleDelete = async () => {
    if (!song) return
    setIsDeleting(true)
    try {
      await deleteSong(songId)
      await removeFromLibrary(songId).catch(() => {})
      removeFromQueue(songId)
      if (isSelected) resetPlayer()
      toast.success('Song deleted', `${song.title} was permanently removed.`)
      navigate(ROUTES.LIBRARY, { replace: true })
    } catch {
      toast.error('Delete failed', 'Unable to delete this song.')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <section className="mx-auto max-w-3xl min-w-0 space-y-6">
      <div>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-echo-muted hover:text-echo-text"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
      </div>

      <ErrorMessage message={error} />

      {song && (
        <Card variant="glass" className="space-y-6 p-6">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
            <div className="h-44 w-44 shrink-0 overflow-hidden rounded-2xl border border-echo-border bg-gradient-to-br from-echo-primary/25 via-echo-surface to-echo-secondary/20">
              {artwork ? (
                <img src={artwork} alt={song.title} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-echo-muted">
                  <Music2 className="h-14 w-14" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <span className="inline-block rounded-full bg-echo-primary/15 px-2.5 py-0.5 text-[11px] font-medium text-echo-primary">
                {isYoutube ? '▶ YouTube' : '🎵 Echo Library'}
              </span>
              <h1 className="text-2xl font-bold tracking-tight text-echo-text sm:text-3xl">
                {song.title}
              </h1>
              <p className="text-sm text-echo-muted">
                Artist:{' '}
                <span className="font-semibold text-echo-text">
                  {song.artist || 'Unknown Artist'}
                </span>
              </p>
              {song.album && song.album !== 'Unknown Album' && (
                <p className="text-sm text-echo-muted">
                  Album: <span className="text-echo-text">{song.album}</span>
                </p>
              )}
              {isYoutube && (
                <p className="text-xs text-echo-highlight">
                  This song is from YouTube and requires the YouTube player. Background playback is not supported.
                </p>
              )}
              {song.duration > 0 && (
                <p className="text-xs tabular-nums text-echo-muted">
                  Duration: {formatDuration(song.duration)}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 border-y border-echo-border py-4 sm:grid-cols-3">
            <div className="rounded-xl bg-echo-surface/70 p-3.5">
              <p className="text-[11px] uppercase tracking-wider text-echo-muted">
                {isYoutube ? 'Shared by' : 'Uploaded to Echo by'}
              </p>
              {isYoutube ? (
                <p className="mt-1 truncate text-sm font-semibold text-echo-text">
                  {song.sharedBy?.name || 'Echo Member'}
                </p>
              ) : uploaderId ? (
                <Link
                  to={`${ROUTES.UPLOADERS}/${uploaderId}`}
                  className="mt-1 block truncate text-sm font-semibold text-echo-text hover:underline"
                >
                  {song.uploadedBy?.name || 'Echo Community'}
                </Link>
              ) : (
                <p className="mt-1 truncate text-sm font-semibold text-echo-text">
                  {song.uploadedBy?.name || 'Echo Community'}
                </p>
              )}
              {uploaderBadges.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {uploaderBadges.slice(0, 2).map((badge) => (
                    <span
                      key={badge.id}
                      className="inline-flex items-center gap-1 rounded-full bg-echo-primary/15 px-2 py-0.5 text-[10px] font-medium text-echo-primary"
                    >
                      <span>{badge.icon}</span>
                      <span>{badge.label}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {!isYoutube && (
              <div className="rounded-xl bg-echo-surface/70 p-3.5">
                <p className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-echo-muted">
                  <Users className="h-3.5 w-3.5 text-echo-secondary" />
                  Added by
                </p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-echo-text">
                  {song.addedByCount ?? 1} {(song.addedByCount ?? 1) === 1 ? 'user' : 'users'}
                </p>
              </div>
            )}

            <div className="rounded-xl bg-echo-surface/70 p-3.5">
              <p className="text-[11px] uppercase tracking-wider text-echo-muted">Plays</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-echo-text">
                {song.playCount || 0}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-echo-border/70 bg-echo-surface/50 p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-echo-muted">
              Credits
            </h2>
            <dl className="mt-2.5 grid grid-cols-1 gap-2.5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-echo-muted">Original artist</dt>
                <dd className="font-semibold text-echo-text">
                  {song.artist || 'Unknown Artist'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-echo-muted">
                  {isYoutube ? 'Shared on Echo by' : 'Echo contributor'}
                </dt>
                <dd className="font-semibold text-echo-text">
                  {isYoutube
                    ? song.sharedBy?.name || 'Echo Member'
                    : uploaderId
                      ? (
                        <Link to={`${ROUTES.UPLOADERS}/${uploaderId}`} className="hover:underline">
                          {song.uploadedBy?.name || 'Echo Community'}
                        </Link>
                      )
                      : song.uploadedBy?.name || 'Echo Community'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              onClick={handlePlay}
              leftIcon={
                isSelected && isPlaying ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="ml-0.5 h-4 w-4" />
                )
              }
            >
              {isSelected && isPlaying ? 'Pause' : 'Play'}
            </Button>

            <FavoriteButton
              track={song}
              size="lg"
              className="border border-echo-border bg-echo-surface/70"
            />

            {!isYoutube && (
              <LibraryButton
                track={song}
                size="lg"
                onAfterToggle={(nextAdded) => {
                  setSong((prev) =>
                    prev
                      ? {
                          ...prev,
                          inLibrary: nextAdded,
                          addedByCount: Math.max(
                            0,
                            (prev.addedByCount ?? (nextAdded ? 0 : 1)) + (nextAdded ? 1 : -1),
                          ),
                        }
                      : prev,
                  )
                }}
                className="border border-echo-border bg-echo-surface/70"
              />
            )}

            <Button
              variant="outline"
              onClick={() => setIsPlaylistOpen(true)}
              leftIcon={<ListMusic className="h-4 w-4" />}
            >
              Add to Playlist
            </Button>

            {isOwner && !isYoutube && (
              <Button
                variant="ghost"
                onClick={() => setIsEditOpen(true)}
                leftIcon={<Pencil className="h-4 w-4" />}
              >
                Edit Details
              </Button>
            )}

            {isOwner && (
              <Button
                variant="ghost"
                onClick={() => setIsDeleteOpen(true)}
                leftIcon={<Trash2 className="h-4 w-4 text-echo-highlight" />}
                className="text-echo-highlight"
              >
                Delete
              </Button>
            )}
          </div>
        </Card>
      )}

      <EditSongModal
        song={song}
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        onSuccess={(updated) => setSong((prev) => ({ ...prev, ...updated }))}
      />

      <AddToPlaylistModal
        track={song}
        isOpen={isPlaylistOpen}
        onClose={() => setIsPlaylistOpen(false)}
      />

      <Modal
        isOpen={isDeleteOpen}
        onClose={() => !isDeleting && setIsDeleteOpen(false)}
        title="Delete uploaded song?"
        description="This permanently removes the audio file for all Echo listeners."
        footer={
          <>
            <Button variant="ghost" onClick={() => setIsDeleteOpen(false)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button variant="highlight" isLoading={isDeleting} onClick={handleDelete}>
              Delete permanently
            </Button>
          </>
        }
      >
        <p className="text-sm text-echo-muted">
          Song: <span className="font-semibold text-echo-text">{song?.title}</span>
        </p>
      </Modal>
    </section>
  )
}
