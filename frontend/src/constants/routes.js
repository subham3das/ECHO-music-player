import {
  Compass,
  Heart,
  Home,
  Library,
  ListMusic,
  Settings,
  Trophy,
  Upload,
  Video,
} from 'lucide-react'

export const ROUTES = {
  PUBLIC: '/',
  HOME: '/app',
  LIBRARY: '/library',
  BROWSE: '/browse',
  FAVORITES: '/favorites',
  PLAYLISTS: '/playlists',
  UPLOAD: '/upload',
  YOUTUBE: '/youtube',
  LEADERBOARD: '/leaderboard',
  SONG_DETAIL: '/songs',
  UPLOADERS: '/uploaders',
  SETTINGS: '/settings',
  LOGIN: '/login',
  REGISTER: '/register',
}

export function isAppSubdomain(hostname) {
  const host =
    typeof hostname === 'string'
      ? hostname
      : typeof window !== 'undefined'
        ? window.location.hostname
        : ''
  return /^app\./i.test(host)
}

export const NAV_ITEMS = [
  { id: 'home', label: 'Home', path: ROUTES.HOME, icon: Home, mobilePrimary: true },
  { id: 'favorites', label: 'Favorites', path: ROUTES.FAVORITES, icon: Heart, mobilePrimary: true },
  { id: 'library', label: 'Library', path: ROUTES.LIBRARY, icon: Library, mobilePrimary: true },
  { id: 'browse', label: 'Browse Songs', path: ROUTES.BROWSE, icon: Compass, mobilePrimary: true },
  { id: 'playlists', label: 'Playlists', path: ROUTES.PLAYLISTS, icon: ListMusic, mobilePrimary: true },
  { id: 'upload', label: 'Upload', path: ROUTES.UPLOAD, icon: Upload },
  { id: 'youtube', label: 'Community Links', path: ROUTES.YOUTUBE, icon: Video },
  { id: 'leaderboard', label: 'Top Contributors', path: ROUTES.LEADERBOARD, icon: Trophy },
  { id: 'settings', label: 'Settings', path: ROUTES.SETTINGS, icon: Settings },
]

export const MOBILE_PRIMARY_NAV_ITEMS = NAV_ITEMS.filter((item) => item.mobilePrimary)
