import { create } from 'zustand'
import * as playlistService from '../services/playlistService.js'
import { getErrorMessage } from '../utils/errors.js'

export const usePlaylistStore = create((set) => ({
  playlists: [],
  currentPlaylist: null,
  isLoading: false,
  error: null,

  clearError: () => set({ error: null }),

  clearPlaylists: () =>
    set({
      playlists: [],
      currentPlaylist: null,
      isLoading: false,
      error: null,
    }),

  updateSongInPlaylists: (song) =>
    set((state) => {
      const targetId = song?.id || song?._id
      if (!targetId) return state
      const patchSong = (item) =>
        item && typeof item === 'object' && (item.id || item._id) === targetId
          ? { ...item, ...song }
          : item
      return {
        playlists: state.playlists.map((pl) => ({
          ...pl,
          songs: Array.isArray(pl.songs) ? pl.songs.map(patchSong) : pl.songs,
        })),
        currentPlaylist: state.currentPlaylist
          ? {
              ...state.currentPlaylist,
              songs: Array.isArray(state.currentPlaylist.songs)
                ? state.currentPlaylist.songs.map(patchSong)
                : state.currentPlaylist.songs,
            }
          : null,
      }
    }),

  fetchPlaylists: async () => {
    set({ isLoading: true, error: null })
    try {
      const playlists = await playlistService.getPlaylists()
      set({ playlists: playlists || [], isLoading: false })
      return playlists
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to load playlists.')
      set({ isLoading: false, error: message })
      throw error
    }
  },

  fetchPlaylist: async (id) => {
    set({ isLoading: true, error: null })
    try {
      const playlist = await playlistService.getPlaylist(id)
      set({ currentPlaylist: playlist, isLoading: false })
      return playlist
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to load playlist.')
      set({ isLoading: false, error: message })
      throw error
    }
  },

  createPlaylist: async (payload) => {
    set({ error: null })
    try {
      const playlist = await playlistService.createPlaylist(payload)
      set((state) => ({
        playlists: [playlist, ...state.playlists],
      }))
      return playlist
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to create playlist.')
      set({ error: message })
      throw error
    }
  },

  updatePlaylist: async (id, payload) => {
    set({ error: null })
    try {
      const updated = await playlistService.updatePlaylist(id, payload)
      set((state) => ({
        playlists: state.playlists.map((item) => (item._id === id ? updated : item)),
        currentPlaylist:
          state.currentPlaylist?._id === id
            ? { ...state.currentPlaylist, ...updated, songs: state.currentPlaylist.songs }
            : state.currentPlaylist,
      }))
      return updated
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to update playlist.')
      set({ error: message })
      throw error
    }
  },

  deletePlaylist: async (id) => {
    set({ error: null })
    try {
      await playlistService.deletePlaylist(id)
      set((state) => ({
        playlists: state.playlists.filter((item) => item._id !== id),
        currentPlaylist: state.currentPlaylist?._id === id ? null : state.currentPlaylist,
      }))
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to delete playlist.')
      set({ error: message })
      throw error
    }
  },

  addSong: async (playlistId, songId) => {
    set({ error: null })
    try {
      const updated = await playlistService.addSongToPlaylist(playlistId, songId)
      set((state) => ({
        currentPlaylist: updated,
        playlists: state.playlists.map((item) =>
          item._id === playlistId
            ? { ...item, songs: updated.songs.map((s) => s._id || s) }
            : item,
        ),
      }))
      return updated
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to add song to playlist.')
      set({ error: message })
      throw error
    }
  },

  removeSong: async (playlistId, songId) => {
    set({ error: null })
    try {
      const updated = await playlistService.removeSongFromPlaylist(playlistId, songId)
      set((state) => ({
        currentPlaylist: updated,
        playlists: state.playlists.map((item) =>
          item._id === playlistId
            ? { ...item, songs: updated.songs.map((s) => s._id || s) }
            : item,
        ),
      }))
      return updated
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to remove song from playlist.')
      set({ error: message })
      throw error
    }
  },

  addYoutubeTrack: async (playlistId, trackId) => {
    set({ error: null })
    try {
      const updated = await playlistService.addYoutubeTrackToPlaylist(playlistId, trackId)
      set((state) => ({
        currentPlaylist: updated,
        playlists: state.playlists.map((item) =>
          item._id === playlistId
            ? { ...item, youtubeTracks: (updated.youtubeTracks || []).map((t) => t._id || t) }
            : item,
        ),
      }))
      return updated
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to add YouTube track to playlist.')
      set({ error: message })
      throw error
    }
  },

  removeYoutubeTrack: async (playlistId, trackId) => {
    set({ error: null })
    try {
      const updated = await playlistService.removeYoutubeTrackFromPlaylist(playlistId, trackId)
      set((state) => ({
        currentPlaylist: updated,
        playlists: state.playlists.map((item) =>
          item._id === playlistId
            ? { ...item, youtubeTracks: (updated.youtubeTracks || []).map((t) => t._id || t) }
            : item,
        ),
      }))
      return updated
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to remove YouTube track from playlist.')
      set({ error: message })
      throw error
    }
  },
}))
