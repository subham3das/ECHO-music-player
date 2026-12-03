import { useCallback, useEffect, useMemo, useState } from 'react'
import { Clock, Link2, TrendingUp, Video } from 'lucide-react'
import { AddToPlaylistModal } from '../components/playlist/AddToPlaylistModal'
import { EditSongModal } from '../components/song/EditSongModal'
import { TrackCard } from '../components/song/TrackCard'
import { AddYoutubeModal } from '../components/youtube/AddYoutubeModal'
import { YoutubeSearchPanel } from '../components/youtube/YoutubeSearchPanel'
import {
  Button,
  Card,
  ErrorMessage,
  Modal,
  PageHeader,
  Skeleton,
} from '../components/ui'
import { useToast } from '../hooks/useToast'
import * as youtubeService from '../services/youtubeService.js'
import { useLibraryStore } from '../store/libraryStore.js'
import { usePlayerStore } from '../store/playerStore.js'
import { useYoutubeStore } from '../store/youtubeStore.js'
import { enqueueTrackWithFeedback } from '../utils/queueFeedback'
import { consumeShareIntent, subscribeShareIntents } from '../utils/shareIntent.js'
import { toPlayerYoutubeTrack } from '../utils/trackSource.js'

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
  const [communityFeed, setCommunityFeed] = useState({ recentlyShared: [], trending: [] })
  const [feedError, setFeedError] = useState(null)
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [sharedYoutubeUrl, setSharedYoutubeUrl] = useState('')
  const [trackToDelete, setTrackToDelete] = useState(null)
  const [songToEdit, setSongToEdit] = useState(null)
  const [trackForPlaylist, setTrackForPlaylist] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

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

      <YoutubeSearchPanel
        onTrackAdded={loadCommunityLinks}
        onAddExistingToPlaylist={setTrackForPlaylist}
        onOpenUrlModal={(url) => {
          setSharedYoutubeUrl(url)
          setIsAddOpen(true)
        }}
      />

      <ErrorMessage message={error || feedError} />

      {isLoading && recentlySharedTracks.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-60 w-full" />
          <Skeleton className="h-60 w-full" />
          <Skeleton className="h-60 w-full hidden lg:block" />
        </div>
      ) : recentlySharedTracks.length === 0 ? (
        <Card variant="glass" className="flex flex-col items-center justify-center py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-echo-highlight/15 text-echo-highlight">
            <Video className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-echo-text">No Community Links yet</h2>
          <p className="mt-1 max-w-sm text-sm text-echo-muted">
            Search any song above or paste a YouTube link to share music with the Echo community.
          </p>
        </Card>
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
