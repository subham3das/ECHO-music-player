import { create } from 'zustand'
import * as youtubeService from '../services/youtubeService.js'
import { getErrorMessage } from '../utils/errors.js'

function mergeUniqueTracks(incoming, existing) {
  const seen = new Set(incoming.map((item) => item._id))
  return [...incoming, ...existing.filter((item) => !seen.has(item._id))]
}

export const useYoutubeStore = create((set) => ({
  tracks: [],
  currentYoutubeTrack: null,
  isLoading: false,
  error: null,

  setCurrentYoutubeTrack: (track) => set({ currentYoutubeTrack: track }),

  clearTracks: () =>
    set({
      tracks: [],
      currentYoutubeTrack: null,
      isLoading: false,
      error: null,
    }),

  fetchTracks: async () => {
    set({ isLoading: true, error: null })
    try {
      const tracks = await youtubeService.getYoutubeTracks()
      set({ tracks: tracks || [], isLoading: false })
      return tracks
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to load YouTube tracks.')
      set({ isLoading: false, error: message })
      throw error
    }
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

  importTrackWithProgress: async (payload, onProgress) => {
    set({ error: null })
    try {
      let job = await youtubeService.startYoutubeImport(payload)
      onProgress?.(job)

      while (job.state !== 'completed' && job.state !== 'failed') {
        await new Promise((resolve) => setTimeout(resolve, 350))
        job = await youtubeService.getYoutubeImportStatus(job.jobId)
        onProgress?.(job)
      }

      if (job.state === 'failed') {
        throw new Error(job.error || 'Failed to import YouTube song.')
      }

      const result = job.result || {}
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
      const message = getErrorMessage(error, 'Failed to import YouTube song.')
      set({ error: message })
      throw error
    }
  },

  deleteTrack: async (id) => {
    set({ error: null })
    try {
      await youtubeService.deleteYoutubeTrack(id)
      set((state) => ({
        tracks: state.tracks.filter((item) => item._id !== id),
        currentYoutubeTrack:
          state.currentYoutubeTrack?._id === id ? null : state.currentYoutubeTrack,
      }))
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to delete YouTube track.')
      set({ error: message })
      throw error
    }
  },
}))
