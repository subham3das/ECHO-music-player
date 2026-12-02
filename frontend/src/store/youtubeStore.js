import { create } from 'zustand'
import * as youtubeService from '../services/youtubeService.js'
import { getErrorMessage } from '../utils/errors.js'
import {
  deleteNativeLocalSong,
  fetchNativeLocalSongs,
  mergeLibraryWithLocalSongs,
} from '../utils/localSongs.js'
import { getEchoMediaPlugin, isNativeAndroid } from '../utils/nativeBridge.js'

function mergeUniqueTracks(incoming, existing) {
  const seen = new Set(incoming.map((item) => item._id || item.id))
  return [...incoming, ...existing.filter((item) => !seen.has(item._id || item.id))]
}

function mapDownloadLabel(state, progress) {
  if (state === 'PROCESSING' || state === 'FETCHING_METADATA') return 'Preparing download'
  if (state === 'DOWNLOADING') return `Downloading ${Math.max(0, Math.min(100, Number(progress) || 0))}%`
  if (state === 'PAUSED') return `Download paused (${Math.max(0, Math.min(100, Number(progress) || 0))}%)`
  if (state === 'SAVING') return 'Saving song'
  if (state === 'COMPLETED') return 'Added to Library'
  return 'Failed'
}

export const useYoutubeStore = create((set, get) => ({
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
    const localSongs = await fetchNativeLocalSongs()
    try {
      const tracks = await youtubeService.getYoutubeTracks()
      const merged = mergeLibraryWithLocalSongs(tracks || [], localSongs)
      set({ tracks: merged, isLoading: false })
      return merged
    } catch (error) {
      if (localSongs.length > 0) {
        const offline = mergeLibraryWithLocalSongs([], localSongs)
        set({ tracks: offline, isLoading: false, error: null })
        return offline
      }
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

  downloadAndSyncTrack: async (payload, onProgress) => {
    set({ error: null })

    if (!isNativeAndroid()) {
      onProgress?.({
        state: 'PROCESSING',
        label: 'Preparing download',
        progress: 35,
      })
      const result = await get().saveTrack(payload)
      onProgress?.({
        state: 'COMPLETED',
        label: 'Added to Library',
        progress: 100,
      })
      return result
    }

    const plugin = getEchoMediaPlugin()
    if (!plugin || typeof plugin.startYoutubeDownload !== 'function') {
      throw new Error('Android downloader plugin unavailable.')
    }

    let listenerHandle = null
    try {
      const downloadedSong = await new Promise((resolve, reject) => {
        let targetYoutubeId = ''
        let settled = false

        const cleanup = () => {
          listenerHandle?.remove?.().catch(() => {})
        }

        plugin
          .addListener('youtubeDownloadProgress', (event) => {
            if (!event || settled) return
            if (targetYoutubeId && event.youtubeId && event.youtubeId !== targetYoutubeId) {
              return
            }

            const state = event.state || 'PROCESSING'
            const progress = Number(event.progress) || 0
            onProgress?.({
              youtubeId: event.youtubeId || targetYoutubeId,
              state,
              progress,
              label: mapDownloadLabel(state, progress),
              message: event.message || '',
            })

            if (state === 'COMPLETED') {
              settled = true
              cleanup()
              resolve(event.song)
            } else if (state === 'FAILED') {
              settled = true
              cleanup()
              reject(new Error(event.message || 'YouTube download failed.'))
            }
          })
          .then((handle) => {
            listenerHandle = handle
            if (settled) {
              cleanup()
              return null
            }
            return plugin.startYoutubeDownload({
              url: (payload.url || payload.youtubeUrl || '').trim(),
              title: payload.title || '',
              artist: payload.artist || payload.channel || '',
            })
          })
          .then((started) => {
            if (!started || settled) return
            targetYoutubeId = started.youtubeId || ''
            onProgress?.({
              youtubeId: targetYoutubeId,
              state: started.state || 'PROCESSING',
              progress: 5,
              label: 'Preparing download',
            })
          })
          .catch((err) => {
            if (settled) return
            settled = true
            cleanup()
            reject(err)
          })
      })

      let finalTrack = {
        id: downloadedSong?.remoteSongId || downloadedSong?.id,
        _id: downloadedSong?.remoteSongId || downloadedSong?.id,
        type: 'audio',
        sourceType: 'youtube',
        youtubeId: downloadedSong?.youtubeId || '',
        youtubeUrl: downloadedSong?.youtubeUrl || payload.url || '',
        title: downloadedSong?.title || payload.title || 'YouTube Track',
        artist: downloadedSong?.artist || payload.artist || 'YouTube',
        album: 'YouTube',
        thumbnail: downloadedSong?.thumbnail || '',
        coverImage: downloadedSong?.thumbnail || '',
        duration: downloadedSong?.duration || 0,
        localFilePath: downloadedSong?.localFilePath || '',
        downloadedAt: downloadedSong?.downloadedAt || new Date().toISOString(),
      }

      try {
        const synced = await youtubeService.saveYoutubeTrack({
          youtubeUrl: finalTrack.youtubeUrl,
          youtubeId: finalTrack.youtubeId,
          title: finalTrack.title,
          artist: finalTrack.artist,
          duration: finalTrack.duration,
          thumbnail: finalTrack.thumbnail,
        })
        if (synced?.track?._id) {
          await plugin
            .linkLocalSongRemoteId({
              youtubeId: finalTrack.youtubeId,
              remoteSongId: synced.track._id,
            })
            .catch(() => {})
          finalTrack = {
            ...synced.track,
            id: synced.track._id,
            localFilePath: finalTrack.localFilePath,
            downloadedAt: finalTrack.downloadedAt,
          }
        }
      } catch {
        // Keep device-local downloaded song playable even if offline during metadata sync
      }

      await fetchNativeLocalSongs()
      set((state) => ({
        tracks: mergeUniqueTracks([finalTrack], state.tracks),
      }))
      return {
        type: 'single',
        duplicate: false,
        track: finalTrack,
      }
    } catch (error) {
      listenerHandle?.remove?.().catch(() => {})
      const message = getErrorMessage(error, 'Failed to download YouTube song.')
      set({ error: message })
      throw error
    }
  },

  pauseDownload: async (youtubeId) => {
    const plugin = getEchoMediaPlugin()
    if (!plugin || !youtubeId) return
    await plugin.pauseYoutubeDownload({ youtubeId }).catch(() => {})
  },

  resumeDownload: async (youtubeId) => {
    const plugin = getEchoMediaPlugin()
    if (!plugin || !youtubeId) return
    await plugin.resumeYoutubeDownload({ youtubeId }).catch(() => {})
  },

  deleteTrack: async (id) => {
    set({ error: null })
    const existing = get().tracks.find((item) => (item._id || item.id) === id)
    try {
      await deleteNativeLocalSong(existing || id, existing?.youtubeId)
      if (!existing || !existing.id || !String(id).includes('-')) {
        await youtubeService.deleteYoutubeTrack(id)
      }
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
