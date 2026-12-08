import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  CloudUpload,
  Compass,
  Disc3,
  Download,
  ExternalLink,
  Globe,
  Headphones,
  Heart,
  Layers,
  Library,
  ListMusic,
  Monitor,
  Radio,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trophy,
  Upload,
  Video,
  WifiOff,
  X,
  Zap,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { PublicSiteShell } from '../../components/marketing/PublicSiteShell'
import { ANDROID_APK_URL, GITHUB_REPO_URL } from '../../constants/links'
import { ROUTES } from '../../constants/routes'
import { cn } from '../../utils/cn'

const PREVIEW_SCREENS = [
  {
    id: 'desktop-player',
    label: 'Desktop Player',
    src: '/screenshots/desktop-player.webp',
    alt: 'Echo 3-panel Desktop Living Player with album artwork, centered playback controls, and drag-reorder queue',
    caption: '3-panel Desktop Player with Living Artwork stage, Queue reordering, Lyrics slot, and Similar Songs.',
    isPortrait: false,
  },
  {
    id: 'home',
    label: 'Home Dashboard',
    src: '/screenshots/home-dashboard.webp',
    alt: 'Echo Home dashboard showing Continue Listening, Echo Mix recommendations, Daily Mixes, and floating mini player',
    caption: 'Unified Home dashboard with resume-playback cards, Echo Mix, and bottom-right floating mini player.',
    isPortrait: false,
  },
  {
    id: 'library',
    label: 'Library',
    src: '/screenshots/library-view.webp',
    alt: 'Echo personal Library splitting Echo uploaded audio tracks and YouTube Songs',
    caption: 'Personal collection separating Echo Uploaded Songs and YouTube Songs with instant sort and search.',
    isPortrait: false,
  },
  {
    id: 'community',
    label: 'Community',
    src: '/screenshots/community-links.webp',
    alt: 'Echo Community Browse view with uploaded audio cards and attribution badges',
    caption: 'Browse community uploads with play counts, durations, contributor attribution, and one-tap library save.',
    isPortrait: false,
  },
  {
    id: 'mobile-player',
    label: 'Mobile Player',
    src: '/screenshots/mobile-player.jpg',
    alt: 'Echo Android Mobile Living Player playing a YouTube Community Link',
    caption: 'Android Living Player with adaptive artwork lighting, sleep timer, and isolated queue drawer.',
    isPortrait: true,
  },
]

const FEATURES = [
  {
    icon: Library,
    title: 'Your Personal Library',
    description: 'Organize Echo uploaded audio and saved YouTube picks side by side in separate tabs with search, sort, and isolated queues.',
    screenshot: '/screenshots/library-view.webp',
  },
  {
    icon: CloudUpload,
    title: 'Upload Your Own Songs',
    description: 'Upload MP3, WAV, FLAC, or M4A tracks up to 100 MB with automatic ID3 tag extraction and editable cover art.',
    screenshot: '/screenshots/community-links.webp',
  },
  {
    icon: Video,
    title: 'YouTube Community Links',
    description: 'Search or share YouTube tracks directly inside Echo. Plays cleanly in-app without mixing into your personal audio queue.',
  },
  {
    icon: Sparkles,
    title: 'Echo Mix & Daily Mixes',
    description: 'Multi-signal recommendations built from your listening history, favorites, library, preferred artists, and community picks.',
  },
  {
    icon: ListMusic,
    title: 'Playlists & Drag Queues',
    description: 'Create custom playlists, reorder upcoming songs on desktop with drag-and-drop, and jump directly to any queued track.',
  },
  {
    icon: Heart,
    title: 'Favorites & Continue Listening',
    description: 'Instant optimistic favoriting and automatic playback position resume across sessions.',
  },
  {
    icon: Headphones,
    title: 'Background Playback & Sleep Timer',
    description: 'Native Android foreground playback service with lockscreen controls, volume fade-out sleep timer, and Bluetooth support.',
  },
  {
    icon: Zap,
    title: 'Fast Range Streaming',
    description: 'Progressive HTTP 206 byte-range audio streaming backed by private Backblaze B2 storage and short-lived stream tokens.',
  },
  {
    icon: WifiOff,
    title: 'Offline Ready (Planned)',
    description: 'App shell caching is already live via PWA service workers, with full offline song downloads planned for future releases.',
    badge: 'Future',
  },
]

