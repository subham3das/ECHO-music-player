import { memo, useState } from 'react'
import { Dices, Link2, ListMusic, ListPlus, Loader2, Upload } from 'lucide-react'
import { Link } from 'react-router-dom'
import { MOOD_MIX_CARDS } from '../../constants/moods.js'
import { ROUTES } from '../../constants/routes'
import { useToast } from '../../hooks/useToast'
import * as youtubeService from '../../services/youtubeService.js'
import { usePlayerStore } from '../../store/playerStore.js'
import { toEchoMixPlayerTrack } from '../../utils/autoMix.js'
import { cn } from '../../utils/cn'

export const MoodAndSurpriseSection = memo(function MoodAndSurpriseSection({
  onOpenShareYoutube,
  onOpenCreatePlaylist,
  onOpenImportPlaylist,
}) {
  const playTrack = usePlayerStore((state) => state.play)
  const toast = useToast()
  const [activeLoadingId, setActiveLoadingId] = useState('')

  const startRadioQueue = async ({ id, label, params }) => {
    if (activeLoadingId) return
    setActiveLoadingId(id)
    try {
      const data = await youtubeService.getEchoMix({ ...params, limit: 14 })
      const tracks = (data?.tracks || []).map(toEchoMixPlayerTrack).filter(Boolean)
      if (tracks.length === 0) {
        toast.info('No tracks found', `Could not find tracks for ${label} right now.`)
        return
      }
      playTrack(tracks[0], tracks.slice(1))
      toast.success(`${label} started`, `${tracks.length} tracks queued in your player.`)
    } catch {
      toast.error('Radio failed', `Unable to generate ${label} queue.`)
    } finally {
      setActiveLoadingId('')
    }
  }

  return (
    <div id="section-moods" className="echo-virtual-section space-y-10">
      <div className="relative overflow-hidden rounded-3xl border border-echo-primary/35 bg-gradient-to-r from-echo-primary/30 via-echo-secondary/20 to-echo-highlight/20 p-5 shadow-xl sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-echo-text backdrop-blur-sm">
              <Dices className="h-3.5 w-3.5 text-echo-secondary" />
              Instant Discovery Radio
            </p>
            <h2 className="font-display text-xl font-bold tracking-tight text-echo-text sm:text-2xl">
              Not sure what to play next?
            </h2>
            <p className="text-xs text-echo-muted sm:text-sm">
              Launch a fresh dynamic queue tailored from your taste &amp; community hits.
            </p>
          </div>

          <button
            type="button"
            disabled={Boolean(activeLoadingId)}
            onClick={() =>
              startRadioQueue({
                id: 'surprise',
                label: 'Surprise Me Radio',
                params: { mode: 'surprise', refresh: '1' },
              })
            }
            className="flex min-h-[50px] shrink-0 cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[var(--echo-player-cta-bg)] px-6 py-3 text-sm font-bold text-[var(--echo-player-cta-text)] shadow-lg transition-all hover:scale-[1.02] active:scale-95 disabled:opacity-60"
          >
            {activeLoadingId === 'surprise' ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Dices className="h-5 w-5" />
            )}
            <span>{activeLoadingId === 'surprise' ? 'Building Radio...' : '🎲 Surprise Me'}</span>
          </button>
        </div>
      </div>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-echo-text">Mood Mixes</h2>
            <p className="text-xs text-echo-muted">Tap any vibe to generate an instant music queue</p>
          </div>
        </div>

        <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 echo-no-scrollbar sm:grid sm:grid-cols-3 sm:overflow-visible lg:grid-cols-4">
          {MOOD_MIX_CARDS.map((mood) => {
            const isBusy = activeLoadingId === mood.id
            return (
              <button
                key={mood.id}
                type="button"
                disabled={Boolean(activeLoadingId)}
                onClick={() =>
                  startRadioQueue({
                    id: mood.id,
                    label: `${mood.emoji} ${mood.label} Mix`,
                    params: { mood: mood.id },
                  })
                }
                className={cn(
                  'group relative flex w-[168px] shrink-0 snap-start cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border bg-gradient-to-br p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg active:scale-95 disabled:opacity-70 sm:w-auto',
                  mood.gradient,
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-2xl">{mood.emoji}</span>
                  {isBusy && <Loader2 className="h-4 w-4 animate-spin text-echo-text" />}
                </div>
                <div className="mt-5">
                  <p className="text-sm font-bold text-echo-text">{mood.label}</p>
                  <p className="mt-0.5 line-clamp-1 text-[11px] text-echo-muted">{mood.subtitle}</p>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-bold tracking-tight text-echo-text">Quick Actions</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Link
            to={ROUTES.UPLOAD}
            className="flex items-center gap-3 rounded-2xl echo-glass p-4 transition-all hover:border-echo-primary/40 hover:bg-echo-surface-elevated/60 active:scale-[0.98]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-echo-primary/20 text-echo-primary">
              <Upload className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-echo-text">Upload Song</p>
              <p className="truncate text-[11px] text-echo-muted">Add MP3 / FLAC</p>
            </div>
          </Link>

          <button
            type="button"
            onClick={onOpenShareYoutube}
            className="flex cursor-pointer items-center gap-3 rounded-2xl echo-glass p-4 text-left transition-all hover:border-echo-highlight/40 hover:bg-echo-surface-elevated/60 active:scale-[0.98]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-echo-highlight/20 text-echo-highlight">
              <Link2 className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-echo-text">Share YouTube</p>
              <p className="truncate text-[11px] text-echo-muted">Community Link</p>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenCreatePlaylist}
            className="flex cursor-pointer items-center gap-3 rounded-2xl echo-glass p-4 text-left transition-all hover:border-echo-secondary/40 hover:bg-echo-surface-elevated/60 active:scale-[0.98]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-echo-secondary/20 text-echo-secondary">
              <ListPlus className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-echo-text">Create Playlist</p>
              <p className="truncate text-[11px] text-echo-muted">Organize mixes</p>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenImportPlaylist}
            className="flex cursor-pointer items-center gap-3 rounded-2xl echo-glass p-4 text-left transition-all hover:border-echo-primary/40 hover:bg-echo-surface-elevated/60 active:scale-[0.98]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-echo-primary/20 text-echo-primary">
              <ListMusic className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-echo-text">Import Playlist</p>
              <p className="truncate text-[11px] text-echo-muted">YouTube Playlist URL</p>
            </div>
          </button>
        </div>
      </section>
    </div>
  )
})
