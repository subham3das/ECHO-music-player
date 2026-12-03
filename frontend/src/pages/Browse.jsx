import { useCallback, useEffect, useState } from 'react'
import { Compass, Flame, Pause, Play, Plus, Search, TrendingUp, Upload, Video } from 'lucide-react'
import { Link } from 'react-router-dom'
import { FavoriteButton } from '../components/common/FavoriteButton'
import { LibraryButton } from '../components/common/LibraryButton'
import { TrackCover } from '../components/common/TrackCover'
import { AddToPlaylistModal } from '../components/playlist/AddToPlaylistModal'
import { EditSongModal } from '../components/song/EditSongModal'
import { TrackCard } from '../components/song/TrackCard'
import { AddYoutubeModal } from '../components/youtube/AddYoutubeModal'
import { YoutubeSearchPanel } from '../components/youtube/YoutubeSearchPanel'
import { Button, Card, ErrorMessage, Input, PageHeader, Skeleton, Tabs } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useToast } from '../hooks/useToast'
import * as songService from '../services/songService.js'
import * as youtubeService from '../services/youtubeService.js'
import { useLibraryStore } from '../store/libraryStore.js'
import { usePlayerStore } from '../store/playerStore.js'
import { cn } from '../utils/cn'
import { formatDuration } from '../utils/format'
import { enqueueTrackWithFeedback } from '../utils/queueFeedback.js'

const SOURCE_TABS = [
  { label: '🎵 Echo Library', value: 'uploaded' },
  { label: '▶ Community Links', value: 'youtube' },
]

const ECHO_SECTION_TABS = [
  { label: 'All', value: 'all' },
  { label: 'Recently Uploaded', value: 'recent' },
  { label: 'Trending Songs', value: 'trending' },
  { label: 'Popular Songs', value: 'popular' },
]

function BrowseSongCard({ song, isSelected, isPlaying, onPlay }) {
  const id = song.id || song._id
  const uploaderId = song.uploadedBy?._id || song.uploadedBy?.id || song.uploadedBy
  const uploaderName = song.uploadedBy?.name || 'Echo Community'

  return (
    <Card
      variant="glass"
      className={cn(
        'flex flex-col justify-between gap-3 p-4 transition-colors hover:border-echo-text/20',
        isSelected && 'border-echo-secondary/50 bg-echo-secondary/10',
      )}
    >
      <div className="flex items-start gap-3.5">
        <Link
          to={`${ROUTES.SONG_DETAIL}/${id}`}
          className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-echo-border"
        >
          <TrackCover track={song} iconClassName="h-6 w-6" />
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <Link
              to={`${ROUTES.SONG_DETAIL}/${id}`}
              className={cn(
                'truncate text-sm font-semibold hover:underline',
                isSelected ? 'text-echo-secondary' : 'text-echo-text',
              )}
            >
              {song.title}
            </Link>
            <span className="shrink-0 rounded bg-echo-secondary/15 px-1.5 py-0.5 text-[10px] font-medium text-echo-secondary">
              🎵 Echo
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs font-medium text-echo-text/85">
            {song.artist || 'Unknown Artist'}
          </p>
          <p className="mt-1 truncate text-[11px] text-echo-muted">
            Uploaded to Echo by{' '}
            {uploaderId ? (
              <Link
                to={`${ROUTES.UPLOADERS}/${uploaderId}`}
                className="font-medium text-echo-text/90 hover:underline"
              >
                {uploaderName}
              </Link>
            ) : (
              <span className="font-medium text-echo-text/90">{uploaderName}</span>
            )}
          </p>
          <p className="mt-1 text-[11px] tabular-nums text-echo-muted">
            {song.playCount || 0} {song.playCount === 1 ? 'play' : 'plays'}
            {song.duration > 0 ? ` · ${formatDuration(song.duration)}` : ''}
            {' · Background playback'}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-echo-border pt-3">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onPlay(song)}
          leftIcon={
            isSelected && isPlaying ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="ml-0.5 h-3.5 w-3.5" />
            )
          }
          className="flex-1"
        >
          {isSelected && isPlaying ? 'Pause' : 'Play'}
        </Button>

        <div className="flex items-center gap-0.5">
          <FavoriteButton track={song} size="md" />
          <LibraryButton track={song} size="md" />
        </div>
      </div>
    </Card>
  )
}

