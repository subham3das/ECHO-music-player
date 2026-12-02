import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Calendar, ListMusic, Plus, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { CreatePlaylistModal } from '../components/playlist/CreatePlaylistModal'
import {
  Button,
  Card,
  ErrorMessage,
  Modal,
  PageHeader,
  Skeleton,
} from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useToast } from '../hooks/useToast'
import { usePlaylistStore } from '../store/playlistStore.js'
import { resolveArtworkUrl } from '../utils/artwork.js'

export function Playlists() {
  const playlists = usePlaylistStore((state) => state.playlists)
  const isLoading = usePlaylistStore((state) => state.isLoading)
  const error = usePlaylistStore((state) => state.error)
  const fetchPlaylists = usePlaylistStore((state) => state.fetchPlaylists)
  const deletePlaylist = usePlaylistStore((state) => state.deletePlaylist)
  const toast = useToast()

  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [playlistToDelete, setPlaylistToDelete] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    fetchPlaylists().catch(() => {})
  }, [fetchPlaylists])

  const confirmDelete = async () => {
    if (!playlistToDelete) return
    setIsDeleting(true)
    try {
      await deletePlaylist(playlistToDelete._id)
      toast.success('Playlist deleted', playlistToDelete.name)
      setPlaylistToDelete(null)
    } catch {
      toast.error('Delete failed', 'Unable to delete playlist.')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <section className="min-w-0 space-y-6">
      <PageHeader
        title="Playlists"
        description="Organize your library into curated personal collections."
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setIsCreateOpen(true)}>
            Create playlist
          </Button>
        }
      />

      <ErrorMessage message={error} />

      {isLoading && playlists.length === 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full hidden sm:block" />
          <Skeleton className="h-64 w-full hidden lg:block" />
        </div>
      ) : playlists.length === 0 ? (
        <Card variant="glass" className="flex flex-col items-center justify-center py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-echo-secondary/15 text-echo-secondary">
            <ListMusic className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-echo-text">No playlists yet</h2>
          <p className="mt-1 max-w-sm text-sm text-echo-muted">
            Create your first playlist to group favorite songs by mood or session.
          </p>
          <Button
            className="mt-5"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setIsCreateOpen(true)}
          >
            Create your first playlist
          </Button>
        </Card>
      ) : (
        <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-3 xl:grid-cols-4">
          {playlists.map((playlist) => {
            const songCount =
              (playlist.songs?.length || 0) + (playlist.youtubeTracks?.length || 0)
            const createdLabel = playlist.createdAt
              ? new Date(playlist.createdAt).toLocaleDateString()
              : ''

            return (
              <motion.article
                key={playlist._id}
                layout
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.18 }}
                className="group w-[72vw] max-w-[260px] shrink-0 snap-start rounded-2xl echo-glass p-4 transition-colors hover:border-echo-text/20 sm:w-auto sm:max-w-none sm:min-w-0"
              >
                <Link to={`${ROUTES.PLAYLISTS}/${playlist._id}`} className="block">
                  <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-echo-border bg-gradient-to-br from-echo-primary/30 via-echo-surface to-echo-secondary/25">
                    {playlist.coverImage ? (
                      <img
                        src={resolveArtworkUrl(playlist.coverImage)}
                        alt={playlist.name}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-echo-muted transition-transform duration-300 group-hover:scale-105">
                        <ListMusic className="h-12 w-12" />
                      </div>
                    )}
                  </div>

                  <h2 className="mt-3.5 truncate text-base font-semibold text-echo-text">
                    {playlist.name}
                  </h2>
                </Link>

                <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-echo-muted">
                  <span>
                    {songCount} {songCount === 1 ? 'song' : 'songs'}
                  </span>
                  <div className="flex items-center gap-2">
                    {createdLabel && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {createdLabel}
                      </span>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setPlaylistToDelete(playlist)}
                      aria-label={`Delete ${playlist.name}`}
                      className="h-7 w-7 text-echo-muted hover:text-echo-highlight"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </motion.article>
            )
          })}
        </div>
      )}

      <CreatePlaylistModal isOpen={isCreateOpen} onClose={() => setIsCreateOpen(false)} />

      <Modal
        isOpen={Boolean(playlistToDelete)}
        onClose={() => !isDeleting && setPlaylistToDelete(null)}
        title="Delete playlist?"
        description="Songs inside the playlist remain safely in your library."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setPlaylistToDelete(null)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button variant="highlight" onClick={confirmDelete} isLoading={isDeleting}>
              Delete playlist
            </Button>
          </>
        }
      >
        <p className="text-sm text-echo-text">
          Delete <span className="font-semibold">{playlistToDelete?.name}</span>?
        </p>
      </Modal>
    </section>
  )
}
