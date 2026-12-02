import { create } from 'zustand'
import * as youtubeService from '../services/youtubeService.js'
import { getErrorMessage } from '../utils/errors.js'

let inFlightYoutubeFetch = null

function mergeUniqueTracks(incoming, existing) {
  const seen = new Set(incoming.map((item) => item._id || item.id))
  return [...incoming, ...existing.filter((item) => !seen.has(item._id || item.id))]
}

export const useYoutubeStore = create((set, get) => ({
  tracks: [],
  currentYoutubeTrack: null,
  hasLoaded: false,
  isLoading: false,
  error: null,

  setCurrentYoutubeTrack: (track) => set({ currentYoutubeTrack: track }),

  clearTracks: () => {
    inFlightYoutubeFetch = null
    set({
      tracks: [],
      currentYoutubeTrack: null,
      hasLoaded: false,
      isLoading: false,
      error: null,
    })
  },

  fetchTracks: async () => {
    if (inFlightYoutubeFetch) return inFlightYoutubeFetch
    set({ isLoading: !get().hasLoaded, error: null })
    inFlightYoutubeFetch = youtubeService
      .getYoutubeTracks()
      .then((tracks) => {
        set({ tracks: tracks || [], hasLoaded: true, isLoading: false })
        return tracks || []
      })
      .catch((error) => {
        const message = getErrorMessage(error, 'Failed to load YouTube tracks.')
        set({ isLoading: false, error: message })
        throw error
      })
      .finally(() => {
        inFlightYoutubeFetch = null
      })
    return inFlightYoutubeFetch
  },

  saveTrack: async (payload) => {
    set({ error: null })
    try {
      const result = await youtubeService.saveYoutubeTrack(payload)
      const incoming =
        result.type === 'playlist'
          ? result.tracks || []
          : result.track
            ? [result.track]
            : []

      if (incoming.length > 0) {
        set((state) => ({
          tracks: mergeUniqueTracks(incoming, state.tracks),
        }))
      }
      return result
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to save YouTube link.')
      set({ error: message })
      throw error
    }
  },

  updateTrack: (song) =>
    set((state) => {
      const targetId = song?._id || song?.id
      if (!targetId) return state
      return {
        tracks: state.tracks.map((item) =>
          (item._id || item.id) === targetId ? { ...item, ...song } : item,
        ),
        currentYoutubeTrack:
          (state.currentYoutubeTrack?._id || state.currentYoutubeTrack?.id) === targetId
            ? { ...state.currentYoutubeTrack, ...song }
            : state.currentYoutubeTrack,
      }
    }),

  deleteTrack: async (id) => {
    set({ error: null })
    try {
      await youtubeService.deleteYoutubeTrack(id)
      set((state) => ({
        tracks: state.tracks.filter((item) => (item._id || item.id) !== id),
        currentYoutubeTrack:
          (state.currentYoutubeTrack?._id || state.currentYoutubeTrack?.id) === id
            ? null
            : state.currentYoutubeTrack,
      }))
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to delete YouTube track.')
      set({ error: message })
      throw error
    }
  },
}))
