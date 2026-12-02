import { create } from 'zustand'
import * as libraryService from '../services/libraryService.js'
import { getErrorMessage } from '../utils/errors.js'

const desiredLibraryState = new Map()
const activeLibraryWorkers = new Map()
const rollbackLibrarySnapshots = new Map()
let inFlightDefaultLibraryFetch = null

function getTrackId(track) {
  return typeof track === 'string' ? track : track?.id || track?._id
}

export const useLibraryStore = create((set, get) => {
  const applyOptimisticLibrary = (songId, nextInLibrary, songObj) => {
    set((state) => {
      if (nextInLibrary) {
        if (state.tracks.some((t) => getTrackId(t) === songId)) return state
        const nextEntry = {
          ...(typeof songObj === 'object' ? songObj : { _id: songId, id: songId }),
          id: songId,
          _id: songObj?._id || songId,
          inLibrary: true,
        }
        return { tracks: [nextEntry, ...state.tracks] }
      }
      return {
        tracks: state.tracks.filter((track) => getTrackId(track) !== songId),
      }
    })
  }

  const restoreLibrarySnapshot = (songId) => {
    const snap = rollbackLibrarySnapshots.get(songId)
    if (!snap) return
    set((state) => {
      const filtered = state.tracks.filter((track) => getTrackId(track) !== songId)
      if (snap.wasInLibrary && snap.item) {
        return { tracks: [snap.item, ...filtered] }
      }
      return { tracks: filtered }
    })
  }

  const runLibrarySyncWorker = async (songId) => {
    if (activeLibraryWorkers.get(songId)) return
    activeLibraryWorkers.set(songId, true)

    try {
      while (desiredLibraryState.has(songId)) {
        const target = desiredLibraryState.get(songId)
        if (target) {
          const data = await libraryService.addToLibrary(songId)
          if (desiredLibraryState.get(songId) === true && data?.song) {
            set((state) => ({
              tracks: state.tracks.map((item) =>
                getTrackId(item) === songId ? { ...data.song, inLibrary: true } : item,
              ),
            }))
          }
        } else {
          await libraryService.removeFromLibrary(songId)
        }

        if (desiredLibraryState.get(songId) === target) {
          desiredLibraryState.delete(songId)
        }
      }
      rollbackLibrarySnapshots.delete(songId)
    } catch (error) {
      desiredLibraryState.delete(songId)
      restoreLibrarySnapshot(songId)
      rollbackLibrarySnapshots.delete(songId)
      const message = getErrorMessage(error, 'Failed to update library.')
      set({ error: message })
      throw error
    } finally {
      activeLibraryWorkers.delete(songId)
    }
  }

  return {
    tracks: [],
    hasLoaded: false,
    isLoading: false,
    error: null,

    clearError: () => set({ error: null }),

    clearLibrary: () => {
      desiredLibraryState.clear()
      activeLibraryWorkers.clear()
      rollbackLibrarySnapshots.clear()
      set({
        tracks: [],
        hasLoaded: false,
        isLoading: false,
        error: null,
      })
    },

    isInLibrary: (songId) => get().tracks.some((track) => getTrackId(track) === songId),

    addTrack: (song) =>
      set((state) => {
        const targetId = getTrackId(song)
        if (!targetId) return state
        if (state.tracks.some((track) => getTrackId(track) === targetId)) return state
        return { tracks: [{ ...song, inLibrary: true }, ...state.tracks] }
      }),

    removeTrack: (id) =>
      set((state) => ({
        tracks: state.tracks.filter((track) => getTrackId(track) !== id),
      })),

    updateTrack: (song) =>
      set((state) => {
        const targetId = getTrackId(song)
        if (!targetId) return state
        return {
          tracks: state.tracks.map((track) => {
            if (getTrackId(track) !== targetId) return track
            const artwork = song.coverImage || song.thumbnail || ''
            return {
              ...track,
              title: song.title ?? track.title,
              artist: song.artist ?? track.artist,
              album: song.album ?? track.album,
              genre: song.genre ?? track.genre,
              year: song.year !== undefined ? song.year : track.year,
              coverImage: artwork,
              thumbnail: artwork,
            }
          }),
        }
      }),

    fetchLibrary: async (params = {}) => {
      const hasParams = Object.keys(params || {}).length > 0
      if (!hasParams && inFlightDefaultLibraryFetch) {
        return inFlightDefaultLibraryFetch
      }
      set({ isLoading: !get().hasLoaded, error: null })
      const promise = libraryService
        .getLibrary(params)
        .then((tracks) => {
          set({ tracks: tracks || [], hasLoaded: true, isLoading: false })
          return tracks || []
        })
        .catch((error) => {
          const message = getErrorMessage(error, 'Failed to load library.')
          set({ isLoading: false, error: message })
          throw error
        })
        .finally(() => {
          if (!hasParams) inFlightDefaultLibraryFetch = null
        })
      if (!hasParams) inFlightDefaultLibraryFetch = promise
      return promise
    },

    toggleLibrary: (songOrId) => {
      const songId = getTrackId(songOrId)
      if (!songId) return Promise.resolve(false)

      const currentlyInLibrary = get().isInLibrary(songId)
      const nextInLibrary = !currentlyInLibrary

      if (!rollbackLibrarySnapshots.has(songId)) {
        const existingItem = get().tracks.find((item) => getTrackId(item) === songId) || null
        rollbackLibrarySnapshots.set(songId, {
          wasInLibrary: currentlyInLibrary,
          item: existingItem,
        })
      }

      desiredLibraryState.set(songId, nextInLibrary)
      applyOptimisticLibrary(songId, nextInLibrary, songOrId)

      return runLibrarySyncWorker(songId).then(() => nextInLibrary)
    },

    addToLibrary: async (songOrId) => {
      const songId = getTrackId(songOrId)
      if (!songId) return null
      if (!get().isInLibrary(songId)) {
        await get().toggleLibrary(songOrId)
      }
      return { added: true, song: get().tracks.find((item) => getTrackId(item) === songId) }
    },

    removeFromLibrary: async (songId) => {
      if (!songId) return { removed: true, songId }
      if (get().isInLibrary(songId)) {
        await get().toggleLibrary({ _id: songId, id: songId })
      }
      return { removed: true, songId }
    },
  }
})
