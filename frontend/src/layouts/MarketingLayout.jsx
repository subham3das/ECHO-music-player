import { Suspense, useState } from 'react'
import { Download, Menu, Moon, Sun, X } from 'lucide-react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { EchoLogo } from '../components/ui'
import { AuthSuspenseLoader } from '../components/ui/AuthSuspenseLoader'
import { ANDROID_APK_URL, GITHUB_REPO_URL } from '../constants/links'
import { ROUTES } from '../constants/routes'
import { useThemeStore } from '../store/useThemeStore'
import { cn } from '../utils/cn'

const CURRENT_YEAR = new Date().getFullYear()

const NAV_LINKS = [
  { label: 'Home', sectionId: 'home' },
  { label: 'Features', sectionId: 'features' },
  { label: 'Community', sectionId: 'community' },
  { label: 'Download', sectionId: 'download' },
  { label: 'FAQ', sectionId: 'faq' },
]

export function MarketingLayout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const mode = useThemeStore((state) => state.mode)
  const toggleMode = useThemeStore((state) => state.toggleMode)
  const location = useLocation()
  const navigate = useNavigate()

  const isLandingRoute = location.pathname === '/' || location.pathname === '/welcome'

  const handleSectionClick = (sectionId) => {
    setMobileMenuOpen(false)
    if (isLandingRoute) {
      const el = document.getElementById(sectionId)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' })
        return
      }
    }
    navigate(`/#${sectionId}`)
    setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 120)
  }

  const handleLogoClick = () => {
    setMobileMenuOpen(false)
    if (isLandingRoute) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-echo-bg text-echo-text">
      <header className="sticky top-0 z-40 border-b border-echo-border/80 bg-echo-bg/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <EchoLogo to={ROUTES.PUBLIC} className="shrink-0" onClick={handleLogoClick} />

          <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
            {NAV_LINKS.map((item) => (
              <button
                key={item.sectionId}
                type="button"
                onClick={() => handleSectionClick(item.sectionId)}
                className="cursor-pointer rounded-lg px-3.5 py-2 text-sm font-medium text-echo-muted transition-colors hover:bg-[var(--echo-hover)] hover:text-echo-text"
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="hidden items-center gap-2 lg:flex">
            <button
              type="button"
              onClick={toggleMode}
              aria-label={mode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-echo-border text-echo-muted transition-colors hover:bg-[var(--echo-hover)] hover:text-echo-text"
            >
              {mode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <Link
              to={ROUTES.LOGIN}
              className="rounded-lg px-3 py-2 text-sm font-medium text-echo-muted transition-colors hover:text-echo-text"
            >
              Login
            </Link>

            <Link
              to={ROUTES.HOME}
              className="rounded-lg border border-echo-border bg-echo-surface px-3.5 py-2 text-sm font-medium text-echo-text transition-colors hover:bg-[var(--echo-hover)]"
            >
              Open Web App
            </Link>

            <a
              href={ANDROID_APK_URL}
              download="echo.apk"
              className="inline-flex items-center gap-1.5 rounded-lg bg-echo-text px-3.5 py-2 text-sm font-semibold text-echo-bg transition-opacity hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download App</span>
            </a>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={toggleMode}
              aria-label={mode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-echo-border text-echo-muted"
            >
              {mode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-echo-border text-echo-text"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-echo-border bg-echo-bg px-4 py-4 lg:hidden">
            <nav className="flex flex-col gap-1">
              {NAV_LINKS.map((item) => (
                <button
                  key={item.sectionId}
                  type="button"
                  onClick={() => handleSectionClick(item.sectionId)}
                  className="cursor-pointer rounded-lg px-3 py-2.5 text-left text-sm font-medium text-echo-text hover:bg-[var(--echo-hover)]"
                >
                  {item.label}
                </button>
              ))}
            </nav>
            <div className="mt-4 flex flex-col gap-2 border-t border-echo-border pt-4">
              <div className="grid grid-cols-2 gap-2">
                <Link
                  to={ROUTES.LOGIN}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg border border-echo-border py-2.5 text-center text-sm font-medium text-echo-text"
                >
                  Login
                </Link>
                <Link
                  to={ROUTES.HOME}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg border border-echo-border bg-echo-surface py-2.5 text-center text-sm font-medium text-echo-text"
                >
                  Open Web App
                </Link>
              </div>
              <a
                href={ANDROID_APK_URL}
                download="echo.apk"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-echo-text py-2.5 text-sm font-semibold text-echo-bg"
              >
                <Download className="h-4 w-4" />
                <span>Download Android APK</span>
              </a>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Suspense fallback={<AuthSuspenseLoader />}>
          <Outlet />
        </Suspense>
      </main>

      <footer className="border-t border-echo-border/80 bg-echo-surface/35">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
            <div className="space-y-3">
              <EchoLogo to={ROUTES.PUBLIC} />
              <p className="max-w-xs text-sm leading-relaxed text-echo-muted">
                A personal music library and community discovery platform across web and Android. Built for ownership, clarity, and distraction-free listening.
              </p>
              <div className="flex items-center gap-3 pt-1 text-xs font-medium text-echo-muted">
                <a
                  href={GITHUB_REPO_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="transition-colors hover:text-echo-text"
                >
                  GitHub
                </a>
                <span aria-hidden="true">·</span>
                <Link to="/contact" className="transition-colors hover:text-echo-text">
                  Contact
                </Link>
                <span aria-hidden="true">·</span>
                <Link to="/about" className="transition-colors hover:text-echo-text">
                  About
                </Link>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-echo-text">Product</p>
              <ul className="space-y-2 text-sm text-echo-muted">
                {NAV_LINKS.map((item) => (
                  <li key={`f-${item.sectionId}`}>
                    <button
                      type="button"
                      onClick={() => handleSectionClick(item.sectionId)}
                      className="cursor-pointer transition-colors hover:text-echo-text"
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
                <li>
                  <Link to={ROUTES.HOME} className="transition-colors hover:text-echo-text">
                    Open Web App
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-echo-text">Company</p>
              <ul className="space-y-2 text-sm text-echo-muted">
                <li>
                  <Link to="/about" className="transition-colors hover:text-echo-text">
                    About Echo
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="transition-colors hover:text-echo-text">
                    Contact
                  </Link>
                </li>
                <li>
                  <Link to="/guidelines" className="transition-colors hover:text-echo-text">
                    Community Guidelines
                  </Link>
                </li>
                <li>
                  <a
                    href={GITHUB_REPO_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-echo-text"
                  >
                    Source Repository
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-echo-text">Legal</p>
              <ul className="space-y-2 text-sm text-echo-muted">
                <li>
                  <Link to="/privacy" className="transition-colors hover:text-echo-text">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="transition-colors hover:text-echo-text">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link to="/cookies" className="transition-colors hover:text-echo-text">
                    Cookie Policy
                  </Link>
                </li>
                <li>
                  <Link to="/dmca" className="transition-colors hover:text-echo-text">
                    DMCA / Copyright
                  </Link>
                </li>
                <li>
                  <Link to="/licenses" className="transition-colors hover:text-echo-text">
                    Open Source Licenses
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div
            className={cn(
              'mt-12 flex flex-col items-start justify-between gap-4 border-t border-echo-border/80 pt-6 text-xs text-echo-muted sm:flex-row sm:items-center',
            )}
          >
            <p>© {CURRENT_YEAR} Echo. Built by Subham Das and the Echo community.</p>
            <div className="flex flex-wrap items-center gap-4">
              <Link to="/privacy" className="hover:text-echo-text">
                Privacy
              </Link>
              <Link to="/terms" className="hover:text-echo-text">
                Terms
              </Link>
              <Link to="/dmca" className="hover:text-echo-text">
                DMCA
              </Link>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="hover:text-echo-text"
              >
                GitHub
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}
