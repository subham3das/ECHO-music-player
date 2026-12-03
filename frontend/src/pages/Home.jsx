import { useCallback, useEffect, useState } from 'react'
import {
  ArrowRight,
  Compass,
  Disc3,
  Heart,
  History,
  Link2,
  Pause,
  Play,
  Sparkles,
  TrendingUp,
  Trophy,
  Upload,
  Users,
  Video,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { FavoriteButton } from '../components/common/FavoriteButton'
import { LibraryButton } from '../components/common/LibraryButton'
import { TrackCover } from '../components/common/TrackCover'
import { AddToPlaylistModal } from '../components/playlist/AddToPlaylistModal'
import { EditSongModal } from '../components/song/EditSongModal'
import { TrackCard } from '../components/song/TrackCard'
import { AddYoutubeModal } from '../components/youtube/AddYoutubeModal'
import { YoutubeSearchPanel } from '../components/youtube/YoutubeSearchPanel'
import { Avatar, Button, Card, ErrorMessage, PageHeader, Skeleton } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import * as songService from '../services/songService.js'
import { useFavoriteStore } from '../store/favoriteStore.js'
import { useLibraryStore } from '../store/libraryStore.js'
import { usePlayerStore } from '../store/playerStore.js'
import { useSongStore } from '../store/songStore.js'
import { resolveArtworkUrl } from '../utils/artwork.js'
import { enqueueTrackWithFeedback } from '../utils/queueFeedback.js'
import { isExternalTrack } from '../utils/trackSource.js'

function MostPlayedSpotlightBanner({ track, isSelected, isPlaying, onPlay }) {
  if (!track) return null
  const id = track.id || track._id
  const artwork = resolveArtworkUrl(track)
  const isExternal = isExternalTrack(track)
  const contributor = isExternal
    ? track.sharedBy?.name || 'Echo Member'
    : track.uploadedBy?.name || 'Echo Contributor'
  const contributorId = !isExternal
    ? track.uploadedBy?._id || track.uploadedBy?.id || ''
    : ''
  const plays = track.playCount || 0

  return (
    <Card
      variant="glass"
      className="relative overflow-hidden border-echo-primary/30 p-5 sm:p-6"
    >
      {artwork && (
        <img
          src={artwork}
          alt=""
          aria-hidden="true"
          onError={(e) => {
            e.currentTarget.style.display = 'none'
          }}
          className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-20 blur-2xl"
        />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-echo-bg/85 via-echo-surface/65 to-echo-bg/80" />

      <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center">
        <Link
          to={`${ROUTES.SONG_DETAIL}/${id}`}
          className="h-28 w-28 shrink-0 overflow-hidden rounded-2xl border border-echo-border shadow-xl sm:h-36 sm:w-36"
        >
          <TrackCover track={track} loading="eager" iconClassName="h-10 w-10" />
        </Link>

        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-echo-primary/20 px-2.5 py-0.5 text-[11px] font-semibold text-echo-primary">
              <Trophy className="h-3 w-3" />
              #1 Most Played on Echo
            </span>
            <span
              className={
                isExternal
                  ? 'rounded-full bg-echo-highlight/15 px-2.5 py-0.5 text-[11px] font-medium text-echo-highlight'
                  : 'rounded-full bg-echo-secondary/15 px-2.5 py-0.5 text-[11px] font-medium text-echo-secondary'
              }
            >
              {isExternal ? '▶ YouTube' : '🎵 Echo Library'}
            </span>
            <span className="text-[11px] font-medium tabular-nums text-echo-muted">
              {plays} {plays === 1 ? 'play' : 'plays'}
            </span>
          </div>

          <div>
            <Link
              to={`${ROUTES.SONG_DETAIL}/${id}`}
              className="block truncate text-xl font-bold tracking-tight text-echo-text hover:underline sm:text-2xl"
            >
              {track.title}
            </Link>
            <p className="mt-0.5 truncate text-sm font-medium text-echo-muted">
              {track.artist || 'Unknown Artist'}
            </p>
          </div>

          <p className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-echo-border/80 bg-echo-surface/70 px-3 py-1.5 text-xs text-echo-text">
            <Heart className="h-3.5 w-3.5 shrink-0 fill-echo-highlight text-echo-highlight" />
            <span>
              {isExternal ? 'Shared by ' : 'Uploaded to Echo by '}
              {contributorId ? (
                <Link
                  to={`${ROUTES.UPLOADERS}/${contributorId}`}
                  className="font-semibold text-echo-primary hover:underline"
                >
                  {contributor}
                </Link>
              ) : (
                <strong className="font-semibold text-echo-primary">{contributor}</strong>
              )}
              {' — '}
              Thank you for helping Echo grow!
            </span>
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <Button
              size="sm"
              onClick={() => onPlay(track)}
              leftIcon={
                isSelected && isPlaying ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="ml-0.5 h-3.5 w-3.5" />
                )
              }
            >
              {isSelected && isPlaying ? 'Pause' : 'Play now'}
            </Button>
            <FavoriteButton
              track={track}
              size="sm"
              className="border border-echo-border bg-echo-surface/75"
            />
            {!isExternal && (
              <LibraryButton
                track={track}
                size="sm"
                className="border border-echo-border bg-echo-surface/75"
              />
            )}
            <Link to={`${ROUTES.SONG_DETAIL}/${id}`}>
              <Button size="sm" variant="outline">
                Details
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </Card>
  )
}

let homeFeedCache = { userId: null, data: null }

function mapHomeFeed(data) {
  return {
    mostPlayedSpotlight: data?.mostPlayedSpotlight || null,
    recentlyPlayed: data?.recentlyPlayed || [],
    mostPlayed: data?.mostPlayed || data?.popular || [],
    trending: data?.trending || data?.popular || [],
    communityLinks: data?.communityLinks || [],
    newUploads: data?.newUploads || [],
    earlyContributors: data?.earlyContributors || [],
    recommended: data?.recommended || [],
    library: data?.library || [],
    popular: data?.popular || [],
  }
}

export function Home() {
  const { user } = useAuth()
  const libraryTracks = useLibraryStore((state) => state.tracks)
  const hasLoadedLibrary = useLibraryStore((state) => state.hasLoaded)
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

  const userId = user?.id || null
  const cachedFeed =
    homeFeedCache.userId && homeFeedCache.userId === userId ? homeFeedCache.data : null

  const toast = useToast()
  const [feed, setFeed] = useState(
    () =>
      cachedFeed || {
        mostPlayedSpotlight: null,
        recentlyPlayed: [],
        mostPlayed: [],
        trending: [],
        communityLinks: [],
        newUploads: [],
        earlyContributors: [],
        recommended: [],
        library: [],
        popular: [],
      },
  )
  const [isLoading, setIsLoading] = useState(!cachedFeed)
  const [error, setError] = useState(null)
  const [songToEdit, setSongToEdit] = useState(null)
  const [trackForPlaylist, setTrackForPlaylist] = useState(null)
  const [isAddYoutubeOpen, setIsAddYoutubeOpen] = useState(false)
  const [sharedYoutubeUrl, setSharedYoutubeUrl] = useState('')

  const loadHome = useCallback(async () => {
    try {
      const data = await songService.getHomeFeed()
      const mapped = mapHomeFeed(data)
      homeFeedCache = { userId, data: mapped }
      setFeed(mapped)
      setError(null)
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Unable to load home feed.')
    } finally {
      setIsLoading(false)
    }
  }, [userId])

  useEffect(() => {
    let active = true
    songService
      .getHomeFeed()
      .then((data) => {
        if (!active) return
        const mapped = mapHomeFeed(data)
        homeFeedCache = { userId, data: mapped }
        setFeed(mapped)
        setError(null)
      })
      .catch((err) => {
        if (!active) return
        setError(err?.response?.data?.message || err?.message || 'Unable to load home feed.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    if (!hasLoadedLibrary) fetchLibrary().catch(() => {})
    if (!hasLoadedFavorites) fetchFavorites().catch(() => {})
    return () => {
      active = false
    }
  }, [userId, hasLoadedLibrary, fetchLibrary, fetchFavorites, hasLoadedFavorites])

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

  const handleAddToQueue = (track) => enqueueTrackWithFeedback(toast, addToQueue, track, 'queue')

  const handlePlayNext = (track) => enqueueTrackWithFeedback(toast, playNext, track, 'next')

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
    !feed.mostPlayedSpotlight &&
    feed.recentlyPlayed.length === 0 &&
    feed.mostPlayed.length === 0 &&
    feed.trending.length === 0 &&
    feed.communityLinks.length === 0 &&
    feed.newUploads.length === 0 &&
    feed.earlyContributors.length === 0 &&
    feed.recommended.length === 0 &&
    userLibrary.length === 0

  return (
    <section className="min-w-0 space-y-10">
      <PageHeader
        title={`Welcome back, ${user?.name || 'Listener'}`}
        description="Your Echo home — top community hits, trending audio, YouTube picks, and contributor highlights."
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

      <YoutubeSearchPanel
        title="Search & Add from YouTube"
        badge="New · 1-Tap"
        description="Search any song right here and add it to Echo Community Links in one tap — no copying YouTube URLs."
        onTrackAdded={() => loadHome()}
        onAddExistingToPlaylist={setTrackForPlaylist}
        onOpenUrlModal={(url) => {
          setSharedYoutubeUrl(url)
          setIsAddYoutubeOpen(true)
        }}
      />

      {feed.mostPlayedSpotlight && (
        <MostPlayedSpotlightBanner
          track={feed.mostPlayedSpotlight}
          isSelected={
            (currentTrack?.id || currentTrack?._id) ===
            (feed.mostPlayedSpotlight.id || feed.mostPlayedSpotlight._id)
          }
          isPlaying={isPlaying}
          onPlay={(track) => handlePlay(track, feed.mostPlayed.length > 0 ? feed.mostPlayed : [track])}
        />
      )}

      <Card
        variant="glass"
        className="flex flex-col gap-4 border-echo-primary/25 bg-gradient-to-r from-echo-primary/10 via-echo-surface/80 to-echo-secondary/10 p-5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-echo-text">
            Help build Echo&apos;s community music library 🎵
          </h2>
          <p className="text-xs text-echo-muted sm:text-sm">
            Search any YouTube song above with 1-tap, paste YouTube links, or upload audio tracks with artist credits.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link to={ROUTES.YOUTUBE}>
            <Button size="sm" variant="outline" leftIcon={<Link2 className="h-3.5 w-3.5" />}>
              Community Links
            </Button>
          </Link>
          <Link to={ROUTES.UPLOAD}>
            <Button size="sm" leftIcon={<Upload className="h-3.5 w-3.5" />}>
              Upload song
            </Button>
          </Link>
        </div>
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

          {feed.mostPlayed.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-echo-primary" />
                  <h2 className="text-lg font-semibold text-echo-text">Most Played on Echo</h2>
                </div>
                <Link
                  to={ROUTES.BROWSE}
                  className="inline-flex items-center gap-1 text-xs font-medium text-echo-secondary hover:underline"
                >
                  Browse Songs <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {feed.mostPlayed.slice(0, 4).map((track) => {
                  const id = track.id || track._id
                  return (
                    <TrackCard
                      key={`most-${id}`}
                      track={track}
                      isSelected={(currentTrack?.id || currentTrack?._id) === id}
                      isPlaying={isPlaying}
                      inLibrary={libraryIdSet.has(id) || Boolean(track.inLibrary)}
                      onPlay={(item) => handlePlay(item, feed.mostPlayed)}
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
                  <TrendingUp className="h-4 w-4 text-echo-highlight" />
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

          {feed.communityLinks.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Video className="h-4 w-4 text-echo-highlight" />
                  <h2 className="text-lg font-semibold text-echo-text">
                    Community Links · YouTube Picks
                  </h2>
                </div>
                <Link
                  to={ROUTES.YOUTUBE}
                  className="inline-flex items-center gap-1 text-xs font-medium text-echo-secondary hover:underline"
                >
                  Open Community Links <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {feed.communityLinks.slice(0, 4).map((track) => {
                  const id = track.id || track._id
                  return (
                    <TrackCard
                      key={`yt-${id}`}
                      track={track}
                      isSelected={(currentTrack?.id || currentTrack?._id) === id}
                      isPlaying={isPlaying}
                      onPlay={(item) => handlePlay(item, feed.communityLinks)}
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

      <AddYoutubeModal
        isOpen={isAddYoutubeOpen}
        initialUrl={sharedYoutubeUrl}
        onClose={() => {
          setIsAddYoutubeOpen(false)
          setSharedYoutubeUrl('')
          loadHome()
        }}
      />
    </section>
  )
}
