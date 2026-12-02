import { create } from 'zustand'
import * as songService from '../services/songService.js'
import { getErrorMessage } from '../utils/errors.js'
import { deleteNativeLocalSong } from '../utils/localSongs.js'
import { useFavoriteStore } from './favoriteStore.js'
import { useLibraryStore } from './libraryStore.js'
import { usePlayerStore } from './playerStore.js'
import { usePlaylistStore } from './playlistStore.js'

function syncUpdatedSongAcrossStores(song) {
  if (!song?._id) return
  useLibraryStore.getState().updateTrack(song)
  usePlayerStore.getState().updateTrackMetadata(song)
  useFavoriteStore.getState().updateFavoriteTrack(song)
  usePlaylistStore.getState().updateSongInPlaylists(song)
}

export const useSongStore = create((set, get) => ({
  songs: [],
  currentSong: null,
  isLoading: false,
  isUploading: false,
  uploadProgress: 0,
  error: null,
  pagination: {
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  },

  clearError: () => set({ error: null }),

  setCurrentSong: (song) => set({ currentSong: song }),

  clearSongs: () =>
    set({
      songs: [],
      currentSong: null,
      isLoading: false,
      isUploading: false,
      uploadProgress: 0,
      error: null,
      pagination: {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 1,
      },
    }),

  fetchSongs: async (params = {}) => {
    set({ isLoading: true, error: null })
    try {
      const data = await songService.getSongs(params)
      set({
        songs: data.songs || [],
        pagination: data.pagination || {
          page: 1,
          limit: 20,
          total: 0,
          totalPages: 1,
        },
        isLoading: false,
      })
      return data
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to load songs.')
      set({ isLoading: false, error: message })
      throw error
    }
  },

  uploadSong: async (formData, onProgress) => {
    set({ isUploading: true, uploadProgress: 0, error: null })
    try {
      const song = await songService.uploadSong(formData, (percent) => {
        set({ uploadProgress: percent })
        onProgress?.(percent)
      })
      await get().fetchSongs()
      useLibraryStore.getState().fetchLibrary().catch(() => {})
      set({ isUploading: false, uploadProgress: 100 })
      return song
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to upload song.')
      set({ isUploading: false, uploadProgress: 0, error: message })
      throw error
    }
  },

  uploadNativeSong: async (payload, onProgress) => {
    set({ isUploading: true, uploadProgress: 0, error: null })
    try {
      const song = await songService.uploadSongNative(payload, (percent) => {
        set({ uploadProgress: percent })
        onProgress?.(percent)
      })
      await get().fetchSongs()
      useLibraryStore.getState().fetchLibrary().catch(() => {})
      set({ isUploading: false, uploadProgress: 100 })
      return song
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to upload song.')
      set({ isUploading: false, uploadProgress: 0, error: message })
      throw error
    }
  },

  updateSong: async (id, payload) => {
    set({ error: null })
    try {
      const updated = await songService.updateSong(id, payload)
      set((state) => ({
        songs: state.songs.map((song) => (song._id === id ? updated : song)),
        currentSong: state.currentSong?._id === id ? updated : state.currentSong,
      }))
      syncUpdatedSongAcrossStores(updated)
      return updated
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to update song details.')
      set({ error: message })
      throw error
    }
  },

  deleteSong: async (id) => {
    set({ error: null })
    try {
      await deleteNativeLocalSong(id)
      if (!String(id).includes('-')) {
        await songService.deleteSong(id)
      }
      set((state) => {
        const nextSongs = state.songs.filter((song) => song._id !== id)
        const nextTotal = Math.max(0, state.pagination.total - 1)
        return {
          songs: nextSongs,
          currentSong: state.currentSong?._id === id ? null : state.currentSong,
          pagination: {
            ...state.pagination,
            total: nextTotal,
          },
        }
      })
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to delete song.')
      set({ error: message })
      throw error
    }
  },
}))
