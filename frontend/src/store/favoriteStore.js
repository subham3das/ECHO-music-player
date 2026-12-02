import { create } from 'zustand'
import * as favoriteService from '../services/favoriteService.js'
import { getErrorMessage } from '../utils/errors.js'

function getItemId(item) {
  return item?.id || item?._id
}

function normalizeFavoriteRow(row) {
  if (row?.youtubeTrack && typeof row.youtubeTrack === 'object') {
    const yt = row.youtubeTrack
    return {
      ...yt,
      id: yt._id || yt.id,
      type: 'youtube',
      sourceType: 'youtube',
      artist: yt.artist || yt.channel || 'Unknown Artist',
      thumbnail: yt.coverImage || yt.thumbnail || '',
      isFavorite: true,
    }
  }
  const song = row?.song || row
  if (!song || (!song._id && !song.id)) return null
  const isYoutube = song.sourceType === 'youtube' || Boolean(song.youtubeId)
  return {
    ...song,
    id: song._id || song.id,
    type: isYoutube ? 'youtube' : 'audio',
    sourceType: song.sourceType || (isYoutube ? 'youtube' : 'upload'),
    isFavorite: true,
  }
}

export const useFavoriteStore = create((set, get) => ({
  favorites: [],
  isLoading: false,
  hasLoaded: false,
  error: null,

  clearFavorites: () =>
    set({
      favorites: [],
      isLoading: false,
      hasLoaded: false,
      error: null,
    }),

  isFavorite: (trackId) => get().favorites.some((item) => getItemId(item) === trackId),

  getFavorites: async () => get().fetchFavorites(),

  fetchFavorites: async () => {
    set({ isLoading: true, error: null })
    try {
      const rows = await favoriteService.getFavorites()
      const items = (rows || []).map(normalizeFavoriteRow).filter(Boolean)
      set({ favorites: items, isLoading: false, hasLoaded: true })
      return items
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to load favorites.')
      set({ isLoading: false, error: message })
      throw error
    }
  },

  addFavorite: async (trackId) => {
    set({ error: null })
    try {
      const row = await favoriteService.addFavorite(trackId)
      const item = normalizeFavoriteRow(row)
      const itemId = getItemId(item)
      if (itemId) {
        set((state) => ({
          favorites: state.favorites.some((fav) => getItemId(fav) === itemId)
            ? state.favorites
            : [item, ...state.favorites],
        }))
      }
      return item
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to add favorite.')
      set({ error: message })
      throw error
    }
  },

  removeFavorite: async (trackId) => {
    set({ error: null })
    try {
      await favoriteService.removeFavorite(trackId)
      set((state) => ({
        favorites: state.favorites.filter((item) => getItemId(item) !== trackId),
      }))
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to remove favorite.')
      set({ error: message })
      throw error
    }
  },

  updateFavoriteTrack: (song) =>
    set((state) => {
      const targetId = getItemId(song)
      if (!targetId) return state
      return {
        favorites: state.favorites.map((item) =>
          getItemId(item) === targetId
            ? {
                ...item,
                title: song.title ?? item.title,
                artist: song.artist ?? item.artist,
                album: song.album ?? item.album,
                coverImage: song.coverImage ?? item.coverImage,
                thumbnail: song.coverImage || song.thumbnail || item.thumbnail,
              }
            : item,
        ),
      }
    }),

  toggleFavorite: async (track) => {
    const trackId = getItemId(track)
    if (!trackId) return false
    const liked = get().isFavorite(trackId)
    if (liked) {
      await get().removeFavorite(trackId)
      return false
    }
    await get().addFavorite(trackId)
    return true
  },
}))
