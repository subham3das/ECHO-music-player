import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, Search, Settings, Sparkles, TrendingUp, Users, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { cn } from '../../utils/cn'
import { Avatar } from '../ui'

const QUICK_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'continue', label: 'Continue', targetId: 'section-continue' },
  { id: 'echo-mix', label: 'Echo Mix', targetId: 'section-echo-mix' },
  { id: 'daily', label: 'Daily Mixes', targetId: 'section-daily-mixes' },
  { id: 'trending', label: 'Trending', targetId: 'section-trending' },
  { id: 'community', label: 'Community', targetId: 'section-community' },
  { id: 'moods', label: 'Moods', targetId: 'section-moods' },
]

function getTimeGreeting(date = new Date()) {
  const hour = date.getHours()
  if (hour < 12) return 'Good Morning'
  if (hour < 17) return 'Good Afternoon'
  return 'Good Evening'
}

export function HomeHeader({
  user,
  feed,
  searchOpen,
  onToggleSearch,
  activeChip = 'all',
  onSelectChip,
}) {
  const [notifOpen, setNotifOpen] = useState(false)
  const notifRef = useRef(null)
  const greeting = getTimeGreeting()

  useEffect(() => {
    if (!notifOpen) return undefined
    const onOutside = (e) => {
      if (!notifRef.current?.contains(e.target)) setNotifOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [notifOpen])

  const notifItems = [
    feed?.mostPlayedSpotlight
      ? {
          id: 'spot',
          icon: TrendingUp,
          title: `#1 on Echo: ${feed.mostPlayedSpotlight.title}`,
          subtitle: `${feed.mostPlayedSpotlight.playCount || 0} plays · ${feed.mostPlayedSpotlight.artist || 'Echo Artist'}`,
          to: `${ROUTES.SONG_DETAIL}/${feed.mostPlayedSpotlight.id || feed.mostPlayedSpotlight._id}`,
        }
      : null,
    feed?.recentlyShared?.[0]
      ? {
          id: 'yt',
          icon: Sparkles,
          title: `New YouTube pick: ${feed.recentlyShared[0].title}`,
          subtitle: feed.recentlyShared[0].sharedBy?.name
            ? `Shared by ${feed.recentlyShared[0].sharedBy.name}`
            : 'Added to Community Links',
          to: ROUTES.YOUTUBE,
        }
      : null,
    feed?.earlyContributors?.[0]
      ? {
          id: 'contrib',
          icon: Users,
          title: `Top Contributor: ${feed.earlyContributors[0].name}`,
          subtitle: `${feed.earlyContributors[0].approvedUploads ?? feed.earlyContributors[0].songsUploaded ?? 0} uploads shared`,
          to: `${ROUTES.UPLOADERS}/${feed.earlyContributors[0].userId}`,
        }
      : null,
  ].filter(Boolean)

  const handleChipClick = (chip) => {
    onSelectChip?.(chip.id)
    if (chip.targetId) {
      document.getElementById(chip.targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <header className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Link
          to={ROUTES.SETTINGS}
          className="group flex min-w-0 items-center gap-3 rounded-2xl pr-2 transition-opacity hover:opacity-90"
        >
          <div className="rounded-full bg-gradient-to-tr from-echo-primary via-echo-secondary to-echo-highlight p-[2px] shadow-md shadow-echo-primary/25">
            <div className="rounded-full bg-echo-bg p-[1.5px]">
              <Avatar name={user?.name || 'Echo Listener'} src={user?.avatar} size="md" />
            </div>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium tracking-wide text-echo-muted">{greeting},</p>
            <h1 className="truncate font-display text-xl font-bold tracking-tight text-echo-text sm:text-2xl">
              {user?.name || 'Listener'}
            </h1>
          </div>
        </Link>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onToggleSearch}
            aria-label={searchOpen ? 'Close search' : 'Search music'}
            aria-expanded={searchOpen}
            className={cn(
              'flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border backdrop-blur-md transition-all active:scale-90',
              searchOpen
                ? 'border-echo-primary bg-echo-primary text-white shadow-lg shadow-echo-primary/30'
                : 'border-echo-border bg-echo-surface/75 text-echo-text hover:bg-[var(--echo-hover)]',
            )}
          >
            {searchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
          </button>

          <div ref={notifRef} className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="Notifications"
              aria-expanded={notifOpen}
              className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-echo-border bg-echo-surface/75 text-echo-text backdrop-blur-md transition-all hover:bg-[var(--echo-hover)] active:scale-90"
            >
              <Bell className="h-4 w-4" />
              {notifItems.length > 0 && (
                <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-echo-highlight ring-2 ring-echo-bg" />
              )}
            </button>

            <AnimatePresence>
              {notifOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  transition={{ duration: 0.14 }}
                  className="absolute right-0 z-50 mt-2 w-72 rounded-2xl border border-echo-border bg-echo-surface/95 p-3 shadow-2xl shadow-black/25 backdrop-blur-xl sm:w-80"
                >
                  <div className="mb-2 flex items-center justify-between px-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-echo-muted">
                      Echo Activity
                    </span>
                    <span className="rounded-full bg-echo-primary/15 px-2 py-0.5 text-[10px] font-semibold text-echo-primary">
                      Live
                    </span>
                  </div>
                  {notifItems.length === 0 ? (
                    <p className="px-2 py-4 text-center text-xs text-echo-muted">
                      Play a track or share music to see updates here.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {notifItems.map((item) => {
                        const Icon = item.icon
                        return (
                          <Link
                            key={item.id}
                            to={item.to}
                            onClick={() => setNotifOpen(false)}
                            className="flex items-start gap-2.5 rounded-xl p-2 transition-colors hover:bg-[var(--echo-hover)]"
                          >
                            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-echo-primary/15 text-echo-primary">
                              <Icon className="h-3.5 w-3.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-echo-text">
                                {item.title}
                              </p>
                              <p className="truncate text-[11px] text-echo-muted">
                                {item.subtitle}
                              </p>
                            </div>
                          </Link>
                        )
                      })}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <Link
            to={ROUTES.SETTINGS}
            aria-label="Settings"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-echo-border bg-echo-surface/75 text-echo-text backdrop-blur-md transition-all hover:bg-[var(--echo-hover)] active:scale-90"
          >
            <Settings className="h-4 w-4" />
          </Link>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1 echo-no-scrollbar">
        {QUICK_FILTERS.map((chip) => {
          const isActive = activeChip === chip.id
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => handleChipClick(chip)}
              className={cn(
                'shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-95',
                isActive
                  ? 'bg-echo-primary text-white shadow-[0_4px_16px_rgba(124,58,237,0.38)]'
                  : 'border border-echo-border bg-echo-surface/65 text-echo-muted hover:text-echo-text',
              )}
            >
              {chip.label}
            </button>
          )
        })}
      </div>
    </header>
  )
}