const FAQS = [
  {
    q: 'What is Echo?',
    a: 'Echo is a music platform built around user-owned audio uploads and community discovery. You can upload your own audio files, build playlists, save favorites, and discover songs shared by other listeners across web and Android.',
  },
  {
    q: 'How does Community Links work?',
    a: 'Community Links lets listeners search or share YouTube music links with attribution badges. Links appear inside Echo and play strictly through the official in-app YouTube player with their own separate queue.',
  },
  {
    q: 'Can I upload my own music?',
    a: 'Yes. Echo supports MP3, WAV, FLAC, and M4A uploads with automatic metadata parsing, custom cover artwork, and private cloud object storage.',
  },
  {
    q: 'Does Echo download YouTube audio?',
    a: 'No. Echo never downloads, strips, or caches YouTube audio streams. All YouTube tracks stream exclusively in the foreground using YouTube’s official embed player.',
  },
  {
    q: 'Can I use Echo on Android?',
    a: 'Yes. You can download the official Echo Android APK directly from this page for background playback, media notification controls, Sleep Timer, and device file uploads.',
  },
  {
    q: 'Is my uploaded music private?',
    a: 'Your personal library, playlists, favorites, and listening history belong to your account. Uploaded tracks stream through per-user signed JWT tokens, and community library publishing uses explicit metadata quality checks.',
  },
  {
    q: 'Can I create playlists?',
    a: 'Yes. You can create unlimited playlists, add tracks from anywhere in the player or library, reorder your playback queue, and manage songs cleanly across devices.',
  },
]

const FADE_UP = {
  initial: { opacity: 0, y: 14 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.15 },
  transition: { duration: 0.4, ease: 'easeOut' },
}

