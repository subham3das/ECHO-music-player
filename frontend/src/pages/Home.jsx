import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  Compass,
  Disc3,
  Flame,
  Music2,
  Trophy,
  Upload,
  Video,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { BecauseYouLikedSection } from '../components/home/BecauseYouLikedSection'
import { ContinueListeningSection } from '../components/home/ContinueListeningSection'
import { EchoMixSection } from '../components/home/EchoMixSection'
import { HomeHeader } from '../components/home/HomeHeader'
import { MoodAndSurpriseSection } from '../components/home/MoodAndSurpriseSection'
import { AddToPlaylistModal } from '../components/playlist/AddToPlaylistModal'
import { CreatePlaylistModal } from '../components/playlist/CreatePlaylistModal'
import { EditSongModal } from '../components/song/EditSongModal'
import { TrackCard } from '../components/song/TrackCard'
import { AddYoutubeModal } from '../components/youtube/AddYoutubeModal'
import { YoutubeSearchPanel } from '../components/youtube/YoutubeSearchPanel'
import { Avatar, Button, Card, ErrorMessage, Skeleton } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import * as songService from '../services/songService.js'
import { useFavoriteStore } from '../store/favoriteStore.js'
import { useLibraryStore } from '../store/libraryStore.js'
import { usePlayerStore } from '../store/playerStore.js'
import { useSongStore } from '../store/songStore.js'
import { useYoutubeStore } from '../store/youtubeStore.js'
import { useDynamicArtworkColor } from '../utils/artworkColor.js'
import { enqueueTrackWithFeedback } from '../utils/queueFeedback.js'

const HOME_FEED_CACHE_TTL_MS = 2 * 60 * 1000
let homeFeedCache = { userId: null, fetchedAt: 0, data: null }

function mapHomeFeed(data) {
  return {
    mostPlayedSpotlight: data?.mostPlayedSpotlight || null,
    recentlyPlayed: data?.recentlyPlayed || [],
    mostPlayed: data?.mostPlayed || data?.popular || [],
    trending: data?.trending || data?.popular || [],
    trendingUploaded: data?.trendingUploaded || data?.popular || [],
    communityLinks: data?.communityLinks || [],
    recentlyShared: data?.recentlyShared || [],
    recentlyAdded: data?.recentlyAdded || [],
    newUploads: data?.newUploads || [],
    earlyContributors: data?.earlyContributors || [],
    becauseYouLiked: data?.becauseYouLiked || null,
    recommended: data?.recommended || [],
    library: data?.library || [],
    popular: data?.popular || [],
  }
}

