import { memo, useEffect, useMemo, useState } from 'react'
import { RefreshCw, Sparkles } from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { usePlayerStore } from '../../store/playerStore.js'
import { useYoutubeStore } from '../../store/youtubeStore.js'
import { saveEchoMixTrackToEcho, toEchoMixPlayerTrack } from '../../utils/autoMix.js'
import { cn } from '../../utils/cn'
import { Button, Card, Skeleton } from '../ui'
import { EchoRecommendationCard } from './EchoRecommendationCard'

export const EchoMixSection = memo(function EchoMixSection({ onTrackAdded, onAddToPlaylist }) {
  const echoMix = useYoutubeStore((state) => state.echoMix)
  const echoMixSeeds = useYoutubeStore((state) => state.echoMixSeeds)
  const isLoading = useYoutubeStore((state) => state.isEchoMixLoading)
  const error = useYoutubeStore((state) => state.echoMixError)
  const fetchEchoMix = useYoutubeStore((state) => state.fetchEchoMix)

  const currentTrackId = usePlayerStore((state) => state.currentTrack?.id || state.currentTrack?._id)
  const currentYoutubeId = usePlayerStore((state) => state.currentTrack?.youtubeId || '')
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const playTrack = usePlayerStore((state) => state.play)
  const togglePlay = usePlayerStore((state) => state.togglePlay)

  const [savingId, setSavingId] = useState('')
  const toast = useToast()

  useEffect(() => {
    fetchEchoMix({ excludeYoutubeId: currentYoutubeId }).catch(() => {})
  }, [fetchEchoMix, currentYoutubeId])

  const filteredEchoMix = useMemo(
    () =>
      currentYoutubeId
        ? echoMix.filter((item) => item.youtubeId !== currentYoutubeId)
        : echoMix,
    [echoMix, currentYoutubeId],
  )

  const playerTracks = useMemo(
    () => filteredEchoMix.map(toEchoMixPlayerTrack).filter(Boolean),
    [filteredEchoMix],
  )

  const handleRefresh = () => {
    fetchEchoMix({ refresh: true, excludeYoutubeId: currentYoutubeId }).catch(() => {
      toast.error('Refresh failed', 'Could not refresh Echo Mix suggestions.')
    })
  }

  const handlePlay = (track) => {
    const id = track.id || track._id
    if (currentTrackId === id) {
      togglePlay()
      return
    }
    const idx = playerTracks.findIndex((item) => (item.id || item._id) === id)
    const upcoming = idx >= 0 ? playerTracks.slice(idx + 1) : playerTracks
    playTrack(track, upcoming)
  }

  const handleAddToEcho = async (item) => {
    const key = item.youtubeId
    if (!key || savingId) return
    setSavingId(key)
    try {
      await saveEchoMixTrackToEcho(item)
      toast.success('Added to Echo', `${item.title} saved to Community Links.`)
      onTrackAdded?.()
    } catch {
      toast.error('Add failed', 'Could not save song to Community Links.')
    } finally {
      setSavingId('')
    }
  }

  return (
    <section id="section-echo-mix" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-echo-primary" />
            <h2 className="text-lg font-bold tracking-tight text-echo-text">✨ Echo Mix</h2>
            <span className="rounded-full bg-echo-primary/15 px-2 py-0.5 text-[10px] font-semibold text-echo-primary">
              Personalized
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-echo-muted">
            {echoMixSeeds.length > 0
              ? `Tailored from ${echoMixSeeds.slice(0, 3).join(' · ')}`
              : 'Crafted from your recent plays, favorites, library & preferred artists'}
          </p>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={handleRefresh}
          disabled={isLoading}
          leftIcon={<RefreshCw className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')} />}
        >
          Refresh
        </Button>
      </div>

      {isLoading && echoMix.length === 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full hidden sm:block" />
          <Skeleton className="h-36 w-full hidden lg:block" />
        </div>
      ) : error && echoMix.length === 0 ? (
        <Card variant="glass" className="flex flex-col items-center justify-between gap-3 p-5 sm:flex-row">
          <p className="text-xs text-echo-muted">{error}</p>
          <Button size="sm" variant="secondary" onClick={handleRefresh}>
            Try again
          </Button>
        </Card>
      ) : echoMix.length === 0 ? null : (
        <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 echo-no-scrollbar sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-4">
          {filteredEchoMix.slice(0, 8).map((item, idx) => {
            const pTrack = playerTracks[idx]
            const pId = pTrack?.id || pTrack?._id
            return (
              <div
                key={`echomix-${item.youtubeId}`}
                className="w-[260px] shrink-0 snap-start sm:w-auto"
              >
                <EchoRecommendationCard
                  item={item}
                  playerTrack={pTrack}
                  isSelected={Boolean(pId && currentTrackId === pId)}
                  isPlaying={isPlaying}
                  isSaving={savingId === item.youtubeId}
                  onPlay={handlePlay}
                  onAddToEcho={handleAddToEcho}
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
