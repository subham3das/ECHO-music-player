import { useEffect } from 'react'
import { ArrowLeft, ExternalLink, FileText, Mail, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PublicSiteShell } from '../../components/marketing/PublicSiteShell'
import { GITHUB_REPO_URL } from '../../constants/links'
import { cn } from '../../utils/cn'

const DOCS = {
  about: {
    title: 'About Echo',
    subtitle: 'Product architecture, music ownership philosophy, and cross-platform playback.',
    updated: 'December 2026',
    sections: [
      {
        heading: 'What Echo Is',
        body: [
          'Echo is a music library and community discovery platform built for listeners across desktop web, mobile browsers, and Android.',
          'Rather than locking users inside a closed streaming catalog, Echo combines personal audio file uploads (MP3, WAV, FLAC, M4A) with community-curated YouTube links in one cohesive workspace.',
        ],
      },
      {
        heading: 'Strict Source Separation',
        body: [
          'Echo keeps uploaded audio libraries and YouTube Community Links separated across both storage and playback queues. Echo uploaded audio streams progressively via HTTP 206 byte ranges with background playback support on Android; YouTube links play strictly in-app using the official YouTube IFrame Player API.',
        ],
      },
      {
        heading: 'Technology & Design',
        body: [
          'Echo is built with React, Vite, Framer Motion, React Three Fiber, Tailwind CSS, Zustand, TanStack Query, Node.js, Express, MongoDB, Backblaze B2 object storage, and Capacitor for native Android background playback.',
        ],
      },
    ],
  },
  contact: {
    title: 'Contact & Support',
    subtitle: 'Report bugs, request features, submit copyright inquiries, or reach the maintainers.',
    updated: 'December 2026',
    sections: [
      {
        heading: 'Project Maintainer & Repository',
        body: [
          'Echo is actively maintained as an open source project. For technical support, bug reports, security disclosures, or Android APK feedback, open an issue in the public GitHub repository.',
          `Repository: ${GITHUB_REPO_URL}`,
        ],
      },
      {
        heading: 'Copyright & Takedown Inquiries',
        body: [
          'For DMCA or content removal requests regarding user-uploaded tracks or shared links, please review our DMCA / Copyright Policy and submit full identification details via GitHub or your account administrator channel so content can be reviewed and removed promptly.',
        ],
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'How Echo collects, uses, stores, and protects account and playback data.',
    updated: 'December 2026',
    sections: [
      {
        heading: '1. Information We Collect',
        body: [
          'Account data: name, email address, and securely hashed password (bcrypt) when you create an account.',
          'Library & playback data: uploaded audio files, cover images, playlists, favorites, listening history, playback resume timestamps, and shared YouTube link metadata.',
        ],
      },
      {
        heading: '2. How Your Data Is Used',
        body: [
          'Data is used strictly to authenticate your session, stream your library, synchronize favorites/playlists across devices, and generate personalized recommendations such as Echo Mix and Daily Mixes.',
          'Echo does not sell user data or serve third-party advertising trackers.',
        ],
      },
      {
        heading: '3. Storage & Security',
        body: [
          'Audio streams are served through short-lived signed JWT stream tokens backed by private Backblaze B2 object storage. API routes enforce HTTPS transport, rate limiting, and per-user authorization checks.',
        ],
      },
      {
        heading: '4. Your Rights',
        body: [
          'You may edit track metadata, remove items from your personal library, or delete songs you uploaded at any time inside Echo.',
        ],
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    subtitle: 'Terms governing use of the Echo web platform and Android application.',
    updated: 'December 2026',
    sections: [
      {
        heading: '1. Acceptance of Terms',
        body: [
          'By creating an Echo account, accessing the web app, or installing the Echo Android application, you agree to comply with these Terms of Service and all applicable laws.',
        ],
      },
      {
        heading: '2. User Content & Rights',
        body: [
          'You retain ownership of audio files and metadata you upload. By uploading music to Echo, you confirm that you own the necessary rights or permissions to host and stream that audio within your account or community library.',
        ],
      },
      {
        heading: '3. Third-Party Links (YouTube)',
        body: [
          'Community Links display metadata and stream via the official YouTube embedded player. Echo does not download, strip, or host YouTube audio streams, and embedded YouTube playback remains subject to YouTube Terms of Service.',
        ],
      },
      {
        heading: '4. Service Availability',
        body: [
          'Echo is provided on an "as-is" basis. Features such as Offline Ready mode and Shared Playlists are actively developed roadmap items and may evolve over time.',
        ],
      },
    ],
  },
  cookies: {
    title: 'Cookie & Local Storage Policy',
    subtitle: 'Essential storage keys and cookies required for authentication and playback continuity.',
    updated: 'December 2026',
    sections: [
      {
        heading: '1. Authentication Tokens',
        body: [
          'Echo uses HTTP-only cookies and/or local storage keys (echo-auth-token, echo-auth-storage) strictly to keep your session signed in across page reloads and devices.',
        ],
      },
      {
        heading: '2. Playback & Preferences',
        body: [
          'Local storage keys such as echo-player-queue, echo-theme-mode, and echo-sleep-timer preserve your volume level, theme preference, repeat/shuffle settings, and sleep timer countdown locally on your device.',
        ],
      },
      {
        heading: '3. No Advertising Cookies',
        body: [
          'Echo sets zero third-party ad-tech or cross-site behavioral tracking cookies.',
        ],
      },
    ],
  },
  dmca: {
    title: 'DMCA / Copyright Policy',
    subtitle: 'Copyright compliance and takedown process for Echo uploaded audio and community links.',
    updated: 'December 2026',
    sections: [
      {
        heading: 'Respect for Copyright Holders',
        body: [
          'Echo respects intellectual property rights and expects uploaders and community contributors to share only audio they own, created, licensed, or are legally authorized to share.',
        ],
      },
      {
        heading: 'Submitting a Takedown Notice',
        body: [
          'If you believe uploaded audio or metadata on Echo infringes your copyright, please provide: (1) identification of the copyrighted work, (2) the exact Echo song ID or URL, (3) your contact details, and (4) a good-faith statement of ownership/authorization.',
        ],
      },
      {
        heading: 'YouTube Embedded Links',
        body: [
          'YouTube Community Links do not host media files on Echo servers and play directly from YouTube. Rights holders seeking removal from YouTube itself must submit takedown requests directly to YouTube, though Echo administrators can also delist broken or disputed community links.',
        ],
      },
    ],
  },
  guidelines: {
    title: 'Community Guidelines',
    subtitle: 'Standards for uploading music, sharing links, and keeping Echo clean and reliable.',
    updated: 'December 2026',
    sections: [
      {
        heading: '1. Accurate Metadata',
        body: [
          'Community uploads pass through quality checks requiring real song titles and artist names. Avoid placeholder names like "Track 1" or "Unknown" when publishing to the global library.',
        ],
      },
      {
        heading: '2. Keep Music Clean & Authentic',
        body: [
          'Do not upload spam recordings, corrupted audio files, misleading covers, or automated duplicates.',
        ],
      },
      {
        heading: '3. Community Accountability',
        body: [
          'Every uploaded song and shared link displays contributor attribution. Respect fellow listeners and contributors across Echo.',
        ],
      },
    ],
  },
  licenses: {
    title: 'Open Source Licenses',
    subtitle: 'Major open-source libraries and runtimes powering Echo.',
    updated: 'December 2026',
    sections: [
      {
        heading: 'Frontend & Mobile Runtime',
        body: [
          'React & React DOM (MIT) — UI component architecture.',
          'Vite & Tailwind CSS (MIT) — Build tooling and utility design system.',
          'Framer Motion (MIT) — Shared-layout and spring UI transitions.',
          'Three.js & React Three Fiber (MIT) — Lightweight 3D ambient Living Player canvas.',
          'Zustand & TanStack Query (MIT) — Client state and async server caching.',
          'Lucide React (ISC) — Interface iconography.',
          'Capacitor Android & Core Plugins (MIT) — Native Android bridge and foreground playback integration.',
        ],
      },
      {
        heading: 'Backend & Storage',
        body: [
          'Node.js, Express (MIT), Mongoose (MIT), Helmet (MIT), CORS (MIT), Express Rate Limit (MIT), Multer (MIT), music-metadata (MIT), and AWS SDK S3 Client (Apache-2.0) for Backblaze B2 object storage.',
        ],
      },
    ],
  },
}

const SIDEBAR_ITEMS = [
  { key: 'about', label: 'About Echo', to: '/about' },
  { key: 'contact', label: 'Contact', to: '/contact' },
  { key: 'privacy', label: 'Privacy Policy', to: '/privacy' },
  { key: 'terms', label: 'Terms of Service', to: '/terms' },
  { key: 'cookies', label: 'Cookie Policy', to: '/cookies' },
  { key: 'dmca', label: 'DMCA / Copyright', to: '/dmca' },
  { key: 'guidelines', label: 'Community Guidelines', to: '/guidelines' },
  { key: 'licenses', label: 'Open Source Licenses', to: '/licenses' },
]

export function PublicInfoPage({ docKey = 'about' }) {
  const doc = DOCS[docKey] || DOCS.about

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
    document.title = `${doc.title} — Echo`
  }, [doc.title])

  return (
    <PublicSiteShell>
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-20">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-echo-muted transition-colors hover:text-echo-text"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Echo</span>
        </Link>

        <div className="mt-8 grid gap-10 lg:grid-cols-[240px_1fr]">
          <aside aria-label="Documentation navigation" className="hidden lg:block">
            <div className="sticky top-24 space-y-1 rounded-2xl border border-echo-border bg-echo-surface/40 p-2">
              {SIDEBAR_ITEMS.map((item) => (
                <Link
                  key={item.key}
                  to={item.to}
                  className={cn(
                    'flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors',
                    docKey === item.key
                      ? 'bg-echo-text text-echo-bg'
                      : 'text-echo-muted hover:bg-[var(--echo-hover)] hover:text-echo-text',
                  )}
                >
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              ))}
            </div>
          </aside>

          <article className="min-w-0 max-w-3xl space-y-8">
            <header className="space-y-3 border-b border-echo-border pb-6">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-echo-border bg-echo-surface px-3 py-1 text-[11px] font-medium text-echo-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-echo-primary" />
                <span>Updated {doc.updated}</span>
              </div>
              <h1 className="font-display text-3xl font-bold tracking-tight text-echo-text sm:text-4xl">
                {doc.title}
              </h1>
              <p className="text-base leading-relaxed text-echo-muted">{doc.subtitle}</p>
            </header>

            <div className="space-y-8">
              {doc.sections.map((section) => (
                <section key={section.heading} className="space-y-2.5">
                  <h2 className="font-display text-lg font-semibold text-echo-text">
                    {section.heading}
                  </h2>
                  <div className="space-y-2 text-sm leading-relaxed text-echo-muted">
                    {section.body.map((paragraph, idx) => (
                      <p key={idx}>{paragraph}</p>
                    ))}
                  </div>
                </section>
              ))}
            </div>

            {docKey === 'contact' && (
              <div className="flex flex-wrap gap-3 pt-2">
                <a
                  href={`${GITHUB_REPO_URL}/issues`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-echo-text px-4 py-2.5 text-sm font-semibold text-echo-bg transition-opacity hover:opacity-90"
                >
                  <Mail className="h-4 w-4" />
                  <span>Open GitHub Issue</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t border-echo-border pt-6 lg:hidden">
              {SIDEBAR_ITEMS.map((item) => (
                <Link
                  key={`m-${item.key}`}
                  to={item.to}
                  className={cn(
                    'rounded-lg border px-2.5 py-1.5 text-xs font-medium',
                    docKey === item.key
                      ? 'border-echo-text bg-echo-text text-echo-bg'
                      : 'border-echo-border text-echo-muted',
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </article>
        </div>
      </div>
    </PublicSiteShell>
  )
}
