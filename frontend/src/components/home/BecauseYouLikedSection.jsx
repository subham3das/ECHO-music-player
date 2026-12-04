import { memo, useEffect, useMemo, useState } from 'react'
import { Heart } from 'lucide-react'
import * as youtubeService from '../../services/youtubeService.js'
import { usePlayerStore } from '../../store/playerStore.js'
import { useYoutubeStore } from '../../store/youtubeStore.js'
import { toEchoMixPlayerTrack } from '../../utils/autoMix.js'
import { Skeleton } from '../ui'
import { EchoRecommendationCard } from './EchoRecommendationCard'

const ARTIST_MIX_CACHE_TTL_MS = 10 * 60 * 1000
const artistMixCache = new Map()

export const BecauseYouLikedSection = memo(function BecauseYouLikedSection({
  artist,
  onAddToPlaylist,
}) {
  const savedTracks = useYoutubeStore((state) => state.tracks)
  const currentTrackId = usePlayerStore((state) => state.currentTrack?.id || state.currentTrack?._id)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const playTrack = usePlayerStore((state) => state.play)
  const togglePlay = usePlayerStore((state) => state.togglePlay)

  const [items, setItems] = useState(() => {
    const cached = artist ? artistMixCache.get(artist.toLowerCase()) : null
    return cached && cached.expiresAt > Date.now() ? cached.tracks : []
  })
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    if (!artist) return undefined
    const key = artist.toLowerCase()
    const cached = artistMixCache.get(key)
    if (cached && cached.expiresAt > Date.now()) {
      setItems(cached.tracks)
      return undefined
    }

    let active = true
    setIsLoading(true)
    youtubeService
      .getEchoMix({ seedArtist: artist, limit: 8 })
      .then((data) => {
        if (!active) return
        const nextTracks = data?.tracks || []
        artistMixCache.set(key, {
          expiresAt: Date.now() + ARTIST_MIX_CACHE_TTL_MS,
          tracks: nextTracks,
        })
        setItems(nextTracks)
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [artist])

  const syncedItems = useMemo(() => {
    const byYt = new Map((savedTracks || []).map((t) => [t.youtubeId, t]))
    return items.map((row) => {
      const matched = row.existingSong || byYt.get(row.youtubeId) || null
      return matched ? { ...row, alreadyExists: true, existingSong: matched } : row
    })
  }, [items, savedTracks])

  const playerTracks = useMemo(
    () => syncedItems.map(toEchoMixPlayerTrack).filter(Boolean),
    [syncedItems],
  )

  if (!artist) return null

  const handlePlay = (track) => {
    const id = track.id || track._id
    if (currentTrackId === id) {
      togglePlay()
      return
    }
    const idx = playerTracks.findIndex((t) => (t.id || t._id) === id)
    const upcoming = idx >= 0 ? playerTracks.slice(idx + 1) : playerTracks
    playTrack(track, upcoming)
  }

  if (!isLoading && syncedItems.length === 0) return null

  return (
    <section className="echo-virtual-section space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Heart className="h-4 w-4 shrink-0 fill-echo-highlight text-echo-highlight" />
            <h2 className="truncate text-lg font-bold tracking-tight text-echo-text">
              Because you like {artist}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-echo-muted">
            Similar artists &amp; tracks powered by YouTube discovery
          </p>
        </div>
      </div>

      {isLoading && syncedItems.length === 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full hidden sm:block" />
          <Skeleton className="h-36 w-full hidden lg:block" />
        </div>
      ) : (
        <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 echo-no-scrollbar sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-4">
          {syncedItems.slice(0, 8).map((item, idx) => {
            const pTrack = playerTracks[idx]
            const pId = pTrack?.id || pTrack?._id
            return (
              <div
                key={`liked-${artist}-${item.youtubeId}`}
                className="w-[260px] shrink-0 snap-start sm:w-auto"
              >
                <EchoRecommendationCard
                  item={item}
                  playerTrack={pTrack}
                  isSelected={Boolean(pId && currentTrackId === pId)}
                  isPlaying={isPlaying}
                  onPlay={handlePlay}
                  onAddToPlaylist={onAddToPlaylist}
                  className="h-full"
                />
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
})
