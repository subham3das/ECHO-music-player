import { useCallback, useEffect, useState } from 'react'
import { Check, Compass, Flame, Pause, Play, Plus, Search, TrendingUp, Upload } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, Card, ErrorMessage, Input, PageHeader, Skeleton, Tabs } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useToast } from '../hooks/useToast'
import * as songService from '../services/songService.js'
import { useLibraryStore } from '../store/libraryStore.js'
import { usePlayerStore } from '../store/playerStore.js'
import { resolveArtworkUrl } from '../utils/artwork.js'
import { cn } from '../utils/cn'
import { formatDuration } from '../utils/format'

const SECTION_TABS = [
  { label: 'All', value: 'all' },
  { label: 'Recently Uploaded', value: 'recent' },
  { label: 'Trending Songs', value: 'trending' },
  { label: 'Popular Songs', value: 'popular' },
]

function BrowseSongCard({
  song,
  isSelected,
  isPlaying,
  isInLibrary,
  isBusy,
  onPlay,
  onAddToLibrary,
}) {
  const id = song.id || song._id
  const artwork = resolveArtworkUrl(song)
  const uploaderName = song.uploadedBy?.name || 'Echo Community'

  return (
    <Card
      variant="glass"
      className={cn(
        'flex flex-col justify-between gap-3 p-4 transition-colors',
        isSelected && 'border-echo-primary/50 bg-echo-primary/10',
      )}
    >
      <div className="flex items-start gap-3.5">
        <Link
          to={`${ROUTES.SONG_DETAIL}/${id}`}
          className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-echo-border bg-gradient-to-br from-echo-primary/25 via-echo-surface to-echo-secondary/20"
        >
          {artwork ? (
            <img
              src={artwork}
              alt={song.title}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-echo-muted">
              Echo
            </div>
          )}
        </Link>

        <div className="min-w-0 flex-1">
          <Link
            to={`${ROUTES.SONG_DETAIL}/${id}`}
            className={cn(
              'block truncate text-sm font-semibold hover:underline',
              isSelected ? 'text-echo-primary' : 'text-echo-text',
            )}
          >
            {song.title}
          </Link>
          <p className="mt-0.5 truncate text-xs font-medium text-echo-text/85">
            {song.artist || 'Unknown Artist'}
          </p>
          <p className="mt-1 truncate text-[11px] text-echo-muted">
            Uploaded to Echo by <span className="font-medium text-echo-text/90">{uploaderName}</span>
          </p>
          <p className="mt-0.5 text-[11px] tabular-nums text-echo-muted">
            {song.playCount || 0} {song.playCount === 1 ? 'play' : 'plays'}
            {song.duration > 0 ? ` · ${formatDuration(song.duration)}` : ''}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-echo-border pt-3">
        <Button
          size="sm"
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

        <Button
          size="sm"
          variant={isInLibrary ? 'outline' : 'secondary'}
          disabled={isInLibrary || isBusy}
          isLoading={isBusy}
          onClick={() => onAddToLibrary(song)}
          leftIcon={
            isInLibrary ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />
          }
          className="flex-1"
        >
          {isInLibrary ? 'In Library' : 'Add to Library'}
        </Button>
      </div>
    </Card>
  )
}

export function Browse() {
  const toast = useToast()

  const libraryTracks = useLibraryStore((state) => state.tracks)
  const fetchLibrary = useLibraryStore((state) => state.fetchLibrary)
  const addToLibrary = useLibraryStore((state) => state.addToLibrary)

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const playTrack = usePlayerStore((state) => state.play)
  const togglePlay = usePlayerStore((state) => state.togglePlay)

  const [section, setSection] = useState('all')
  const [search, setSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [feeds, setFeeds] = useState({
    recentlyUploaded: [],
    trending: [],
    popular: [],
    songs: [],
  })

  const libraryIds = new Set(libraryTracks.map((t) => t.id || t._id))

  const loadBrowse = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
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
      setError(err?.response?.data?.message || err?.message || 'Failed to load community songs.')
    } finally {
      setIsLoading(false)
    }
  }, [section, search])

  useEffect(() => {
    fetchLibrary().catch(() => {})
  }, [fetchLibrary])

  useEffect(() => {
    const timer = setTimeout(() => {
      loadBrowse()
    }, 180)
    return () => clearTimeout(timer)
  }, [loadBrowse])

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

  const handleAdd = async (song) => {
    const id = song.id || song._id
    setBusyId(id)
    try {
      await addToLibrary(id)
      toast.success('Added to Library', `${song.title} saved to your library.`)
    } catch {
      toast.error('Failed to add', 'Could not add this song to your library.')
    } finally {
      setBusyId(null)
    }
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
                isInLibrary={Boolean(song.inLibrary) || libraryIds.has(id)}
                isBusy={busyId === id}
                onPlay={(item) => handlePlay(item, items)}
                onAddToLibrary={handleAdd}
              />
            )
          })}
        </div>
      </div>
    )
  }

  const hasAnyAllSongs =
    feeds.recentlyUploaded.length > 0 || feeds.trending.length > 0 || feeds.popular.length > 0

  return (
    <section className="min-w-0 space-y-7">
      <PageHeader
        title="Browse Songs"
        description="Discover songs uploaded by the Echo community. Original artists and community uploaders are always credited separately."
        actions={
          <Link to={ROUTES.UPLOAD}>
            <Button leftIcon={<Upload className="h-4 w-4" />}>Upload Song</Button>
          </Link>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs items={SECTION_TABS} activeValue={section} onChange={setSection} />
        <div className="w-full sm:w-72">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search songs, artists, albums..."
            leftIcon={<Search className="h-4 w-4" />}
            aria-label="Search community songs"
          />
        </div>
      </div>

      <ErrorMessage message={error} />

      {isLoading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full hidden lg:block" />
        </div>
      ) : section === 'all' ? (
        hasAnyAllSongs ? (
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
          <Card variant="glass" className="flex flex-col items-center justify-center py-14 text-center">
            <Compass className="h-10 w-10 text-echo-muted" />
            <h2 className="mt-4 text-lg font-semibold text-echo-text">No global songs found</h2>
            <p className="mt-1 max-w-sm text-sm text-echo-muted">
              {search
                ? 'Try a different song title or artist name.'
                : 'Be the first to upload an audio track to the Echo community library.'}
            </p>
          </Card>
        )
      ) : feeds.songs.length > 0 ? (
        renderSection(
          SECTION_TABS.find((t) => t.value === section)?.label || 'Songs',
          <Compass className="h-4 w-4 text-echo-primary" />,
          feeds.songs,
        )
      ) : (
        <Card variant="glass" className="py-12 text-center">
          <p className="text-sm text-echo-muted">No matching songs in this category.</p>
        </Card>
      )}
    </section>
  )
}
