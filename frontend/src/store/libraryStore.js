import { create } from 'zustand'
import * as libraryService from '../services/libraryService.js'
import { getErrorMessage } from '../utils/errors.js'

export const useLibraryStore = create((set) => ({
  tracks: [],
  isLoading: false,
  error: null,

  clearError: () => set({ error: null }),

  clearLibrary: () =>
    set({
      tracks: [],
      isLoading: false,
      error: null,
    }),

  addTrack: (song) =>
    set((state) => {
      const targetId = song?.id || song?._id
      if (!targetId) return state
      if (state.tracks.some((track) => (track.id || track._id) === targetId)) return state
      return { tracks: [{ ...song, inLibrary: true }, ...state.tracks] }
    }),

  removeTrack: (id) =>
    set((state) => ({
      tracks: state.tracks.filter((track) => (track.id || track._id) !== id),
    })),

  updateTrack: (song) =>
    set((state) => {
      const targetId = song?.id || song?._id
      if (!targetId) return state
      return {
        tracks: state.tracks.map((track) => {
          if ((track.id || track._id) !== targetId) return track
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
    set({ isLoading: true, error: null })
    try {
      const tracks = await libraryService.getLibrary(params)
      set({ tracks: tracks || [], isLoading: false })
      return tracks || []
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to load library.')
      set({ isLoading: false, error: message })
      throw error
    }
  },

  addToLibrary: async (songId) => {
    const data = await libraryService.addToLibrary(songId)
    if (data?.song) {
      set((state) => {
        const targetId = data.song.id || data.song._id
        if (state.tracks.some((t) => (t.id || t._id) === targetId)) return state
        return { tracks: [{ ...data.song, inLibrary: true }, ...state.tracks] }
      })
    }
    return data
  },

  removeFromLibrary: async (songId) => {
    const data = await libraryService.removeFromLibrary(songId)
    set((state) => ({
      tracks: state.tracks.filter((track) => (track.id || track._id) !== songId),
    }))
    return data
  },
}))
