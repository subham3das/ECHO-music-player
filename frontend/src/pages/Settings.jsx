import { useEffect, useMemo, useState } from 'react'
import { HardDrive, ListMusic, Music2, Upload, Video, Volume2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Avatar, Button, Card, PageHeader, Tabs } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import * as songService from '../services/songService.js'
import { usePlayerStore } from '../store/playerStore.js'
import { usePlaylistStore } from '../store/playlistStore.js'
import { useSettingsStore } from '../store/settingsStore.js'
import { useSongStore } from '../store/songStore.js'
import { useThemeStore } from '../store/useThemeStore.js'
import { useYoutubeStore } from '../store/youtubeStore.js'
import { formatFileSize } from '../utils/format'

const THEME_OPTIONS = [
  { label: 'Dark', value: 'dark' },
  { label: 'Light', value: 'light' },
]

export function Settings() {
  const { user, logout } = useAuth()
  const toast = useToast()

  const mode = useThemeStore((state) => state.mode)
  const setMode = useThemeStore((state) => state.setMode)

  const defaultVolume = useSettingsStore((state) => state.defaultVolume)
  const autoplay = useSettingsStore((state) => state.autoplay)
  const autoMix = useSettingsStore((state) => state.autoMix)
  const setDefaultVolume = useSettingsStore((state) => state.setDefaultVolume)
  const setAutoplay = useSettingsStore((state) => state.setAutoplay)
  const setAutoMix = useSettingsStore((state) => state.setAutoMix)
  const setPlayerVolume = usePlayerStore((state) => state.setVolume)

  const songs = useSongStore((state) => state.songs)
  const songTotal = useSongStore((state) => state.pagination.total)
  const fetchSongs = useSongStore((state) => state.fetchSongs)
  const playlists = usePlaylistStore((state) => state.playlists)
  const fetchPlaylists = usePlaylistStore((state) => state.fetchPlaylists)
  const youtubeTracks = useYoutubeStore((state) => state.tracks)
  const fetchYoutubeTracks = useYoutubeStore((state) => state.fetchTracks)

  const [uploaderSummary, setUploaderSummary] = useState(null)

  useEffect(() => {
    fetchSongs({ limit: 100 }).catch(() => {})
    fetchPlaylists().catch(() => {})
    fetchYoutubeTracks().catch(() => {})
    if (user?.id) {
      songService
        .getUploaderProfile(user.id)
        .then((data) => setUploaderSummary(data))
        .catch(() => {})
    }
  }, [fetchSongs, fetchPlaylists, fetchYoutubeTracks, user?.id])

  const totalBytes = useMemo(
    () => songs.reduce((sum, song) => sum + (Number(song.fileSize) || 0), 0),
    [songs],
  )

  const handleThemeChange = (nextMode) => {
    setMode(nextMode)
    toast.info('Appearance updated', `Switched to ${nextMode} mode.`)
  }

  const handleVolumeChange = (value) => {
    setDefaultVolume(value)
    setPlayerVolume(value)
  }

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Settings"
        description="Manage your Echo profile, appearance, player preferences, and library storage."
      />

      <Card variant="glass" className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Avatar name={user?.name || 'Echo User'} src={user?.avatar} size="lg" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-echo-muted">
                Uploader Profile
              </p>
              <h2 className="mt-0.5 text-lg font-semibold text-echo-text">
                {user?.name || 'Echo User'}
              </h2>
              <p className="text-sm text-echo-muted">{user?.email || ''}</p>
              <p className="mt-1 text-xs text-echo-muted">
                🎵 {uploaderSummary?.stats?.songsUploaded ?? songTotal ?? songs.length} uploads ·{' '}
                {uploaderSummary?.stats?.communityAdds ?? 0} listener adds
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {user?.id && (
              <Link to={`${ROUTES.UPLOADERS}/${user.id}`}>
                <Button variant="secondary" size="sm">
                  Public Profile
                </Button>
              </Link>
            )}
            <Link to={ROUTES.UPLOAD}>
              <Button size="sm" leftIcon={<Upload className="h-3.5 w-3.5" />}>
                Upload
              </Button>
            </Link>
            <Button variant="outline" size="sm" onClick={logout}>
              Sign out
            </Button>
          </div>
        </div>

        {uploaderSummary?.badges?.length > 0 && (
          <div className="flex flex-wrap gap-2 border-t border-echo-border pt-3">
            {uploaderSummary.badges.map((badge) => (
              <span
                key={badge.id}
                title={badge.description}
                className="inline-flex items-center gap-1.5 rounded-full border border-echo-primary/25 bg-echo-primary/10 px-3 py-1 text-xs font-medium text-echo-text"
              >
                <span>{badge.icon}</span>
                <span>{badge.label}</span>
              </span>
            ))}
          </div>
        )}
      </Card>

      <Card variant="glass" className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-echo-text">Appearance</h2>
          <p className="mt-1 text-sm text-echo-muted">
            Dark mode is Echo&apos;s signature interface.
          </p>
        </div>
        <Tabs items={THEME_OPTIONS} activeValue={mode} onChange={handleThemeChange} />
      </Card>

      <Card variant="glass" className="space-y-5">
        <div>
          <h2 className="text-base font-semibold text-echo-text">Player Preferences</h2>
          <p className="mt-1 text-sm text-echo-muted">
            Configure default playback behavior for audio and YouTube tracks.
          </p>
        </div>

        <div className="flex flex-col gap-3 border-t border-echo-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <Volume2 className="h-4 w-4 text-echo-secondary" />
            <div>
              <p className="text-sm font-medium text-echo-text">Default volume</p>
              <p className="text-xs text-echo-muted">{Math.round(defaultVolume * 100)}%</p>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={defaultVolume}
            onChange={(e) => handleVolumeChange(Number(e.target.value))}
            aria-label="Default player volume"
            className="h-1.5 w-full cursor-pointer accent-echo-primary sm:w-52"
          />
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-echo-border pt-4">
          <div>
            <p className="text-sm font-medium text-echo-text">Autoplay next track</p>
            <p className="text-xs text-echo-muted">
              Automatically advance to the next queued song when playback ends.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoplay}
            onClick={() => setAutoplay(!autoplay)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors ${
              autoplay
                ? 'border-echo-primary bg-echo-primary'
                : 'border-echo-border bg-echo-surface'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                autoplay ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-echo-border pt-4">
          <div>
            <p className="text-sm font-medium text-echo-text">Auto Mix similar songs</p>
            <p className="mt-0.5 text-xs text-echo-muted">
              When your queue finishes, continue playing similar YouTube music discoveries.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoMix}
            aria-label="Toggle Auto Mix similar songs"
            onClick={() => setAutoMix(!autoMix)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors ${
              autoMix
                ? 'border-echo-primary bg-echo-primary'
                : 'border-echo-border bg-echo-surface'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                autoMix ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </Card>

      <Card variant="glass" className="space-y-4">
        <div className="flex items-center gap-2">
          <HardDrive className="h-4 w-4 text-echo-primary" />
          <h2 className="text-base font-semibold text-echo-text">Storage &amp; Library Stats</h2>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-echo-border bg-echo-surface/70 p-4">
            <div className="flex items-center gap-2 text-xs text-echo-muted">
              <Music2 className="h-3.5 w-3.5 text-echo-primary" />
              Uploaded Songs
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-echo-text">
              {songTotal || songs.length}
            </p>
          </div>

          <div className="rounded-xl border border-echo-border bg-echo-surface/70 p-4">
            <div className="flex items-center gap-2 text-xs text-echo-muted">
              <HardDrive className="h-3.5 w-3.5 text-echo-secondary" />
              Audio Storage Used
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-echo-text">
              {formatFileSize(totalBytes)}
            </p>
          </div>

          <div className="rounded-xl border border-echo-border bg-echo-surface/70 p-4">
            <div className="flex items-center gap-2 text-xs text-echo-muted">
              <ListMusic className="h-3.5 w-3.5 text-echo-primary" />
              Playlists
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-echo-text">
              {playlists.length}
            </p>
          </div>

          <div className="rounded-xl border border-echo-border bg-echo-surface/70 p-4">
            <div className="flex items-center gap-2 text-xs text-echo-muted">
              <Video className="h-3.5 w-3.5 text-echo-highlight" />
              YouTube Links
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-echo-text">
              {youtubeTracks.length}
            </p>
          </div>
        </div>
      </Card>
    </section>
  )
}
