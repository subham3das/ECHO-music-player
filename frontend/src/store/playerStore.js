import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { resumeAudioContext } from '../utils/audioReactive.js'
import { getTrackSourceType, isExternalTrack } from '../utils/trackSource.js'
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

function filterQueueForSource(tracks, sourceType, excludeId = null) {
  if (!Array.isArray(tracks) || !sourceType) return []
  const seen = new Set()
  if (excludeId) seen.add(excludeId)

  const filtered = []
  for (const raw of tracks) {
    const item = normalizePlayerTrack(raw)
    if (!item || item.sourceType !== sourceType) continue
    const id = getTrackId(item)
    if (!id || seen.has(id)) continue
    seen.add(id)
    filtered.push(item)
  }
  return filtered
}

function resolveActiveSource(state) {
  return (
    state.currentSourceType ||
    getTrackSourceType(state.currentTrack) ||
    getTrackSourceType(state.queue?.[0]) ||
    null
  )
}

export const usePlayerStore = create()(
  persist(
    (set, get) => ({
      currentTrack: null,
      currentSourceType: null,
      trackType: null,
      queue: [],
      history: [],
      isPlaying: false,
      currentTime: 0,
      bufferedTime: 0,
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
      lastPlayToggleAt: 0,

      play: (rawTrack, queueTracks) => {
        resumeAudioContext()
        const state = get()
        const track = normalizePlayerTrack(rawTrack)

        if (track) {
          const targetId = getTrackId(track)
          const currentId = getTrackId(state.currentTrack)
          const targetSource = track.sourceType
          const prevSource = resolveActiveSource(state)
          const isSourceSwitch = Boolean(prevSource && prevSource !== targetSource)

          const nextHistory =
            !isSourceSwitch && state.currentTrack && currentId !== targetId
              ? filterQueueForSource([...state.history.slice(-49), state.currentTrack], targetSource)
              : isSourceSwitch
                ? []
                : filterQueueForSource(state.history, targetSource)

          const nextQueue = Array.isArray(queueTracks)
            ? filterQueueForSource(queueTracks, targetSource, targetId)
            : isSourceSwitch
              ? []
              : filterQueueForSource(state.queue, targetSource, targetId)

          set({
            currentTrack: track,
            currentSourceType: targetSource,
            trackType: track.type,
            queue: nextQueue,
            history: nextHistory,
            isPlaying: true,
            currentTime: 0,
            bufferedTime: 0,
            duration: track.duration || 0,
            isBuffering: true,
            error: null,
            lastPlayToggleAt: Date.now(),
          })
          return
        }

        if (state.currentTrack) {
          const normalizedCurrent = normalizePlayerTrack(state.currentTrack)
          const activeSource = normalizedCurrent.sourceType
          set({
            currentTrack: normalizedCurrent,
            currentSourceType: activeSource,
            trackType: normalizedCurrent.type,
            queue: filterQueueForSource(state.queue, activeSource, getTrackId(normalizedCurrent)),
            isPlaying: true,
            error: null,
            lastPlayToggleAt: Date.now(),
          })
          return
        }

        if (state.queue.length > 0) {
          const first = normalizePlayerTrack(state.queue[0])
          if (!first) return
          const rest = filterQueueForSource(state.queue.slice(1), first.sourceType, getTrackId(first))
          set({
            currentTrack: first,
            currentSourceType: first.sourceType,
            trackType: first.type,
            queue: rest,
            isPlaying: true,
            currentTime: 0,
            bufferedTime: 0,
            duration: first.duration || 0,
            isBuffering: true,
            error: null,
          })
        }
      },

  pause: () => set({ isPlaying: false, lastPlayToggleAt: Date.now() }),

  togglePlay: () => {
    resumeAudioContext()
    const state = get()
    if (!state.currentTrack) {
      if (state.queue.length > 0) state.play()
      return
    }
    set({ isPlaying: !state.isPlaying, lastPlayToggleAt: Date.now() })
  },

  next: () => {
    const state = get()
    const current = normalizePlayerTrack(state.currentTrack)
    const activeSource = resolveActiveSource(state)
    const eligibleQueue = activeSource ? filterQueueForSource(state.queue, activeSource) : []
    const eligibleHistory = activeSource ? filterQueueForSource(state.history, activeSource) : []

    if (!current && eligibleQueue.length === 0) return

    if (eligibleQueue.length > 0) {
      const nextIndex = state.shuffleMode
        ? Math.floor(Math.random() * eligibleQueue.length)
        : 0
      const nextTrack = eligibleQueue[nextIndex]
      const remaining = eligibleQueue.filter((_, idx) => idx !== nextIndex)

      if (state.repeatMode === 'all' && current && current.sourceType === nextTrack.sourceType) {
        remaining.push(current)
      }

      set({
        currentTrack: nextTrack,
        currentSourceType: nextTrack.sourceType,
        trackType: nextTrack.type,
        queue: remaining,
        history:
          current && current.sourceType === nextTrack.sourceType
            ? [...eligibleHistory.slice(-49), current]
            : eligibleHistory,
        isPlaying: true,
        currentTime: 0,
        bufferedTime: 0,
        duration: nextTrack.duration || 0,
        isBuffering: true,
        error: null,
      })
      return
    }

    if (state.repeatMode === 'all') {
      const cycle = [...eligibleHistory, current].filter(Boolean)
      if (cycle.length > 0) {
        const [first, ...rest] = cycle
        set({
          currentTrack: first,
          currentSourceType: first.sourceType,
          trackType: first.type,
          queue: rest,
          history: [],
          isPlaying: true,
          currentTime: 0,
          bufferedTime: 0,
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
      queue: [],
      isPlaying: false,
      currentTime: 0,
      seekTarget: 0,
      seekVersion: state.seekVersion + 1,
    })
  },

  previous: () => {
    const state = get()
    const current = normalizePlayerTrack(state.currentTrack)
    if (!current) return

    const activeSource = current.sourceType
    const eligibleHistory = filterQueueForSource(state.history, activeSource)
    const eligibleQueue = filterQueueForSource(state.queue, activeSource, getTrackId(current))

    if (state.currentTime > 3 || eligibleHistory.length === 0) {
      set({
        currentTime: 0,
        seekTarget: 0,
        seekVersion: state.seekVersion + 1,
      })
      return
    }

    const prevTrack = eligibleHistory[eligibleHistory.length - 1]
    const nextHistory = eligibleHistory.slice(0, -1)
    const nextQueue = [current, ...eligibleQueue.filter((item) => getTrackId(item) !== getTrackId(prevTrack))]

    set({
      currentTrack: prevTrack,
      currentSourceType: prevTrack.sourceType,
      trackType: prevTrack.type,
      queue: nextQueue,
      history: nextHistory,
      isPlaying: true,
      currentTime: 0,
      bufferedTime: 0,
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
    const activeSource = resolveActiveSource(state)
    if (activeSource && track.sourceType !== activeSource) {
      return {
        added: false,
        rejected: true,
        reason: 'SOURCE_MISMATCH',
        message: 'Switch player to add this song.',
      }
    }
    if (getTrackId(state.currentTrack) === targetId) return { added: false }
    const scopedQueue = filterQueueForSource(state.queue, track.sourceType)
    if (scopedQueue.some((item) => getTrackId(item) === targetId)) return { added: false }
    set({
      currentSourceType: activeSource || track.sourceType,
      queue: [...scopedQueue, track],
    })
    return { added: true }
  },

  playNext: (rawTrack) => {
    const track = normalizePlayerTrack(rawTrack)
    if (!track) return { added: false, rejected: true }
    const targetId = getTrackId(track)
    const state = get()
    const activeSource = resolveActiveSource(state)

    if (!state.currentTrack && !activeSource) {
      set({
        currentTrack: track,
        currentSourceType: track.sourceType,
        trackType: track.type,
        queue: [],
        isPlaying: true,
        currentTime: 0,
        duration: track.duration || 0,
        isBuffering: true,
        error: null,
      })
      return { added: true }
    }

    if (activeSource && track.sourceType !== activeSource) {
      return {
        added: false,
        rejected: true,
        reason: 'SOURCE_MISMATCH',
        message: 'Switch player to add this song.',
      }
    }

    if (getTrackId(state.currentTrack) === targetId) return { added: false }
    const filtered = filterQueueForSource(state.queue, track.sourceType, targetId)
    set({
      currentSourceType: activeSource || track.sourceType,
      queue: [track, ...filtered],
    })
    return { added: true }
  },

  removeFromQueue: (trackId) =>
    set((state) => {
      const nextQueue = state.queue.filter((item) => getTrackId(item) !== trackId)
      return {
        queue: nextQueue,
        currentSourceType: state.currentTrack
          ? getTrackSourceType(state.currentTrack)
          : nextQueue.length > 0
            ? getTrackSourceType(nextQueue[0])
            : null,
      }
    }),

  reorderQueue: (nextQueue) =>
    set((state) => {
      if (!Array.isArray(nextQueue)) return state
      const activeSource = resolveActiveSource(state)
      const scoped = activeSource
        ? filterQueueForSource(nextQueue, activeSource, getTrackId(state.currentTrack))
        : nextQueue
      return { queue: scoped }
    }),

  jumpToQueueIndex: (index) => {
    const state = get()
    const current = normalizePlayerTrack(state.currentTrack)
    const activeSource = resolveActiveSource(state)
    const scoped = activeSource ? filterQueueForSource(state.queue, activeSource) : state.queue
    if (index < 0 || index >= scoped.length) return
    const target = scoped[index]
    const remaining = scoped.slice(index + 1)
    const nextHistory =
      current && current.sourceType === target.sourceType
        ? [...filterQueueForSource(state.history, target.sourceType).slice(-49), current]
        : state.history
    resumeAudioContext()
    set({
      currentTrack: target,
      currentSourceType: target.sourceType,
      trackType: target.type,
      queue: remaining,
      history: nextHistory,
      isPlaying: true,
      currentTime: 0,
      bufferedTime: 0,
      duration: target.duration || 0,
      isBuffering: true,
      error: null,
      lastPlayToggleAt: Date.now(),
    })
  },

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

  clearQueue: () =>
    set((state) => ({
      queue: [],
      currentSourceType: state.currentTrack ? getTrackSourceType(state.currentTrack) : null,
    })),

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

  setProgress: ({ currentTime, duration, bufferedTime }) =>
    set((state) => ({
      currentTime: currentTime ?? state.currentTime,
      duration: duration ?? state.duration,
      bufferedTime: bufferedTime ?? state.bufferedTime,
    })),

  setPlaybackStatus: (patch) => set(patch),

  resetPlayer: () =>
    set({
      currentTrack: null,
      currentSourceType: null,
      trackType: null,
      queue: [],
      history: [],
      isPlaying: false,
      currentTime: 0,
      bufferedTime: 0,
      duration: 0,
      isExpanded: false,
      isQueueOpen: false,
      isBuffering: false,
      error: null,
    }),
    }),
    {
      name: 'echo-player-queue',
      partialize: (state) => {
        const normalizedCurrent = state.currentTrack ? normalizePlayerTrack(state.currentTrack) : null
        const activeSource = normalizedCurrent?.sourceType || state.currentSourceType || null
        return {
          currentTrack: normalizedCurrent,
          currentSourceType: activeSource,
          trackType: normalizedCurrent?.type || state.trackType || null,
          queue: activeSource
            ? filterQueueForSource(state.queue, activeSource, getTrackId(normalizedCurrent))
            : [],
          history: activeSource ? filterQueueForSource(state.history, activeSource) : [],
          volume: state.volume,
          previousVolume: state.previousVolume,
          isMuted: state.isMuted,
          repeatMode: state.repeatMode,
          shuffleMode: state.shuffleMode,
        }
      },
      merge: (persistedState, currentState) => {
        const persisted = persistedState || {}
        const normalizedCurrent = persisted.currentTrack
          ? normalizePlayerTrack(persisted.currentTrack)
          : null
        const activeSource =
          normalizedCurrent?.sourceType ||
          persisted.currentSourceType ||
          getTrackSourceType(persisted.queue?.[0]) ||
          null
        return {
          ...currentState,
          ...persisted,
          currentTrack: normalizedCurrent,
          currentSourceType: activeSource,
          trackType: normalizedCurrent?.type || (activeSource === 'youtube' ? 'youtube' : activeSource ? 'audio' : null),
          queue: activeSource
            ? filterQueueForSource(persisted.queue, activeSource, getTrackId(normalizedCurrent))
            : [],
          history: activeSource ? filterQueueForSource(persisted.history, activeSource) : [],
        }
      },
    },
  ),
)
