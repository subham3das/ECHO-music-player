import { create } from 'zustand'
import * as libraryService from '../services/libraryService.js'
import { getErrorMessage } from '../utils/errors.js'
import { fetchNativeLocalSongs, mergeLibraryWithLocalSongs } from '../utils/localSongs.js'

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
    const localSongs = await fetchNativeLocalSongs()
    try {
      const tracks = await libraryService.getLibrary(params)
      const merged = mergeLibraryWithLocalSongs(tracks || [], localSongs)
      set({ tracks: merged, isLoading: false })
      return merged
    } catch (error) {
      if (localSongs.length > 0) {
        const offlineTracks = mergeLibraryWithLocalSongs([], localSongs)
        set({ tracks: offlineTracks, isLoading: false, error: null })
        return offlineTracks
      }
      const message = getErrorMessage(error, 'Failed to load library.')
      set({ isLoading: false, error: message })
      throw error
    }
  },
}))
