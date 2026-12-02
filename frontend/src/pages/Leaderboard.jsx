import { useEffect, useState } from 'react'
import { Trophy, Upload } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Avatar, Button, Card, ErrorMessage, PageHeader, Skeleton } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../hooks/useAuth'
import * as songService from '../services/songService.js'
import { cn } from '../utils/cn'

let leaderboardCache = null

export function Leaderboard() {
  const { user } = useAuth()
  const [uploaders, setUploaders] = useState(() => leaderboardCache || [])
  const [isLoading, setIsLoading] = useState(!leaderboardCache)
  const [error, setError] = useState(null)

  useEffect(() => {
    let active = true
    songService
      .getTopUploaders(50)
      .then((rows) => {
        if (active) {
          const nextRows = rows || []
          leaderboardCache = nextRows
          setUploaders(nextRows)
        }
      })
      .catch((err) => {
        if (active) {
          setError(err?.response?.data?.message || err?.message || 'Failed to load Top Uploaders.')
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  return (
    <section className="mx-auto max-w-3xl min-w-0 space-y-6">
      <PageHeader
        title="Top Contributors"
        description="Community uploaders ranked by Contributor Score (approved songs, metadata quality, listener saves, and plays) — never confused with original artists."
        actions={
          <Link to={ROUTES.UPLOAD}>
            <Button leftIcon={<Upload className="h-4 w-4" />}>Upload Song</Button>
          </Link>
        }
      />

      <ErrorMessage message={error} />

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : uploaders.length === 0 ? (
        <Card variant="glass" className="flex flex-col items-center justify-center py-14 text-center">
          <Trophy className="h-10 w-10 text-echo-muted" />
          <h2 className="mt-4 text-lg font-semibold text-echo-text">No contributors yet</h2>
          <p className="mt-1 max-w-sm text-sm text-echo-muted">
            Upload audio tracks with complete artist metadata to earn your Contributor Score and appear on Top Contributors.
          </p>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {uploaders.map((entry) => {
            const isSelf = user?.id && entry.userId === user.id
            const badges = Array.isArray(entry.badges) ? entry.badges : []
            const approvedCount = entry.approvedUploads ?? entry.songsUploaded ?? 0
            const savesCount = entry.songsSaved ?? entry.communityAdds ?? 0
            const score = entry.contributorScore ?? approvedCount * 20
            return (
              <Link key={entry.userId} to={`${ROUTES.UPLOADERS}/${entry.userId}`} className="block">
                <Card
                  variant="glass"
                  className={cn(
                    'flex items-center justify-between gap-4 p-4 transition-colors hover:border-echo-text/20',
                    isSelf && 'border-echo-primary/45 bg-echo-primary/10',
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums',
                        entry.rank === 1
                          ? 'bg-echo-primary/20 text-echo-primary'
                          : entry.rank === 2
                            ? 'bg-echo-secondary/20 text-echo-secondary'
                            : 'bg-echo-surface text-echo-muted',
                      )}
                    >
                      #{entry.rank}
                    </span>
                    <Avatar name={entry.name} src={entry.avatar} size="md" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-echo-text">
                        {entry.name}
                        {isSelf && (
                          <span className="ml-2 text-xs font-medium text-echo-primary">(You)</span>
                        )}
                      </p>
                      <p className="text-xs text-echo-muted">
                        {approvedCount} {approvedCount === 1 ? 'song' : 'songs'} · {savesCount}{' '}
                        {savesCount === 1 ? 'save' : 'saves'}
                        {entry.totalPlays > 0 ? ` · ${entry.totalPlays} plays` : ''}
                      </p>
                      {badges.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {badges.map((badge) => (
                            <span
                              key={badge.id}
                              className="inline-flex items-center gap-1 rounded-full bg-echo-surface/90 px-2 py-0.5 text-[10px] font-medium text-echo-text"
                            >
                              <span>{badge.icon}</span>
                              <span>{badge.label}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold tabular-nums text-echo-primary">
                      {score}
                    </p>
                    <p className="text-[11px] text-echo-muted">score</p>
                  </div>
                </Card>
              </Link>
            )
          })}
        </div>
      )}
    </section>
  )
}
