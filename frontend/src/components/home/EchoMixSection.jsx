import { memo, useEffect, useMemo, useState } from 'react'
import { Check, Music2, Pause, Play, Plus, RefreshCw, Sparkles } from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { usePlayerStore } from '../../store/playerStore.js'
import { useYoutubeStore } from '../../store/youtubeStore.js'
import { saveEchoMixTrackToEcho, toEchoMixPlayerTrack } from '../../utils/autoMix.js'
import { cn } from '../../utils/cn'
import { formatDuration } from '../../utils/format'
import { FavoriteButton } from '../common/FavoriteButton'
import { Button, Card, Skeleton } from '../ui'

const EchoMixCard = memo(function EchoMixCard({
  item,
  playerTrack,
  isSelected,
  isPlaying,
  isSaving,
  onPlay,
  onAddToEcho,
}) {
  const isSaved = Boolean(item.alreadyExists || item.existingSong)

  return (
    <Card
      variant="glass"
      className={cn(
        'flex flex-col justify-between gap-3 p-3.5 transition-all duration-200 hover:border-echo-text/20',
        isSelected && 'border-echo-primary/50 bg-echo-primary/10',
      )}
    >
      <div className="flex items-start gap-3">
        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-echo-border bg-echo-surface-elevated">
          {item.thumbnail ? (
            <img
              src={item.thumbnail}
              alt={item.title}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-echo-muted">
              <Music2 className="h-5 w-5" />
            </div>
          )}
          {item.duration > 0 && (
            <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 py-0.5 text-[10px] font-medium tabular-nums text-white">
              {formatDuration(item.duration)}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex shrink-0 items-center rounded bg-echo-highlight/15 px-1.5 py-0.5 text-[10px] font-medium text-echo-highlight">
              ▶ YouTube
            </span>
            {isSaved && (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-medium text-echo-secondary">
                <Check className="h-3 w-3" />
                In Echo
              </span>
            )}
          </div>
          <h3
            className={cn(
              'mt-1 truncate text-sm font-semibold',
              isSelected ? 'text-echo-primary' : 'text-echo-text',
            )}
            title={item.title}
          >
            {item.title}
          </h3>
          <p className="truncate text-xs text-echo-muted">
            {item.artist || item.channel || 'YouTube'}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-echo-border pt-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <Button
            size="sm"
            variant={isSelected ? 'primary' : 'secondary'}
            onClick={() => onPlay(playerTrack)}
            leftIcon={
              isSelected && isPlaying ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="ml-0.5 h-3.5 w-3.5" />
              )
            }
          >
            {isSelected && isPlaying ? 'Pause' : 'Play'}
          </Button>

          {!isSaved && (
            <Button
              size="sm"
              variant="outline"
              isLoading={isSaving}
              onClick={() => onAddToEcho(item)}
              leftIcon={<Plus className="h-3.5 w-3.5" />}
            >
              Add to Echo
            </Button>
          )}
        </div>

        <FavoriteButton track={playerTrack} size="sm" />
      </div>
    </Card>
  )
})

export function EchoMixSection({ onTrackAdded }) {
  const echoMix = useYoutubeStore((state) => state.echoMix)
  const echoMixSeeds = useYoutubeStore((state) => state.echoMixSeeds)
  const isLoading = useYoutubeStore((state) => state.isEchoMixLoading)
  const error = useYoutubeStore((state) => state.echoMixError)
  const fetchEchoMix = useYoutubeStore((state) => state.fetchEchoMix)

  const currentTrackId = usePlayerStore((state) => state.currentTrack?.id || state.currentTrack?._id)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const playTrack = usePlayerStore((state) => state.play)
  const togglePlay = usePlayerStore((state) => state.togglePlay)

  const [savingId, setSavingId] = useState('')
  const toast = useToast()

  useEffect(() => {
    fetchEchoMix().catch(() => {})
  }, [fetchEchoMix])

  const playerTracks = useMemo(
    () => echoMix.map(toEchoMixPlayerTrack).filter(Boolean),
    [echoMix],
  )

  const handleRefresh = () => {
    fetchEchoMix({ refresh: true }).catch(() => {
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-echo-primary" />
            <h2 className="text-lg font-semibold text-echo-text">✨ Echo Mix</h2>
            <span className="rounded-full bg-echo-primary/15 px-2 py-0.5 text-[10px] font-semibold text-echo-primary">
              Auto Discovery
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-echo-muted">
            {echoMixSeeds.length > 0
              ? `Tailored from ${echoMixSeeds.slice(0, 2).join(' · ')}`
              : 'Personalized YouTube picks seeded from your listening activity'}
          </p>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={handleRefresh}
          disabled={isLoading}
          leftIcon={<RefreshCw className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')} />}
        >
          Refresh Mix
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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {echoMix.slice(0, 8).map((item, idx) => {
            const pTrack = playerTracks[idx]
            const pId = pTrack?.id || pTrack?._id
            return (
              <EchoMixCard
                key={`echomix-${item.youtubeId}`}
                item={item}
                playerTrack={pTrack}
                isSelected={Boolean(pId && currentTrackId === pId)}
                isPlaying={isPlaying}
                isSaving={savingId === item.youtubeId}
                onPlay={handlePlay}
                onAddToEcho={handleAddToEcho}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}
