import { memo, useEffect } from 'react'
import { Calendar, Disc3, Play } from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { usePlayerStore } from '../../store/playerStore.js'
import { useYoutubeStore } from '../../store/youtubeStore.js'
import { toEchoMixPlayerTrack } from '../../utils/autoMix.js'
import { cn } from '../../utils/cn'
import { Skeleton } from '../ui'

export const DailyMixSection = memo(function DailyMixSection() {
  const dailyMixes = useYoutubeStore((state) => state.dailyMixes)
  const isLoading = useYoutubeStore((state) => state.isDailyMixesLoading)
  const fetchDailyMixes = useYoutubeStore((state) => state.fetchDailyMixes)
  const playTrack = usePlayerStore((state) => state.play)
  const toast = useToast()

  useEffect(() => {
    fetchDailyMixes().catch(() => {})
  }, [fetchDailyMixes])

  const handlePlayMix = (mix) => {
    const queue = (mix.tracks || []).map(toEchoMixPlayerTrack).filter(Boolean)
    if (queue.length === 0) return
    playTrack(queue[0], queue.slice(1))
    toast.success(`${mix.name} · ${mix.theme}`, `${queue.length} curated tracks queued.`)
  }

  if (!isLoading && dailyMixes.length === 0) return null

  return (
    <section id="section-daily-mixes" className="echo-virtual-section space-y-4">
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0 text-echo-secondary" />
            <h2 className="text-lg font-bold tracking-tight text-echo-text">Made For Today</h2>
            <span className="rounded-full bg-echo-secondary/15 px-2 py-0.5 text-[10px] font-semibold text-echo-secondary">
              Daily Mixes
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-echo-muted">
            Five themed mixes refreshed every day from Echo&apos;s discovery engine
          </p>
        </div>
      </div>

      {isLoading && dailyMixes.length === 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-44 w-full rounded-2xl hidden sm:block" />
          <Skeleton className="h-44 w-full rounded-2xl hidden lg:block" />
          <Skeleton className="h-44 w-full rounded-2xl hidden lg:block" />
        </div>
      ) : (
        <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 echo-no-scrollbar lg:grid lg:grid-cols-5 lg:overflow-visible">
          {dailyMixes.map((mix) => (
            <button
              key={mix.id}
              type="button"
              onClick={() => handlePlayMix(mix)}
              className={cn(
                'group relative flex h-44 w-[215px] shrink-0 snap-start touch-manipulation cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border bg-gradient-to-br p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl active:scale-[0.98] lg:w-auto',
                mix.accent || 'from-echo-primary/30 via-echo-surface to-echo-bg border-echo-border',
              )}
            >
              {mix.artwork && (
                <img
                  src={mix.artwork}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  decoding="async"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 transition-transform duration-500 group-hover:scale-105"
                />
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />

              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="rounded-full bg-black/50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-sm">
                  {mix.theme}
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-black shadow-lg transition-transform duration-200 group-hover:scale-105">
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                </span>
              </div>

              <div className="relative z-10 min-w-0">
                <div className="flex items-center gap-1.5">
                  <Disc3 className="h-3.5 w-3.5 shrink-0 text-white/80" />
                  <p className="truncate text-sm font-bold text-white">{mix.name}</p>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[11px] text-white/80">{mix.subtitle}</p>
                <p className="mt-1 text-[10px] font-medium text-white/60">
                  {mix.tracks?.length || 0} songs
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  )
})