function HomeTrackRow({
  id,
  title,
  subtitle,
  icon,
  tracks,
  keyPrefix,
  actionLabel,
  actionTo,
  currentTrackId,
  isPlaying,
  libraryIdSet,
  onPlay,
  onAddToQueue,
  onPlayNext,
  onAddToLibrary,
  onRemoveFromLibrary,
  onEdit,
  onAddToPlaylist,
  onDelete,
  horizontalOnDesktop = false,
  limit = 8,
}) {
  if (!tracks || tracks.length === 0) return null

  return (
    <section id={id} className="echo-virtual-section space-y-4">
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {icon}
            <h2 className="truncate text-lg font-bold tracking-tight text-echo-text">{title}</h2>
          </div>
          {subtitle && <p className="mt-0.5 truncate text-xs text-echo-muted">{subtitle}</p>}
        </div>
        {actionLabel && actionTo && (
          <Link
            to={actionTo}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-echo-secondary hover:underline"
          >
            {actionLabel} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      <div
        className={
          horizontalOnDesktop
            ? 'flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 echo-no-scrollbar'
            : 'flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 echo-no-scrollbar sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-4'
        }
      >
        {tracks.slice(0, limit).map((track) => {
          const trackId = track.id || track._id
          return (
            <div
              key={`${keyPrefix}-${trackId}`}
              className={
                horizontalOnDesktop
                  ? 'w-[260px] shrink-0 snap-start sm:w-[275px]'
                  : 'w-[260px] shrink-0 snap-start sm:w-auto'
              }
            >
              <TrackCard
                track={track}
                isSelected={currentTrackId === trackId}
                isPlaying={isPlaying}
                inLibrary={libraryIdSet.has(trackId) || Boolean(track.inLibrary)}
                onPlay={(item) => onPlay(item, tracks)}
                onAddToQueue={onAddToQueue}
                onPlayNext={onPlayNext}
                onAddToLibrary={onAddToLibrary}
                onRemoveFromLibrary={onRemoveFromLibrary}
                onEdit={onEdit}
                onAddToPlaylist={onAddToPlaylist}
                onDelete={onDelete}
                className="h-full"
              />
            </div>
          )
        })}
      </div>
    </section>
  )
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
  const seek = usePlayerStore((state) => state.seek)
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
        trendingUploaded: [],
        communityLinks: [],
        recentlyShared: [],
        recentlyAdded: [],
        newUploads: [],
        earlyContributors: [],
        becauseYouLiked: null,
        recommended: [],
        library: [],
        popular: [],
      },
  )
  const [isLoading, setIsLoading] = useState(!cachedFeed)
  const [error, setError] = useState(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [activeChip, setActiveChip] = useState('all')
  const [songToEdit, setSongToEdit] = useState(null)
  const [trackForPlaylist, setTrackForPlaylist] = useState(null)
  const [isCreatePlaylistOpen, setIsCreatePlaylistOpen] = useState(false)
  const [isAddYoutubeOpen, setIsAddYoutubeOpen] = useState(false)
  const [youtubeModalMode, setYoutubeModalMode] = useState('')
  const [sharedYoutubeUrl, setSharedYoutubeUrl] = useState('')
  const searchPanelRef = useRef(null)

  const loadHome = useCallback(async () => {
    try {
      const data = await songService.getHomeFeed()
      const mapped = mapHomeFeed(data)
      homeFeedCache = { userId, fetchedAt: Date.now(), data: mapped }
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
    const hasFreshCache =
      homeFeedCache.userId === userId &&
      Boolean(homeFeedCache.data) &&
      Date.now() - homeFeedCache.fetchedAt < HOME_FEED_CACHE_TTL_MS

    if (!hasFreshCache) {
      songService
        .getHomeFeed()
        .then((data) => {
          if (!active) return
          const mapped = mapHomeFeed(data)
          homeFeedCache = { userId, fetchedAt: Date.now(), data: mapped }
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
    }
    if (!hasLoadedLibrary) fetchLibrary().catch(() => {})
    if (!hasLoadedFavorites) fetchFavorites().catch(() => {})
    return () => {
      active = false
    }
  }, [userId, hasLoadedLibrary, fetchLibrary, fetchFavorites, hasLoadedFavorites])

  useEffect(() => {
    const onGlobalRefresh = () => {
      loadHome()
      useYoutubeStore.getState().fetchEchoMix({ refresh: true }).catch(() => {})
    }
    window.addEventListener('echo:refresh', onGlobalRefresh)
    return () => window.removeEventListener('echo:refresh', onGlobalRefresh)
  }, [loadHome])

  const libraryIdSet = useMemo(
    () => new Set(libraryTracks.map((t) => t.id || t._id)),
    [libraryTracks],
  )
  const currentTrackId = currentTrack?.id || currentTrack?._id

  const dynamicPalette = useDynamicArtworkColor(
    currentTrack || feed.mostPlayedSpotlight || feed.recentlyPlayed?.[0] || feed.trending?.[0],
  )

  const handleToggleHeaderSearch = () => {
    setSearchOpen((prev) => {
      const next = !prev
      if (next) {
        setTimeout(() => {
          searchPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          const input = searchPanelRef.current?.querySelector('input')
          input?.focus?.()
        }, 80)
      }
      return next
    })
  }

  const handlePlay = useCallback(
    (track, list) => {
      const id = track.id || track._id
      if (currentTrackId === id) {
        togglePlay()
        return
      }
      const idx = list.findIndex((item) => (item.id || item._id) === id)
      const upcoming = idx >= 0 ? list.slice(idx + 1) : list
      playTrack(track, upcoming)
    },
    [currentTrackId, togglePlay, playTrack],
  )

  const handleResumePlay = useCallback(
    (track, list) => {
      const id = track.id || track._id
      const resumeSec = Math.max(0, Number(track.resumePositionSec) || 0)
      const wasSelected = currentTrackId === id
      handlePlay(track, list)
      if (!wasSelected && resumeSec > 2) {
        setTimeout(() => seek(resumeSec), 320)
      }
    },
    [currentTrackId, handlePlay, seek],
  )

  const handleAddToQueue = useCallback(
    (track) => enqueueTrackWithFeedback(toast, addToQueue, track, 'queue'),
    [toast, addToQueue],
  )

  const handlePlayNext = useCallback(
    (track) => enqueueTrackWithFeedback(toast, playNext, track, 'next'),
    [toast, playNext],
  )

  const handleAddToLibrary = useCallback(
    async (track) => {
      const id = track.id || track._id
      try {
        await addToLibrary(id)
        toast.success('Added to Library', track.title)
        loadHome()
      } catch {
        toast.error('Failed to add', 'Could not add song to library.')
      }
    },
    [addToLibrary, toast, loadHome],
  )

  const handleRemoveFromLibrary = useCallback(
    async (track) => {
      const id = track.id || track._id
      try {
        await removeFromLibrary(id)
        toast.info('Removed from Library', track.title)
        loadHome()
      } catch {
        toast.error('Failed to remove', 'Could not remove song from library.')
      }
    },
    [removeFromLibrary, toast, loadHome],
  )

  const handleDelete = useCallback(
    async (track) => {
      const id = track.id || track._id
      try {
        await deleteSong(id)
        await removeFromLibrary(id).catch(() => {})
        removeFromQueue(id)
        if (currentTrackId === id) {
          resetPlayer()
        }
        toast.success('Song deleted', `${track.title} removed.`)
        loadHome()
      } catch {
        toast.error('Delete failed', 'Could not delete song.')
      }
    },
    [deleteSong, removeFromLibrary, removeFromQueue, currentTrackId, resetPlayer, toast, loadHome],
  )

  const trendingUploadedList =
    feed.trendingUploaded?.length > 0 ? feed.trendingUploaded : feed.trending
  const recentlyAddedList =
    feed.recentlyAdded?.length > 0
      ? feed.recentlyAdded
      : [...feed.newUploads, ...feed.recentlyShared].sort(
          (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
        )
  const likedSeedArtist =
    feed.becauseYouLiked?.artist || feed.recentlyPlayed?.[0]?.artist || ''

  const hasFeedContent =
    feed.recentlyPlayed.length > 0 ||
    trendingUploadedList.length > 0 ||
    feed.communityLinks.length > 0 ||
    recentlyAddedList.length > 0 ||
    feed.earlyContributors.length > 0

  return (
    <motion.section
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
      className="relative min-w-0 space-y-8 pb-4"
    >
      <div
        aria-hidden="true"
        style={{
          backgroundImage: `radial-gradient(640px circle at 18% -80px, ${dynamicPalette.primaryRgba}, transparent 60%), radial-gradient(480px circle at 88% -60px, ${dynamicPalette.secondaryRgba}, transparent 55%)`,
        }}
        className="pointer-events-none fixed inset-x-0 top-0 -z-0 h-80 transition-all duration-700"
      />

      <div className="relative z-10 space-y-8">
        <HomeHeader
          user={user}
          feed={feed}
          searchOpen={searchOpen}
          onToggleSearch={handleToggleHeaderSearch}
          activeChip={activeChip}
          onSelectChip={setActiveChip}
        />

        <ErrorMessage message={error} />

        <div ref={searchPanelRef}>
          <YoutubeSearchPanel
            title="Search & Add from YouTube"
            badge="Instant"
            description="Search any song inside Echo — play right away or add to Community Links in one tap."
            onTrackAdded={() => loadHome()}
            onAddExistingToPlaylist={setTrackForPlaylist}
            onOpenUrlModal={(url) => {
              setYoutubeModalMode('single')
              setSharedYoutubeUrl(url)
              setIsAddYoutubeOpen(true)
            }}
          />
        </div>

        {isLoading && !hasFeedContent && (
          <div className="space-y-4">
            <Skeleton className="h-28 w-full rounded-2xl" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Skeleton className="h-44 w-full rounded-2xl" />
              <Skeleton className="h-44 w-full rounded-2xl" />
              <Skeleton className="h-44 w-full rounded-2xl hidden sm:block" />
              <Skeleton className="h-44 w-full rounded-2xl hidden lg:block" />
            </div>
          </div>
        )}

        {/* Section 1: Continue Listening */}
        <ContinueListeningSection
          tracks={feed.recentlyPlayed}
          currentTrackId={currentTrackId}
          isPlaying={isPlaying}
          onResumePlay={handleResumePlay}
        />

        {/* Section 2: Echo Mix */}
        <EchoMixSection onTrackAdded={loadHome} onAddToPlaylist={setTrackForPlaylist} />

        {/* Section 3: Trending on Echo */}
        <HomeTrackRow
          id="section-trending"
          title="🔥 Trending on Echo"
          subtitle="Most played uploaded tracks across the Echo community"
          icon={<Flame className="h-4 w-4 text-echo-highlight" />}
          tracks={trendingUploadedList}
          keyPrefix="trending"
          actionLabel="Browse Songs"
          actionTo={ROUTES.BROWSE}
          currentTrackId={currentTrackId}
          isPlaying={isPlaying}
          libraryIdSet={libraryIdSet}
          onPlay={handlePlay}
          onAddToQueue={handleAddToQueue}
          onPlayNext={handlePlayNext}
          onAddToLibrary={handleAddToLibrary}
          onRemoveFromLibrary={handleRemoveFromLibrary}
          onEdit={setSongToEdit}
          onAddToPlaylist={setTrackForPlaylist}
          onDelete={handleDelete}
        />

        {/* Section 4: Community Links */}
        <HomeTrackRow
          id="section-community"
          title="▶ Community Links"
          subtitle="Trending global YouTube picks shared by listeners"
          icon={<Video className="h-4 w-4 text-echo-highlight" />}
          tracks={feed.communityLinks}
          keyPrefix="community"
          actionLabel="Open Community Links"
          actionTo={ROUTES.YOUTUBE}
          horizontalOnDesktop
          currentTrackId={currentTrackId}
          isPlaying={isPlaying}
          libraryIdSet={libraryIdSet}
          onPlay={handlePlay}
          onAddToQueue={handleAddToQueue}
          onPlayNext={handlePlayNext}
          onAddToLibrary={handleAddToLibrary}
          onRemoveFromLibrary={handleRemoveFromLibrary}
          onEdit={setSongToEdit}
          onAddToPlaylist={setTrackForPlaylist}
          onDelete={handleDelete}
        />

        {/* Section 5: Because You Liked... */}
        <BecauseYouLikedSection artist={likedSeedArtist} onAddToPlaylist={setTrackForPlaylist} />

        {/* Section 6: Recently Added */}
        <HomeTrackRow
          id="section-recent"
          title="🎵 Recently Added"
          subtitle="Newest Echo audio uploads and fresh Community Links"
          icon={<Music2 className="h-4 w-4 text-echo-secondary" />}
          tracks={recentlyAddedList}
          keyPrefix="recent-added"
          actionLabel="View all"
          actionTo={ROUTES.BROWSE}
          currentTrackId={currentTrackId}
          isPlaying={isPlaying}
          libraryIdSet={libraryIdSet}
          onPlay={handlePlay}
          onAddToQueue={handleAddToQueue}
          onPlayNext={handlePlayNext}
          onAddToLibrary={handleAddToLibrary}
          onRemoveFromLibrary={handleRemoveFromLibrary}
          onEdit={setSongToEdit}
          onAddToPlaylist={setTrackForPlaylist}
          onDelete={handleDelete}
        />

        {!isLoading && !hasFeedContent && (
          <Card variant="glass" className="flex flex-col items-center justify-center py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-echo-primary/15 text-echo-primary">
              <Disc3 className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-echo-text">Welcome to Echo</h2>
            <p className="mt-1 max-w-sm text-sm text-echo-muted">
              Upload an audio track, search YouTube above, or pick a mood below to start listening.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link to={ROUTES.BROWSE}>
                <Button leftIcon={<Compass className="h-4 w-4" />}>Browse Songs</Button>
              </Link>
              <Link to={ROUTES.UPLOAD}>
                <Button variant="secondary" leftIcon={<Upload className="h-4 w-4" />}>
                  Upload audio
                </Button>
              </Link>
            </div>
          </Card>
        )}

        {/* Section 7: Top Contributors */}
        {feed.earlyContributors.length > 0 && (
          <section className="echo-virtual-section space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-echo-primary" />
                <h2 className="text-lg font-bold tracking-tight text-echo-text">🏆 Top Contributors</h2>
              </div>
              <Link
                to={ROUTES.LEADERBOARD}
                className="inline-flex items-center gap-1 text-xs font-semibold text-echo-secondary hover:underline"
              >
                Leaderboard <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 echo-no-scrollbar sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-3">
              {feed.earlyContributors.slice(0, 6).map((person) => {
                const primaryBadge = person.badges?.[0]
                const songsCount = person.approvedUploads ?? person.songsUploaded ?? 0
                return (
                  <Card
                    key={`contrib-${person.userId}`}
                    variant="glass"
                    className="flex w-[265px] shrink-0 snap-start items-center justify-between gap-3 p-3.5 transition-all hover:border-echo-text/20 sm:w-auto"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={person.name} src={person.avatar} size="md" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-echo-text">
                          {person.name}
                        </p>
                        <p className="truncate text-xs text-echo-muted">
                          {songsCount} {songsCount === 1 ? 'upload' : 'uploads'}
                          {primaryBadge ? ` · ${primaryBadge.icon} ${primaryBadge.label}` : ''}
                        </p>
                      </div>
                    </div>
                    <Link to={`${ROUTES.UPLOADERS}/${person.userId}`} className="shrink-0">
                      <Button size="sm" variant="outline">
                        View Profile
                      </Button>
                    </Link>
                  </Card>
                )
              })}
            </div>
          </section>
        )}

        {/* Section 8, 9 & 10: Surprise Me, Mood Mixes & Quick Actions */}
        <MoodAndSurpriseSection
          onOpenShareYoutube={() => {
            setYoutubeModalMode('single')
            setSharedYoutubeUrl('')
            setIsAddYoutubeOpen(true)
          }}
          onOpenCreatePlaylist={() => setIsCreatePlaylistOpen(true)}
          onOpenImportPlaylist={() => {
            setYoutubeModalMode('playlist')
            setSharedYoutubeUrl('')
            setIsAddYoutubeOpen(true)
          }}
        />
      </div>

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

      <CreatePlaylistModal
        isOpen={isCreatePlaylistOpen}
        onClose={() => setIsCreatePlaylistOpen(false)}
      />

      <AddYoutubeModal
        isOpen={isAddYoutubeOpen}
        initialUrl={sharedYoutubeUrl}
        initialMode={youtubeModalMode}
        onClose={() => {
          setIsAddYoutubeOpen(false)
          setYoutubeModalMode('')
          setSharedYoutubeUrl('')
          loadHome()
        }}
      />
    </motion.section>
  )
}