export function Browse() {
  const fetchLibrary = useLibraryStore((state) => state.fetchLibrary)

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const playTrack = usePlayerStore((state) => state.play)
  const togglePlay = usePlayerStore((state) => state.togglePlay)
  const addToQueue = usePlayerStore((state) => state.addToQueue)
  const playNext = usePlayerStore((state) => state.playNext)
  const toast = useToast()

  const [sourceTab, setSourceTab] = useState('uploaded')
  const [section, setSection] = useState('all')
  const [search, setSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [youtubeFeed, setYoutubeFeed] = useState({ recentlyShared: [], trending: [] })
  const [trackForPlaylist, setTrackForPlaylist] = useState(null)
  const [songToEdit, setSongToEdit] = useState(null)
  const [isAddYoutubeOpen, setIsAddYoutubeOpen] = useState(false)
  const [sharedYoutubeUrl, setSharedYoutubeUrl] = useState('')
  const [feeds, setFeeds] = useState({
    recentlyUploaded: [],
    trending: [],
    popular: [],
    songs: [],
  })

  const loadBrowse = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      if (sourceTab === 'youtube') {
        const data = await youtubeService.browseYoutubeFeed({
          search: search.trim() || undefined,
          limit: 40,
        })
        setYoutubeFeed({
          recentlyShared: data.recentlyShared || data.tracks || [],
          trending: data.trending || [],
        })
        return
      }

      const data = await songService.browseSongs({
        section,
        search: search.trim() || undefined,
        limit: section === 'all' ? 12 : 40,
      })
      if (section === 'all') {
        setFeeds({
          recentlyUploaded: data.recentlyUploaded || [],
          trending: data.trending || [],
          popular: data.popular || [],
          songs: [],
        })
      } else {
        setFeeds((prev) => ({
          ...prev,
          songs: data.songs || [],
        }))
      }
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load browse feed.')
    } finally {
      setIsLoading(false)
    }
  }, [sourceTab, section, search])

  const hasLoadedLibrary = useLibraryStore((state) => state.hasLoaded)

  useEffect(() => {
    if (!hasLoadedLibrary) {
      fetchLibrary().catch(() => {})
    }
  }, [hasLoadedLibrary, fetchLibrary])

  useEffect(() => {
    const delay = search.trim() ? 180 : 0
    const timer = setTimeout(() => {
      loadBrowse()
    }, delay)
    return () => clearTimeout(timer)
  }, [loadBrowse, search])

  const handlePlay = (song, list) => {
    const id = song.id || song._id
    if ((currentTrack?.id || currentTrack?._id) === id) {
      togglePlay()
      return
    }
    const idx = list.findIndex((item) => (item.id || item._id) === id)
    const upcoming = idx >= 0 ? list.slice(idx + 1) : list
    playTrack(song, upcoming)
  }

  const renderSection = (title, icon, items) => {
    if (!items || items.length === 0) return null
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          {icon}
          <h2 className="text-lg font-semibold text-echo-text">{title}</h2>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((song) => {
            const id = song.id || song._id
            return (
              <BrowseSongCard
                key={`${title}-${id}`}
                song={song}
                isSelected={(currentTrack?.id || currentTrack?._id) === id}
                isPlaying={isPlaying}
                onPlay={(item) => handlePlay(item, items)}
              />
            )
          })}
        </div>
      </div>
    )
  }

  const uniqueAllSongs = Array.from(
    new Map(
      [...feeds.recentlyUploaded, ...feeds.trending, ...feeds.popular].map((s) => [
        s.id || s._id,
        s,
      ]),
    ).values(),
  )
  const hasAnyAllSongs = uniqueAllSongs.length > 0
  const showSplitSections = uniqueAllSongs.length > 4

  return (
    <section className="min-w-0 space-y-7">
      <PageHeader
        title="Browse Songs"
        description="Echo uploaded audio and shared YouTube link picks are kept completely separate."
        actions={
          sourceTab === 'youtube' ? (
            <Button
              variant="secondary"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setIsAddYoutubeOpen(true)}
            >
              Paste URL / Playlist
            </Button>
          ) : (
            <Link to={ROUTES.UPLOAD}>
              <Button leftIcon={<Upload className="h-4 w-4" />}>Upload Song</Button>
            </Link>
          )
        }
      />

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Tabs items={SOURCE_TABS} activeValue={sourceTab} onChange={setSourceTab} />
          {sourceTab === 'uploaded' && (
            <div className="w-full sm:w-72">
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Echo uploaded songs..."
                leftIcon={<Search className="h-4 w-4" />}
                aria-label="Search community songs"
              />
            </div>
          )}
        </div>

        {sourceTab === 'uploaded' && (
          <Tabs items={ECHO_SECTION_TABS} activeValue={section} onChange={setSection} />
        )}
      </div>

      {sourceTab === 'youtube' && (
        <YoutubeSearchPanel
          onTrackAdded={loadBrowse}
          onAddExistingToPlaylist={setTrackForPlaylist}
          onOpenUrlModal={(url) => {
            setSharedYoutubeUrl(url)
            setIsAddYoutubeOpen(true)
          }}
        />
      )}

      <ErrorMessage message={error} />

      {isLoading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full hidden lg:block" />
        </div>
      ) : sourceTab === 'youtube' ? (
        youtubeFeed.recentlyShared.length > 0 ? (
          <div className="space-y-8">
            {youtubeFeed.trending.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-echo-highlight" />
                  <h2 className="text-lg font-semibold text-echo-text">Trending YouTube Links</h2>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {youtubeFeed.trending.slice(0, 6).map((track) => {
                    const id = track.id || track._id
                    return (
                      <TrackCard
                        key={`yt-browse-trending-${id}`}
                        track={track}
                        isSelected={(currentTrack?.id || currentTrack?._id) === id}
                        isPlaying={isPlaying}
                        onPlay={(item) => handlePlay(item, youtubeFeed.trending)}
                        onAddToQueue={(item) => enqueueTrackWithFeedback(toast, addToQueue, item, 'queue')}
                        onPlayNext={(item) => enqueueTrackWithFeedback(toast, playNext, item, 'next')}
                        onAddToPlaylist={setTrackForPlaylist}
                        onEdit={setSongToEdit}
                      />
                    )
                  })}
                </div>
              </div>
            )}

            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Video className="h-4 w-4 text-echo-highlight" />
                <h2 className="text-lg font-semibold text-echo-text">Recently Shared YouTube Links</h2>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {youtubeFeed.recentlyShared.map((track) => {
                  const id = track.id || track._id
                  return (
                    <TrackCard
                      key={`yt-browse-recent-${id}`}
                      track={track}
                      isSelected={(currentTrack?.id || currentTrack?._id) === id}
                      isPlaying={isPlaying}
                      onPlay={(item) => handlePlay(item, youtubeFeed.recentlyShared)}
                      onAddToQueue={(item) => enqueueTrackWithFeedback(toast, addToQueue, item, 'queue')}
                      onPlayNext={(item) => enqueueTrackWithFeedback(toast, playNext, item, 'next')}
                      onAddToPlaylist={setTrackForPlaylist}
                      onEdit={setSongToEdit}
                    />
                  )
                })}
              </div>
            </div>
          </div>
        ) : (
          <Card variant="glass" className="flex flex-col items-center justify-center py-14 text-center">
            <Video className="h-10 w-10 text-echo-highlight" />
            <h2 className="mt-4 text-lg font-semibold text-echo-text">No YouTube Picks yet</h2>
            <p className="mt-1 max-w-sm text-sm text-echo-muted">
              Share a YouTube music link in the YouTube section for in-app playback.
            </p>
            <Link to={ROUTES.YOUTUBE} className="mt-4">
              <Button variant="secondary" leftIcon={<Plus className="h-4 w-4" />}>
                Share YouTube Link
              </Button>
            </Link>
          </Card>
        )
      ) : section === 'all' ? (
        hasAnyAllSongs ? (
          showSplitSections ? (
            <div className="space-y-9">
              {renderSection(
                'Recently Uploaded',
                <Compass className="h-4 w-4 text-echo-primary" />,
                feeds.recentlyUploaded,
              )}
              {renderSection(
                'Trending Songs',
                <TrendingUp className="h-4 w-4 text-echo-secondary" />,
                feeds.trending,
              )}
              {renderSection(
                'Popular Songs',
                <Flame className="h-4 w-4 text-echo-highlight" />,
                feeds.popular,
              )}
            </div>
          ) : (
            renderSection(
              'Echo Library · Uploaded Audio',
              <Compass className="h-4 w-4 text-echo-secondary" />,
              uniqueAllSongs,
            )
          )
        ) : (
          <Card variant="glass" className="flex flex-col items-center justify-center py-14 text-center">
            <Compass className="h-10 w-10 text-echo-muted" />
            <h2 className="mt-4 text-lg font-semibold text-echo-text">No Echo uploaded songs found</h2>
            <p className="mt-1 max-w-sm text-sm text-echo-muted">
              {search
                ? 'Try a different song title or artist name.'
                : 'Be one of the first contributors to upload an audio track to Echo.'}
            </p>
          </Card>
        )
      ) : feeds.songs.length > 0 ? (
        renderSection(
          ECHO_SECTION_TABS.find((t) => t.value === section)?.label || 'Songs',
          <Compass className="h-4 w-4 text-echo-primary" />,
          feeds.songs,
        )
      ) : (
        <Card variant="glass" className="py-12 text-center">
          <p className="text-sm text-echo-muted">No matching songs in this category.</p>
        </Card>
      )}

      <AddToPlaylistModal
        track={trackForPlaylist}
        isOpen={Boolean(trackForPlaylist)}
        onClose={() => setTrackForPlaylist(null)}
      />

      <EditSongModal
        song={songToEdit}
        isOpen={Boolean(songToEdit)}
        onClose={() => setSongToEdit(null)}
        onSuccess={() => loadBrowse()}
      />

      <AddYoutubeModal
        isOpen={isAddYoutubeOpen}
        initialUrl={sharedYoutubeUrl}
        onClose={() => {
          setIsAddYoutubeOpen(false)
          setSharedYoutubeUrl('')
          loadBrowse()
        }}
      />
    </section>
  )
}
