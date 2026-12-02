import { create } from 'zustand'
import * as favoriteService from '../services/favoriteService.js'
import { getErrorMessage } from '../utils/errors.js'
import { isExternalTrack } from '../utils/trackSource.js'

const desiredFavoriteState = new Map()
const activeFavoriteWorkers = new Map()
const rollbackSnapshots = new Map()
let inFlightFavoritesFetch = null

function getItemId(item) {
  return item?.id || item?._id
}

function buildOptimisticItem(track) {
  const id = getItemId(track)
  const isYoutube = isExternalTrack(track)
  return {
    ...track,
    id,
    _id: track?._id || id,
    type: isYoutube ? 'youtube' : 'audio',
    sourceType: isYoutube ? 'external' : 'uploaded',
    thumbnail: track?.thumbnail || track?.coverImage || '',
    coverImage: track?.coverImage || track?.thumbnail || '',
    isFavorite: true,
  }
}

function normalizeFavoriteRow(row) {
  if (row?.youtubeTrack && typeof row.youtubeTrack === 'object') {
    const yt = row.youtubeTrack
    return {
      ...yt,
      id: yt._id || yt.id,
      type: 'youtube',
      sourceType: 'external',
      artist: yt.artist || yt.channel || 'Unknown Artist',
      thumbnail: yt.coverImage || yt.thumbnail || '',
      isFavorite: true,
    }
  }
  const song = row?.song || row
  if (!song || (!song._id && !song.id)) return null
  const isYoutube = isExternalTrack(song)
  return {
    ...song,
    id: song._id || song.id,
    type: isYoutube ? 'youtube' : 'audio',
    sourceType: isYoutube ? 'external' : 'uploaded',
    isFavorite: true,
  }
}

export const useFavoriteStore = create((set, get) => {
  const applyOptimistic = (trackId, nextLiked, track) => {
    set((state) => {
      if (nextLiked) {
        const exists = state.favorites.some((item) => getItemId(item) === trackId)
        if (exists) return state
        return {
          favorites: [buildOptimisticItem(track), ...state.favorites],
        }
      }
      return {
        favorites: state.favorites.filter((item) => getItemId(item) !== trackId),
      }
    })
  }

  const restoreSnapshot = (trackId) => {
    const snap = rollbackSnapshots.get(trackId)
    if (!snap) return
    set((state) => {
      const filtered = state.favorites.filter((item) => getItemId(item) !== trackId)
      if (snap.wasLiked && snap.item) {
        return { favorites: [snap.item, ...filtered] }
      }
      return { favorites: filtered }
    })
  }

  const runSyncWorker = async (trackId) => {
    if (activeFavoriteWorkers.get(trackId)) return
    activeFavoriteWorkers.set(trackId, true)

    try {
      while (desiredFavoriteState.has(trackId)) {
        const target = desiredFavoriteState.get(trackId)
        if (target) {
          const row = await favoriteService.addFavorite(trackId)
          const normalized = normalizeFavoriteRow(row)
          if (desiredFavoriteState.get(trackId) === true && normalized) {
            set((state) => ({
              favorites: state.favorites.map((item) =>
                getItemId(item) === trackId ? normalized : item,
              ),
            }))
          }
        } else {
          await favoriteService.removeFavorite(trackId)
        }

        if (desiredFavoriteState.get(trackId) === target) {
          desiredFavoriteState.delete(trackId)
        }
      }
      rollbackSnapshots.delete(trackId)
    } catch (error) {
      desiredFavoriteState.delete(trackId)
      restoreSnapshot(trackId)
      rollbackSnapshots.delete(trackId)
      const message = getErrorMessage(error, 'Failed to update favorite.')
      set({ error: message })
      throw error
    } finally {
      activeFavoriteWorkers.delete(trackId)
    }
  }

  return {
    favorites: [],
    isLoading: false,
    hasLoaded: false,
    error: null,

    clearFavorites: () => {
      desiredFavoriteState.clear()
      activeFavoriteWorkers.clear()
      rollbackSnapshots.clear()
      set({
        favorites: [],
        isLoading: false,
        hasLoaded: false,
        error: null,
      })
    },

    isFavorite: (trackId) => get().favorites.some((item) => getItemId(item) === trackId),

    getFavorites: async () => get().fetchFavorites(),

    fetchFavorites: async () => {
      if (inFlightFavoritesFetch) return inFlightFavoritesFetch
      set({ isLoading: !get().hasLoaded, error: null })
      inFlightFavoritesFetch = favoriteService
        .getFavorites()
        .then((rows) => {
          const items = (rows || []).map(normalizeFavoriteRow).filter(Boolean)
          set({ favorites: items, isLoading: false, hasLoaded: true })
          return items
        })
        .catch((error) => {
          const message = getErrorMessage(error, 'Failed to load favorites.')
          set({ isLoading: false, error: message })
          throw error
        })
        .finally(() => {
          inFlightFavoritesFetch = null
        })
      return inFlightFavoritesFetch
    },

    addFavorite: async (trackOrId) => {
      const trackId = typeof trackOrId === 'string' ? trackOrId : getItemId(trackOrId)
      if (!trackId) return null
      if (!get().isFavorite(trackId)) {
        await get().toggleFavorite(
          typeof trackOrId === 'object' ? trackOrId : { _id: trackId, id: trackId },
        )
      }
      return get().favorites.find((item) => getItemId(item) === trackId) || null
    },

    removeFavorite: async (trackId) => {
      if (!trackId) return
      if (get().isFavorite(trackId)) {
        await get().toggleFavorite({ _id: trackId, id: trackId })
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

    toggleFavorite: (track) => {
      const trackId = getItemId(track)
      if (!trackId) return Promise.resolve(false)

      const currentlyLiked = get().isFavorite(trackId)
      const nextLiked = !currentlyLiked

      if (!rollbackSnapshots.has(trackId)) {
        const existingItem = get().favorites.find((item) => getItemId(item) === trackId) || null
        rollbackSnapshots.set(trackId, {
          wasLiked: currentlyLiked,
          item: existingItem,
        })
      }

      desiredFavoriteState.set(trackId, nextLiked)
      applyOptimistic(trackId, nextLiked, track)

      return runSyncWorker(trackId).then(() => nextLiked)
    },
  }
})
