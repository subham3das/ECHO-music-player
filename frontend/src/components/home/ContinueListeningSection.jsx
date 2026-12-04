import { memo } from 'react'
import { History, Pause, Play } from 'lucide-react'
import { cn } from '../../utils/cn'
import { formatDuration } from '../../utils/format'
import { isExternalTrack } from '../../utils/trackSource.js'
import { FavoriteButton } from '../common/FavoriteButton'
import { LibraryButton } from '../common/LibraryButton'
import { TrackCover } from '../common/TrackCover'

export const ContinueListeningSection = memo(function ContinueListeningSection({
  tracks = [],
  currentTrackId,
  isPlaying,
  onResumePlay,
}) {
  if (!tracks || tracks.length === 0) return null

  return (
    <section id="section-continue" className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-echo-primary" />
          <h2 className="text-lg font-bold tracking-tight text-echo-text">Continue Listening</h2>
        </div>
        <span className="text-xs text-echo-muted">Tap to resume where you paused</span>
      </div>

      <div className="flex snap-x snap-mandatory gap-3.5 overflow-x-auto pb-2 echo-no-scrollbar">
        {tracks.slice(0, 10).map((track) => {
          const id = track.id || track._id
          const isSelected = currentTrackId === id
          const showPause = isSelected && isPlaying
          const isYoutube = isExternalTrack(track)
          const resumeSec = Math.max(0, Number(track.resumePositionSec) || 0)
          const duration = Math.max(0, Number(track.duration) || 0)
          const pct =
            duration > 0 && resumeSec > 0
              ? Math.min(100, Math.max(4, Math.round((resumeSec / duration) * 100)))
              : 0

          return (
            <article
              key={`continue-${id}`}
              onClick={() => onResumePlay(track, tracks)}
              className={cn(
                'group relative w-[250px] shrink-0 snap-start cursor-pointer overflow-hidden rounded-2xl echo-glass p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-echo-text/25 active:scale-[0.985] sm:w-[270px]',
                isSelected && 'border-echo-primary/55 bg-echo-primary/12 shadow-[0_8px_28px_rgba(124,58,237,0.16)]',
              )}
            >
              <div className="flex items-center gap-3">
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-echo-border">
                  <TrackCover track={track} iconClassName="h-5 w-5" />
                  <div
                    className={cn(
                      'absolute inset-0 flex items-center justify-center bg-black/45 transition-opacity',
                      isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
                    )}
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-black shadow-md">
                      {showPause ? (
                        <Pause className="h-3.5 w-3.5 fill-current" />
                      ) : (
                        <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                      )}
                    </span>
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <span
                    className={cn(
                      'inline-block rounded-full px-1.5 py-0.5 text-[9px] font-semibold',
                      isYoutube
                        ? 'bg-echo-highlight/15 text-echo-highlight'
                        : 'bg-echo-secondary/15 text-echo-secondary',
                    )}
                  >
                    {isYoutube ? '▶ YouTube' : '🎵 Echo'}
                  </span>
                  <h3 className="mt-0.5 truncate text-sm font-semibold text-echo-text">
                    {track.title}
                  </h3>
                  <p className="truncate text-xs text-echo-muted">
                    {track.artist || track.channel || 'Unknown Artist'}
                  </p>
                </div>

                <div className="flex shrink-0 flex-col items-center gap-0.5">
                  <FavoriteButton track={track} size="sm" />
                  <LibraryButton track={track} size="sm" />
                </div>
              </div>

              <div className="mt-3 space-y-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--echo-wave-idle)]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-echo-primary to-echo-secondary transition-[width] duration-300"
                    style={{ width: `${pct || 8}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-medium tabular-nums text-echo-muted">
                  <span>
                    {resumeSec > 2 ? `Resume at ${formatDuration(resumeSec)}` : 'Played recently'}
                  </span>
                  {duration > 0 && <span>{formatDuration(duration)}</span>}
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
})
