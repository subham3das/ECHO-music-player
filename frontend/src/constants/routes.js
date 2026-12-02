import {
  Heart,
  Home,
  Library,
  ListMusic,
  Settings,
  Upload,
  Video,
} from 'lucide-react'

export const ROUTES = {
  HOME: '/',
  LIBRARY: '/library',
  FAVORITES: '/favorites',
  PLAYLISTS: '/playlists',
  UPLOAD: '/upload',
  YOUTUBE: '/youtube',
  SETTINGS: '/settings',
  LOGIN: '/login',
  REGISTER: '/register',
}

export const NAV_ITEMS = [
  { id: 'home', label: 'Home', path: ROUTES.HOME, icon: Home, mobilePrimary: true },
  { id: 'library', label: 'Library', path: ROUTES.LIBRARY, icon: Library, mobilePrimary: true },
  { id: 'favorites', label: 'Favorites', path: ROUTES.FAVORITES, icon: Heart },
  { id: 'playlists', label: 'Playlists', path: ROUTES.PLAYLISTS, icon: ListMusic, mobilePrimary: true },
  { id: 'upload', label: 'Upload', path: ROUTES.UPLOAD, icon: Upload, mobilePrimary: true },
  { id: 'youtube', label: 'YouTube', path: ROUTES.YOUTUBE, icon: Video },
  { id: 'settings', label: 'Settings', path: ROUTES.SETTINGS, icon: Settings },
]

export const MOBILE_PRIMARY_NAV_ITEMS = NAV_ITEMS.filter((item) => item.mobilePrimary)