export function LandingPage() {
  const [selectedPreview, setSelectedPreview] = useState(PREVIEW_SCREENS[0].id)
  const [openFaqIdx, setOpenFaqIdx] = useState(0)
  const [lightboxItem, setLightboxItem] = useState(null)

  useEffect(() => {
    if (!window.location.hash) {
      window.scrollTo(0, 0)
    }
  }, [])

  const activePreview =
    PREVIEW_SCREENS.find((item) => item.id === selectedPreview) || PREVIEW_SCREENS[0]

  return (
    <PublicSiteShell>
      {/* HERO SECTION */}
      <section
        id="home"
        className="relative overflow-hidden border-b border-echo-border/70 px-4 pt-16 pb-20 sm:px-6 lg:px-8 lg:pt-24 lg:pb-28"
      >
        <div className="mx-auto max-w-6xl">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="mx-auto max-w-3xl text-center"
          >
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-echo-border bg-echo-surface/70 px-3.5 py-1 text-xs font-medium text-echo-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>Available on Web &amp; Android</span>
            </div>

            <h1 className="font-display text-4xl font-bold tracking-tight text-echo-text sm:text-5xl lg:text-6xl">
              Music, Built by the Community.
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-echo-muted sm:text-lg">
              Discover, upload and organize music in one place. Build your own library, explore community recommendations and enjoy a modern music experience across web and Android.
            </p>

            <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
              <Link
                to={ROUTES.HOME}
                className="inline-flex items-center gap-2 rounded-xl bg-echo-text px-5 py-3 text-sm font-semibold text-echo-bg transition-opacity hover:opacity-90"
              >
                <span>Open Web App</span>
                <ArrowRight className="h-4 w-4" />
              </Link>

              <a
                href={ANDROID_APK_URL}
                download="echo.apk"
                className="inline-flex items-center gap-2 rounded-xl border border-echo-border bg-echo-surface px-5 py-3 text-sm font-semibold text-echo-text transition-colors hover:bg-[var(--echo-hover)]"
              >
                <Download className="h-4 w-4" />
                <span>Download Android</span>
              </a>

              <a
                href="#features"
                className="inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-echo-muted transition-colors hover:text-echo-text"
              >
                <span>View Features</span>
              </a>
            </div>
          </motion.div>

          {/* Real Interactive Product Preview */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1, ease: 'easeOut' }}
            className="mt-14"
          >
            <div className="mb-4 flex flex-wrap items-center justify-center gap-1.5">
              {PREVIEW_SCREENS.map((tab) => {
                const isSelected = tab.id === activePreview.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedPreview(tab.id)}
                    className={cn(
                      'cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors',
                      isSelected
                        ? 'border-echo-text bg-echo-text text-echo-bg'
                        : 'border-echo-border bg-echo-surface/60 text-echo-muted hover:text-echo-text',
                    )}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>

            <div className="mx-auto max-w-5xl overflow-hidden rounded-2xl border border-echo-border bg-[#0c0c10] shadow-2xl shadow-black/35">
              <div className="flex items-center justify-between border-b border-white/10 bg-[#121218] px-4 py-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                  <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                  <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                </div>
                <span className="text-[11px] font-medium text-zinc-400">
                  echo.app · {activePreview.label}
                </span>
                <span className="w-10" aria-hidden="true" />
              </div>

              <div className="relative flex min-h-[280px] items-center justify-center bg-[#09090b] p-2 sm:min-h-[440px] sm:p-4">
                <AnimatePresence mode="wait">
                  <motion.img
                    key={activePreview.id}
                    src={activePreview.src}
                    alt={activePreview.alt}
                    width={activePreview.isPortrait ? 405 : 1440}
                    height={activePreview.isPortrait ? 880 : 900}
                    initial={{ opacity: 0, scale: 0.985 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.985 }}
                    transition={{ duration: 0.22 }}
                    className={cn(
                      'rounded-xl border border-white/10 object-contain shadow-xl',
                      activePreview.isPortrait ? 'max-h-[540px] w-auto' : 'w-full h-auto',
                    )}
                  />
                </AnimatePresence>
              </div>
            </div>

            <p className="mt-3 text-center text-xs text-echo-muted">{activePreview.caption}</p>
          </motion.div>
        </div>
      </section>

      {/* WHY ECHO */}
      <section
        id="why-echo"
        className="border-b border-echo-border/70 px-4 py-20 sm:px-6 lg:px-8 lg:py-24"
      >
        <div className="mx-auto max-w-6xl">
          <motion.div {...FADE_UP} className="grid gap-10 lg:grid-cols-[1.15fr_1fr] lg:items-start">
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-echo-muted">
                Why Echo
              </p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-echo-text sm:text-4xl">
                Echo isn&apos;t trying to replace Spotify.
              </h2>
              <p className="text-base leading-relaxed text-echo-muted">
                Commercial streaming services rent access to an algorithmic feed. Echo gives you direct control over your own audio library while connecting you with tracks curated by real contributors.
              </p>
            </div>

            <div className="space-y-4 rounded-2xl border border-echo-border bg-echo-surface/50 p-6">
              {[
                {
                  title: 'Personal audio files first',
                  copy: 'Upload unreleased demos, acoustic recordings, lossless tracks, and personal collections that never vanish due to licensing changes.',
                },
                {
                  title: 'Strict source queue isolation',
                  copy: 'Uploaded Echo songs and YouTube Community Links never mix inside the same playback queue.',
                },
                {
                  title: 'Transparent community discovery',
                  copy: 'Every community pick shows who uploaded or shared it, with Echo Mix blending history, favorites, and artist signals.',
                },
              ].map((item) => (
                <div key={item.title} className="flex gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-echo-primary" />
                  <div>
                    <h3 className="text-sm font-semibold text-echo-text">{item.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-echo-muted">{item.copy}</p>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* FEATURES */}
      <section
        id="features"
        className="border-b border-echo-border/70 px-4 py-20 sm:px-6 lg:px-8 lg:py-24"
      >
        <div className="mx-auto max-w-6xl space-y-12">
          <motion.div {...FADE_UP} className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-echo-muted">
              Features
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-echo-text sm:text-4xl">
              Everything built around listening.
            </h2>
            <p className="text-sm leading-relaxed text-echo-muted sm:text-base">
              Practical library tools, cross-device playback sync, and a calm three-dimensional Living Player on both mobile and desktop.
            </p>
          </motion.div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feat) => {
              const Icon = feat.icon
              return (
                <motion.div
                  key={feat.title}
                  {...FADE_UP}
                  className={cn(
                    'flex flex-col justify-between overflow-hidden rounded-2xl border border-echo-border bg-echo-surface/45 p-5 transition-colors hover:border-echo-text/20',
                    feat.screenshot && 'lg:row-span-2',
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-echo-border bg-echo-bg text-echo-text">
                        <Icon className="h-4 w-4" />
                      </div>
                      {feat.badge && (
                        <span className="rounded-full border border-echo-border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-echo-muted">
                          {feat.badge}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-4 font-display text-base font-semibold text-echo-text">
                      {feat.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-echo-muted">
                      {feat.description}
                    </p>
                  </div>

                  {feat.screenshot && (
                    <div className="mt-5 overflow-hidden rounded-xl border border-echo-border bg-[#09090b]">
                      <img
                        src={feat.screenshot}
                        alt={feat.title}
                        loading="lazy"
                        decoding="async"
                        width={720}
                        height={450}
                        className="h-auto w-full object-cover"
                      />
                    </div>
                  )}
                </motion.div>
              )
            })}
          </div>
        </div>
      </section>

      {/* COMMUNITY */}
      <section
        id="community"
        className="border-b border-echo-border/70 px-4 py-20 sm:px-6 lg:px-8 lg:py-24"
      >
        <div className="mx-auto max-w-6xl space-y-10">
          <motion.div {...FADE_UP} className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-echo-muted">
              Community
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-echo-text sm:text-4xl">
              Curated by people, not opaque feeds.
            </h2>
            <p className="text-sm leading-relaxed text-echo-muted sm:text-base">
              Uploaders and music sharers power Echo&apos;s catalog with clean metadata quality checks, contributor profiles, and discovery feeds.
            </p>
          </motion.div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
            {[
              {
                icon: Trophy,
                title: 'Top Contributors',
                text: 'Leaderboard highlights active uploaders and listeners building the community library.',
              },
              {
                icon: Upload,
                title: 'Community Uploads',
                text: 'Clean audio tracks verified for valid artist and title metadata before appearing globally.',
              },
              {
                icon: Video,
                title: 'Community Links',
                text: 'Global YouTube music picks shared with clear attribution and instant playback.',
              },
              {
                icon: Compass,
                title: 'Echo Mix Discovery',
                text: 'Multi-signal mixes balancing favorites, listening history, and fresh exploration.',
              },
              {
                icon: Layers,
                title: 'Shared Playlists',
                text: 'Collaborative and public community playlist sharing.',
                tag: 'Future',
              },
            ].map((item) => {
              const Icon = item.icon
              return (
                <motion.div
                  key={item.title}
                  {...FADE_UP}
                  className="rounded-2xl border border-echo-border bg-echo-surface/40 p-5"
                >
                  <div className="flex items-center justify-between">
                    <Icon className="h-4 w-4 text-echo-primary" />
                    {item.tag && (
                      <span className="rounded-full border border-echo-border px-2 py-0.5 text-[10px] font-medium text-echo-muted">
                        {item.tag}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-echo-text">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-echo-muted">{item.text}</p>
                </motion.div>
              )
            })}
          </div>
        </div>
      </section>

      {/* SCREENSHOTS GALLERY */}
      <section
        id="screenshots"
        className="border-b border-echo-border/70 px-4 py-20 sm:px-6 lg:px-8 lg:py-24"
      >
        <div className="mx-auto max-w-6xl space-y-10">
          <motion.div {...FADE_UP} className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-echo-muted">
              Inside Echo
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-echo-text sm:text-4xl">
              Real product views across desktop and Android.
            </h2>
          </motion.div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {PREVIEW_SCREENS.map((shot) => (
              <motion.button
                key={`gallery-${shot.id}`}
                type="button"
                onClick={() => setLightboxItem(shot)}
                {...FADE_UP}
                className="group cursor-pointer overflow-hidden rounded-2xl border border-echo-border bg-echo-surface/40 text-left transition-colors hover:border-echo-text/25"
              >
                <div className="flex h-52 items-center justify-center overflow-hidden bg-[#09090b] p-3">
                  <img
                    src={shot.src}
                    alt={shot.alt}
                    loading="lazy"
                    decoding="async"
                    width={shot.isPortrait ? 200 : 640}
                    height={shot.isPortrait ? 430 : 400}
                    className={cn(
                      'rounded-lg border border-white/10 transition-transform duration-300 group-hover:scale-[1.02]',
                      shot.isPortrait ? 'h-full w-auto object-contain' : 'h-full w-full object-cover object-top',
                    )}
                  />
                </div>
                <div className="p-4">
                  <h3 className="text-sm font-semibold text-echo-text">{shot.label}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-echo-muted">{shot.caption}</p>
                </div>
              </motion.button>
            ))}
          </div>
        </div>
      </section>

      {/* DOWNLOAD SECTION */}
      <section
        id="download"
        className="border-b border-echo-border/70 px-4 py-20 sm:px-6 lg:px-8 lg:py-24"
      >
        <div className="mx-auto max-w-6xl space-y-10">
          <motion.div {...FADE_UP} className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-echo-muted">
              Download
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-echo-text sm:text-4xl">
              Listen on your devices.
            </h2>
            <p className="text-sm leading-relaxed text-echo-muted sm:text-base">
              Run Echo directly in any modern browser or install the native Android APK for background playback and lockscreen controls.
            </p>
          </motion.div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <motion.div
              {...FADE_UP}
              className="flex flex-col justify-between rounded-2xl border border-echo-primary/40 bg-echo-surface/70 p-6"
            >
              <div>
                <div className="flex items-center justify-between">
                  <Smartphone className="h-5 w-5 text-echo-primary" />
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                    Available
                  </span>
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold text-echo-text">
                  Android APK
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-echo-muted">
                  Native Android package with foreground media playback, lockscreen controls, Sleep Timer, and direct audio file upload.
                </p>
              </div>
              <a
                href={ANDROID_APK_URL}
                download="echo.apk"
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-echo-text py-2.5 text-xs font-semibold text-echo-bg transition-opacity hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download echo.apk</span>
              </a>
            </motion.div>

            <motion.div
              {...FADE_UP}
              className="flex flex-col justify-between rounded-2xl border border-echo-border bg-echo-surface/50 p-6"
            >
              <div>
                <div className="flex items-center justify-between">
                  <Globe className="h-5 w-5 text-echo-text" />
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                    Live
                  </span>
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold text-echo-text">
                  Web App
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-echo-muted">
                  Full 3-panel Desktop Living Player, bass-reactive Web Audio artwork, drag-reorder queues, and installable PWA.
                </p>
              </div>
              <Link
                to={ROUTES.HOME}
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-echo-border bg-echo-bg py-2.5 text-xs font-semibold text-echo-text transition-colors hover:bg-[var(--echo-hover)]"
              >
                <span>Open Web App</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </motion.div>

            <motion.div
              {...FADE_UP}
              className="flex flex-col justify-between rounded-2xl border border-echo-border bg-echo-surface/30 p-6"
            >
              <div>
                <div className="flex items-center justify-between">
                  <Disc3 className="h-5 w-5 text-echo-muted" />
                  <span className="rounded-full border border-echo-border px-2.5 py-0.5 text-[10px] font-medium text-echo-muted">
                    Planned
                  </span>
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold text-echo-text">
                  iOS App
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-echo-muted">
                  Native Capacitor iOS wrapper with Lock Screen MediaSession integration and background audio playback.
                </p>
              </div>
              <span className="mt-6 inline-flex w-full items-center justify-center rounded-xl border border-dashed border-echo-border py-2.5 text-xs font-medium text-echo-muted">
                Future Release
              </span>
            </motion.div>

            <motion.div
              {...FADE_UP}
              className="flex flex-col justify-between rounded-2xl border border-echo-border bg-echo-surface/30 p-6"
            >
              <div>
                <div className="flex items-center justify-between">
                  <Monitor className="h-5 w-5 text-echo-muted" />
                  <span className="rounded-full border border-echo-border px-2.5 py-0.5 text-[10px] font-medium text-echo-muted">
                    Planned
                  </span>
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold text-echo-text">
                  Desktop App
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-echo-muted">
                  Standalone Windows &amp; macOS desktop package with hardware media keys and system tray mini player.
                </p>
              </div>
              <span className="mt-6 inline-flex w-full items-center justify-center rounded-xl border border-dashed border-echo-border py-2.5 text-xs font-medium text-echo-muted">
                Future Release
              </span>
            </motion.div>
          </div>
        </div>
      </section>

      {/* FAQ SECTION */}
      <section id="faq" className="px-4 py-20 sm:px-6 lg:px-8 lg:py-24">
        <div className="mx-auto max-w-3xl space-y-8">
          <motion.div {...FADE_UP} className="space-y-2 text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-echo-muted">
              FAQ
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-echo-text sm:text-4xl">
              Frequently asked questions
            </h2>
          </motion.div>

          <div className="divide-y divide-echo-border rounded-2xl border border-echo-border bg-echo-surface/40">
            {FAQS.map((item, idx) => {
              const isOpen = openFaqIdx === idx
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                    className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left"
                  >
                    <span className="text-sm font-semibold text-echo-text">{item.q}</span>
                    <ChevronDown
                      className={cn(
                        'h-4 w-4 shrink-0 text-echo-muted transition-transform duration-200',
                        isOpen && 'rotate-180 text-echo-text',
                      )}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <p className="px-5 pb-4 text-sm leading-relaxed text-echo-muted">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-echo-border bg-echo-surface/60 p-6">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-echo-text">
                <Radio className="h-4 w-4 text-echo-primary" />
                <span>Ready to listen?</span>
              </div>
              <p className="text-xs text-echo-muted">
                Create an account in seconds or inspect the open source repository.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to={ROUTES.REGISTER}
                className="rounded-xl bg-echo-text px-4 py-2 text-xs font-semibold text-echo-bg transition-opacity hover:opacity-90"
              >
                Create Account
              </Link>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-echo-border px-4 py-2 text-xs font-medium text-echo-text hover:bg-[var(--echo-hover)]"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>View on GitHub</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Lightbox Modal for Screenshots */}
      <AnimatePresence>
        {lightboxItem && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={lightboxItem.label}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setLightboxItem(null)}
              className="fixed inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-[#0c0c10] p-4 shadow-2xl"
            >
              <div className="mb-3 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">{lightboxItem.label}</h3>
                  <p className="text-xs text-zinc-400">{lightboxItem.caption}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setLightboxItem(null)}
                  aria-label="Close preview"
                  className="cursor-pointer rounded-lg border border-white/15 p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex max-h-[75vh] items-center justify-center overflow-hidden rounded-xl bg-black">
                <img
                  src={lightboxItem.src}
                  alt={lightboxItem.alt}
                  className="max-h-[75vh] w-auto object-contain"
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </PublicSiteShell>
  )
}
