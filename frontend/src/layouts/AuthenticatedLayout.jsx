import { Suspense, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { LogOut, Menu, Moon, RefreshCw, Sun, X } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import { Avatar, Button, EchoLogo, Loader } from '../components/ui'
import { PlayerProvider } from '../components/player/PlayerProvider'
import { MOBILE_PRIMARY_NAV_ITEMS, NAV_ITEMS, ROUTES } from '../constants/routes'
import { useAuth } from '../hooks/useAuth'
import { usePlayerStore } from '../store/playerStore.js'
import { useThemeStore } from '../store/useThemeStore'
import { cn } from '../utils/cn'

function NavLinks({ items, onNavigate }) {
  return items.map((item) => {
    const Icon = item.icon
    return (
      <NavLink
        key={item.id}
        to={item.path}
        end={item.path === ROUTES.HOME}
        onClick={onNavigate}
        className={({ isActive }) =>
          cn(
            'flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
            isActive
              ? 'border border-echo-primary/30 bg-echo-primary/15 text-echo-text'
              : 'border border-transparent text-echo-muted hover:bg-[var(--echo-hover)] hover:text-echo-text',
          )
        }
      >
        {({ isActive }) => (
          <>
            <Icon className={cn('h-4 w-4', isActive ? 'text-echo-primary' : 'text-echo-muted')} />
            <span>{item.label}</span>
          </>
        )}
      </NavLink>
    )
  })
}

export function AuthenticatedLayout() {
  const { user, logout } = useAuth()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [pullDistance, setPullDistance] = useState(0)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const touchStartYRef = useRef(null)
  const hasActiveTrack = usePlayerStore((state) => Boolean(state.currentTrack))
  const isExpanded = usePlayerStore((state) => state.isExpanded)
  const mode = useThemeStore((state) => state.mode)
  const toggleMode = useThemeStore((state) => state.toggleMode)

  const handleTouchStart = (e) => {
    if (isExpanded || isRefreshing || window.scrollY > 2) {
      touchStartYRef.current = null
      return
    }
    touchStartYRef.current = e.touches?.[0]?.clientY ?? null
  }

  const handleTouchMove = (e) => {
    if (touchStartYRef.current === null || isExpanded || isRefreshing) return
    if (window.scrollY > 2) {
      touchStartYRef.current = null
      setPullDistance(0)
      return
    }
    const currentY = e.touches?.[0]?.clientY ?? touchStartYRef.current
    const delta = currentY - touchStartYRef.current
    if (delta > 12) {
      setPullDistance(Math.min(76, Math.round((delta - 12) * 0.5)))
    } else if (pullDistance > 0) {
      setPullDistance(0)
    }
  }

  const handleTouchEnd = () => {
    if (pullDistance >= 52 && !isRefreshing) {
      setIsRefreshing(true)
      setPullDistance(44)
      window.dispatchEvent(new CustomEvent('echo:refresh'))
      setTimeout(() => {
        setIsRefreshing(false)
        setPullDistance(0)
      }, 650)
    } else {
      setPullDistance(0)
    }
    touchStartYRef.current = null
  }

  return (
    <PlayerProvider>
      <div className="flex min-h-dvh w-full overflow-x-clip bg-echo-bg text-echo-text echo-glow">
      <aside
        aria-label="Desktop sidebar"
        className="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-64 md:flex-col md:overflow-y-auto md:border-r md:border-echo-border md:bg-echo-surface/75 md:backdrop-blur-xl"
      >
        <div className="flex h-16 items-center border-b border-echo-border px-6">
          <EchoLogo onClick={() => usePlayerStore.getState().setExpanded(false)} />
        </div>

        <nav className="flex-1 space-y-1 p-3">
          <NavLinks items={NAV_ITEMS} />
        </nav>

        <div className="border-t border-echo-border p-3">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--echo-hover)] px-3 py-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar name={user?.name || 'Echo User'} size="sm" />
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-echo-text">
                  {user?.name || 'Echo User'}
                </p>
                <p className="truncate text-[11px] text-echo-muted">{user?.email || ''}</p>
              </div>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleMode}
                aria-label={mode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                className="h-8 w-8"
              >
                {mode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={logout}
                aria-label="Sign out"
                className="h-8 w-8"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </aside>

      <AnimatePresence>
        {drawerOpen && (
          <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative z-10 flex h-full w-72 flex-col border-r border-echo-border bg-echo-bg p-4 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-echo-border pb-4">
                <EchoLogo
                  onClick={() => {
                    setDrawerOpen(false)
                    usePlayerStore.getState().setExpanded(false)
                  }}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close navigation menu"
                >
                  <X className="h-5 w-5" />
                </Button>
              </div>
              <nav className="mt-4 flex-1 space-y-1">
                <NavLinks items={NAV_ITEMS} onNavigate={() => setDrawerOpen(false)} />
              </nav>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col md:pl-64">
        <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between border-b border-echo-border bg-echo-bg/75 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-xl md:hidden">
          <div className="flex items-center gap-2.5">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <EchoLogo onClick={() => usePlayerStore.getState().setExpanded(false)} />
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleMode}
              aria-label={mode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="h-9 w-9"
            >
              {mode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Avatar name={user?.name || 'Echo User'} size="sm" />
            <Button
              variant="ghost"
              size="icon"
              onClick={logout}
              aria-label="Sign out"
              className="h-9 w-9"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </header>

        <main
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          className={cn(
            'min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8',
            hasActiveTrack ? 'pb-44 md:pb-32' : 'pb-24 md:pb-10',
          )}
        >
          {(pullDistance > 0 || isRefreshing) && (
            <div
              style={{ height: `${pullDistance}px` }}
              className="flex items-center justify-center overflow-hidden transition-[height] duration-150 md:hidden"
            >
              <div className="flex items-center gap-2 rounded-full border border-echo-border bg-echo-surface px-3 py-1 text-xs font-medium text-echo-muted shadow-sm">
                <RefreshCw
                  className={cn(
                    'h-3.5 w-3.5 text-echo-primary',
                    (isRefreshing || pullDistance >= 52) && 'animate-spin',
                  )}
                />
                <span>{isRefreshing ? 'Refreshing...' : 'Pull to refresh'}</span>
              </div>
            </div>
          )}
          <div className="mx-auto w-full min-w-0 max-w-6xl">
            <Suspense fallback={<Loader size="lg" label="Loading..." className="py-20" />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>

      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-3 bottom-[max(0.65rem,env(safe-area-inset-bottom))] z-[60] select-none touch-manipulation rounded-full border border-echo-border/80 bg-echo-surface/92 shadow-[0_14px_34px_rgba(0,0,0,0.2)] backdrop-blur-2xl dark:border-white/12 dark:bg-[#111218]/92 dark:shadow-[0_16px_38px_rgba(0,0,0,0.65)] md:hidden"
      >
        <div className="grid h-14 grid-cols-5 items-center gap-1 px-2">
          {MOBILE_PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.id}
                to={item.path}
                end={item.path === ROUTES.HOME}
                aria-label={item.label}
                title={item.label}
                onClick={() => usePlayerStore.getState().setExpanded(false)}
                className={({ isActive }) =>
                  cn(
                    'relative flex h-11 min-h-[44px] touch-manipulation items-center justify-center rounded-full transition-transform active:scale-90',
                    isActive ? 'text-white' : 'text-echo-muted hover:text-echo-text',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-1/2 top-1/2 h-10 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full bg-echo-primary shadow-[0_0_18px_rgba(124,58,237,0.55)] transition-all duration-200"
                      />
                    )}
                    <span className="pointer-events-none relative z-10 flex items-center justify-center transition-transform duration-200">
                      <Icon className={cn('h-5 w-5 transition-transform duration-200', isActive && 'scale-110 stroke-[2.3]')} />
                    </span>
                  </>
                )}
              </NavLink>
            )
          })}
        </div>
      </nav>
    </div>
    </PlayerProvider>
  )
}
