import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { isExternalTrack } from '../utils/trackSource.js'
import { useSettingsStore } from './settingsStore.js'

const REPEAT_MODES = ['off', 'all', 'one']

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

export function normalizePlayerTrack(track) {
  if (!track) return null
  const isYoutubeSource = isExternalTrack(track)
  const id = track.id || track._id
  const thumbnail = track.thumbnail || track.coverImage || ''
  const youtubeUrl = isYoutubeSource
    ? track.youtubeUrl ||
      track.externalUrl ||
      (track.youtubeId ? `https://www.youtube.com/watch?v=${track.youtubeId}` : '')
    : ''

  return {
    ...track,
    id,
    _id: track._id || id,
    type: isYoutubeSource ? 'youtube' : 'audio',
    sourceType: isYoutubeSource ? 'youtube' : 'uploaded',
    title: track.title || 'Untitled Track',
    artist: track.artist || track.channel || 'Unknown Artist',
    thumbnail,
    coverImage: track.coverImage || thumbnail,
    ...(isYoutubeSource ? { youtubeUrl, externalUrl: youtubeUrl } : { audioUrl: track.audioUrl || '' }),
  }
}

function getTrackId(track) {
  return track?.id || track?._id
}

export const usePlayerStore = create()(
  persist(
    (set, get) => ({
      currentTrack: null,
      trackType: null,
      queue: [],
      history: [],
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      volume: useSettingsStore.getState().defaultVolume ?? 0.85,
      previousVolume: useSettingsStore.getState().defaultVolume ?? 0.85,
      isMuted: false,
      repeatMode: 'off',
      shuffleMode: false,
      isExpanded: false,
      isQueueOpen: false,
      isBuffering: false,
      error: null,
      seekTarget: 0,
      seekVersion: 0,

      play: (rawTrack, queueTracks) => {
        const state = get()
        const track = normalizePlayerTrack(rawTrack)

        if (track) {
          const targetId = getTrackId(track)
          const currentId = getTrackId(state.currentTrack)

          const nextHistory =
            state.currentTrack && currentId !== targetId
              ? [...state.history.slice(-49), state.currentTrack]
              : state.history

          const normalizedQueueSource = Array.isArray(queueTracks)
            ? queueTracks.map(normalizePlayerTrack).filter(Boolean)
            : state.queue

          const nextQueue = normalizedQueueSource.filter((item) => getTrackId(item) !== targetId)

          set({
            currentTrack: track,
            trackType: track.type,
            queue: nextQueue,
            history: nextHistory,
            isPlaying: true,
            currentTime: 0,
            duration: track.duration || 0,
            isBuffering: true,
            error: null,
          })
          return
        }

        if (state.currentTrack) {
          set({ isPlaying: true, error: null })
          return
        }

        if (state.queue.length > 0) {
          const [first, ...rest] = state.queue
          set({
            currentTrack: first,
            trackType: first.type,
            queue: rest,
            isPlaying: true,
            currentTime: 0,
            duration: first.duration || 0,
            isBuffering: true,
            error: null,
          })
        }
      },

  pause: () => set({ isPlaying: false }),

  togglePlay: () => {
    const state = get()
    if (!state.currentTrack) {
      if (state.queue.length > 0) state.play()
      return
    }
    set({ isPlaying: !state.isPlaying })
  },

  next: () => {
    const state = get()
    if (!state.currentTrack && state.queue.length === 0) return

    if (state.queue.length > 0) {
      const nextIndex = state.shuffleMode
        ? Math.floor(Math.random() * state.queue.length)
        : 0
      const nextTrack = state.queue[nextIndex]
      const remaining = state.queue.filter((_, idx) => idx !== nextIndex)

      if (state.repeatMode === 'all' && state.currentTrack) {
        remaining.push(state.currentTrack)
      }

      set({
        currentTrack: nextTrack,
        trackType: nextTrack.type,
        queue: remaining,
        history: state.currentTrack
          ? [...state.history.slice(-49), state.currentTrack]
          : state.history,
        isPlaying: true,
        currentTime: 0,
        duration: nextTrack.duration || 0,
        isBuffering: true,
        error: null,
      })
      return
    }

    if (state.repeatMode === 'all') {
      const cycle = [...state.history, state.currentTrack].filter(Boolean)
      if (cycle.length > 0) {
        const [first, ...rest] = cycle
        set({
          currentTrack: first,
          trackType: first.type,
          queue: rest,
          history: [],
          isPlaying: true,
          currentTime: 0,
          duration: first.duration || 0,
          isBuffering: true,
          error: null,
          seekTarget: 0,
          seekVersion: state.seekVersion + 1,
        })
      }
      return
    }

    set({
      isPlaying: false,
      currentTime: 0,
      seekTarget: 0,
      seekVersion: state.seekVersion + 1,
    })
  },

  previous: () => {
    const state = get()
    if (!state.currentTrack) return

    if (state.currentTime > 3 || state.history.length === 0) {
      set({
        currentTime: 0,
        seekTarget: 0,
        seekVersion: state.seekVersion + 1,
      })
      return
    }

    const prevTrack = state.history[state.history.length - 1]
    const nextHistory = state.history.slice(0, -1)
    const nextQueue = [state.currentTrack, ...state.queue]

    set({
      currentTrack: prevTrack,
      trackType: prevTrack.type,
      queue: nextQueue,
      history: nextHistory,
      isPlaying: true,
      currentTime: 0,
      duration: prevTrack.duration || 0,
      isBuffering: true,
      error: null,
    })
  },

  seek: (time) => {
    const state = get()
    const maxDuration = state.duration || 0
    const target = clamp(
      Number(time) || 0,
      0,
      maxDuration > 0 ? maxDuration : Number.MAX_SAFE_INTEGER,
    )
    set({
      currentTime: target,
      seekTarget: target,
      seekVersion: state.seekVersion + 1,
    })
  },

  setVolume: (nextVolume) => {
    const clamped = clamp(Number(nextVolume) || 0, 0, 1)
    set((state) => ({
      volume: clamped,
      isMuted: clamped === 0,
      previousVolume: clamped > 0 ? clamped : state.previousVolume,
    }))
  },

  toggleMute: () => {
    const state = get()
    if (state.isMuted || state.volume === 0) {
      const restored = state.previousVolume > 0 ? state.previousVolume : 0.85
      set({ isMuted: false, volume: restored })
      return
    }
    set({ isMuted: true, previousVolume: state.volume, volume: 0 })
  },

  addToQueue: (rawTrack) => {
    const track = normalizePlayerTrack(rawTrack)
    if (!track) return { added: false, rejected: true }
    const targetId = getTrackId(track)
    const state = get()
    if (getTrackId(state.currentTrack) === targetId) return { added: false }
    if (state.queue.some((item) => getTrackId(item) === targetId)) return { added: false }
    set({ queue: [...state.queue, track] })
    return { added: true }
  },

  playNext: (rawTrack) => {
    const track = normalizePlayerTrack(rawTrack)
    if (!track) return { added: false, rejected: true }
    const targetId = getTrackId(track)
    const state = get()
    if (!state.currentTrack) {
      set({
        currentTrack: track,
        trackType: track.type,
        queue: state.queue.filter((item) => getTrackId(item) !== targetId),
        isPlaying: true,
        currentTime: 0,
        duration: track.duration || 0,
        isBuffering: true,
        error: null,
      })
      return { added: true }
    }
    if (getTrackId(state.currentTrack) === targetId) return { added: false }
    const filtered = state.queue.filter((item) => getTrackId(item) !== targetId)
    set({ queue: [track, ...filtered] })
    return { added: true }
  },

  removeFromQueue: (trackId) =>
    set((state) => ({
      queue: state.queue.filter((item) => getTrackId(item) !== trackId),
    })),

  updateTrackMetadata: (song) =>
    set((state) => {
      const targetId = getTrackId(song)
      if (!targetId) return state
      const patchItem = (item) => {
        if (getTrackId(item) !== targetId) return item
        const artwork = song.coverImage || song.thumbnail || ''
        return {
          ...item,
          title: song.title ?? item.title,
          artist: song.artist ?? item.artist,
          album: song.album ?? item.album,
          genre: song.genre ?? item.genre,
          year: song.year !== undefined ? song.year : item.year,
          coverImage: artwork,
          thumbnail: artwork,
        }
      }
      return {
        currentTrack: state.currentTrack ? patchItem(state.currentTrack) : null,
        queue: state.queue.map(patchItem),
        history: state.history.map(patchItem),
      }
    }),

  clearQueue: () => set({ queue: [] }),

  toggleRepeat: () =>
    set((state) => {
      const idx = REPEAT_MODES.indexOf(state.repeatMode)
      return { repeatMode: REPEAT_MODES[(idx + 1) % REPEAT_MODES.length] }
    }),

  toggleShuffle: () => set((state) => ({ shuffleMode: !state.shuffleMode })),

  setExpanded: (isExpanded) => set({ isExpanded }),

  toggleExpanded: () => set((state) => ({ isExpanded: !state.isExpanded })),

  setQueueOpen: (isQueueOpen) => set({ isQueueOpen }),

  toggleQueueOpen: () => set((state) => ({ isQueueOpen: !state.isQueueOpen })),

  setProgress: ({ currentTime, duration }) =>
    set((state) => ({
      currentTime: currentTime ?? state.currentTime,
      duration: duration ?? state.duration,
    })),

  setPlaybackStatus: (patch) => set(patch),

  resetPlayer: () =>
    set({
      currentTrack: null,
      trackType: null,
      queue: [],
      history: [],
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      isExpanded: false,
      isQueueOpen: false,
      isBuffering: false,
      error: null,
    }),
    }),
    {
      name: 'echo-player-queue',
      partialize: (state) => ({
        currentTrack: state.currentTrack ? normalizePlayerTrack(state.currentTrack) : null,
        trackType: state.trackType,
        queue: state.queue.map(normalizePlayerTrack).filter(Boolean),
        history: state.history.map(normalizePlayerTrack).filter(Boolean),
        volume: state.volume,
        previousVolume: state.previousVolume,
        isMuted: state.isMuted,
        repeatMode: state.repeatMode,
        shuffleMode: state.shuffleMode,
      }),
    },
  ),
)
