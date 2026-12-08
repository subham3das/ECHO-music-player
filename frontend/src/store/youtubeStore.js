import { create } from 'zustand'
import * as youtubeService from '../services/youtubeService.js'
import { getErrorMessage } from '../utils/errors.js'

const RECENT_SEARCHES_KEY = 'echo-yt-recent-searches'
const SEARCH_CACHE_TTL_MS = 3 * 60 * 1000
const ECHO_MIX_CACHE_TTL_MS = 10 * 60 * 1000
const MAX_SEARCH_CACHE_ENTRIES = 25

let inFlightYoutubeFetch = null
let inFlightEchoMixFetch = null
let inFlightDailyMixFetch = null
const youtubeSearchCache = new Map()

function readRecentSearches() {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.slice(0, 6) : []
  } catch {
    return []
  }
}

function writeRecentSearches(items) {
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(items.slice(0, 6)))
  } catch {
    // Ignore storage quota issues
  }
}

function mergeUniqueTracks(incoming, existing) {
  const seen = new Set(incoming.map((item) => item._id || item.id))
  return [...incoming, ...existing.filter((item) => !seen.has(item._id || item.id))]
}

function reconcileResultsWithTracks(results, tracks) {
  if (!Array.isArray(results) || results.length === 0) return results || []
  const byYoutubeId = new Map()
  for (const t of tracks || []) {
    if (t?.youtubeId && !byYoutubeId.has(t.youtubeId)) {
      byYoutubeId.set(t.youtubeId, t)
    }
  }
  return results.map((item) => {
    const matched = item.existingSong || byYoutubeId.get(item.youtubeId) || null
    if (!matched) return item
    return {
      ...item,
      alreadyExists: true,
      existingSong: matched,
    }
  })
}

export const useYoutubeStore = create((set, get) => ({
  tracks: [],
  currentYoutubeTrack: null,
  hasLoaded: false,
  isLoading: false,
  error: null,
  searchQuery: '',
  searchResults: [],
  recentSearches: readRecentSearches(),
  isSearching: false,
  searchError: null,
  echoMix: [],
  echoMixSeeds: [],
  echoMixFetchedAt: 0,
  isEchoMixLoading: false,
  echoMixError: null,
  dailyMixes: [],
  dailyMixDate: '',
  isDailyMixesLoading: false,

  setCurrentYoutubeTrack: (track) => set({ currentYoutubeTrack: track }),

  clearTracks: () => {
    inFlightYoutubeFetch = null
    inFlightEchoMixFetch = null
    inFlightDailyMixFetch = null
    youtubeSearchCache.clear()
    set({
      tracks: [],
      currentYoutubeTrack: null,
      hasLoaded: false,
      isLoading: false,
      error: null,
      searchQuery: '',
      searchResults: [],
      isSearching: false,
      searchError: null,
      echoMix: [],
      echoMixSeeds: [],
      echoMixFetchedAt: 0,
      isEchoMixLoading: false,
      echoMixError: null,
      dailyMixes: [],
      dailyMixDate: '',
      isDailyMixesLoading: false,
    })
  },

  fetchDailyMixes: async ({ refresh = false } = {}) => {
    const today = new Date().toISOString().slice(0, 10)
    const state = get()
    if (!refresh && state.dailyMixes.length > 0 && state.dailyMixDate === today) {
      return state.dailyMixes
    }
    if (inFlightDailyMixFetch && !refresh) return inFlightDailyMixFetch

    set({ isDailyMixesLoading: true })
    const req = youtubeService
      .getDailyMixes()
      .then((data) => {
        const mixes = data?.mixes || []
        set({
          dailyMixes: mixes,
          dailyMixDate: data?.dateKey || today,
          isDailyMixesLoading: false,
        })
        return mixes
      })
      .catch((error) => {
        set({ isDailyMixesLoading: false })
        throw error
      })
      .finally(() => {
        if (inFlightDailyMixFetch === req) inFlightDailyMixFetch = null
      })

    inFlightDailyMixFetch = req
    return req
  },

  fetchEchoMix: async ({ refresh = false, limit = 12, excludeYoutubeId = '' } = {}) => {
    const state = get()
    if (!refresh && state.echoMix.length > 0 && Date.now() - state.echoMixFetchedAt < ECHO_MIX_CACHE_TTL_MS) {
      return excludeYoutubeId
        ? state.echoMix.filter((t) => t.youtubeId !== excludeYoutubeId)
        : state.echoMix
    }
    if (inFlightEchoMixFetch && !refresh) return inFlightEchoMixFetch

    const prevIds = refresh
      ? state.echoMix.map((t) => t.youtubeId).filter(Boolean).slice(0, 18)
      : []

    set({ isEchoMixLoading: true, echoMixError: null })
    const req = youtubeService
      .getEchoMix({
        ...(refresh ? { refresh: '1' } : {}),
        ...(excludeYoutubeId ? { excludeYoutubeId } : {}),
        ...(prevIds.length > 0 ? { excludeIds: prevIds.join(',') } : {}),
        limit,
      })
      .then((data) => {
        const synced = reconcileResultsWithTracks(data?.tracks || [], get().tracks)
        const seeds =
          Array.isArray(data?.seeds) && data.seeds.length > 0
            ? data.seeds
            : data?.basedOn
              ? String(data.basedOn).split(' · ').filter(Boolean)
              : []
        set({
          echoMix: synced,
          echoMixSeeds: seeds,
          echoMixFetchedAt: Date.now(),
          isEchoMixLoading: false,
          echoMixError: null,
        })
        return synced
      })
      .catch((error) => {
        set({
          isEchoMixLoading: false,
          echoMixError: getErrorMessage(error, 'Unable to load Echo Mix right now.'),
        })
        throw error
      })
      .finally(() => {
        if (inFlightEchoMixFetch === req) inFlightEchoMixFetch = null
      })

    inFlightEchoMixFetch = req
    return req
  },

  clearSearch: () =>
    set({
      searchQuery: '',
      searchResults: [],
      isSearching: false,
      searchError: null,
    }),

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

  searchYoutube: async (rawQuery) => {
    const query = String(rawQuery || '').trim()
    if (!query) {
      get().clearSearch()
      return []
    }

    const nextRecent = [
      query,
      ...get().recentSearches.filter((q) => q.toLowerCase() !== query.toLowerCase()),
    ].slice(0, 6)
    writeRecentSearches(nextRecent)

    const cacheKey = query.toLowerCase()
    const cached = youtubeSearchCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now()) {
      const reconciled = reconcileResultsWithTracks(cached.results, get().tracks)
      set({
        searchQuery: query,
        searchResults: reconciled,
        recentSearches: nextRecent,
        isSearching: false,
        searchError: null,
      })
      return reconciled
    }

    set({
      searchQuery: query,
      recentSearches: nextRecent,
      isSearching: true,
      searchError: null,
    })

    try {
      const results = await youtubeService.searchYoutubeVideos(query, 15)
      const reconciled = reconcileResultsWithTracks(results || [], get().tracks)
      if (youtubeSearchCache.size >= MAX_SEARCH_CACHE_ENTRIES) {
        const oldestKey = youtubeSearchCache.keys().next().value
        if (oldestKey !== undefined) youtubeSearchCache.delete(oldestKey)
      }
      youtubeSearchCache.set(cacheKey, {
        expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
        results: reconciled,
      })

      if (get().searchQuery.toLowerCase() === cacheKey) {
        set({
          searchResults: reconciled,
          isSearching: false,
          searchError: null,
        })
      }
      return reconciled
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to search YouTube.')
      if (get().searchQuery.toLowerCase() === cacheKey) {
        set({ isSearching: false, searchError: message })
      }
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
        const incomingByYtId = new Map()
        for (const item of incoming) {
          if (item?.youtubeId) incomingByYtId.set(item.youtubeId, item)
        }

        const markAdded = (rows) =>
          (rows || []).map((row) => {
            const match = incomingByYtId.get(row.youtubeId)
            return match ? { ...row, alreadyExists: true, existingSong: match } : row
          })

        for (const [key, entry] of youtubeSearchCache.entries()) {
          youtubeSearchCache.set(key, {
            ...entry,
            results: markAdded(entry.results),
          })
        }

        set((state) => ({
          tracks: mergeUniqueTracks(incoming, state.tracks),
          searchResults: markAdded(state.searchResults),
          echoMix: markAdded(state.echoMix),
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
      const patchSong = (item) => ((item?._id || item?.id) === targetId ? { ...item, ...song } : item)
      return {
        tracks: state.tracks.map(patchSong),
        currentYoutubeTrack: patchSong(state.currentYoutubeTrack),
        searchResults: state.searchResults.map((row) =>
          (row.existingSong?._id || row.existingSong?.id) === targetId
            ? { ...row, existingSong: { ...row.existingSong, ...song } }
            : row,
        ),
      }
    }),

  deleteTrack: async (id) => {
    set({ error: null })
    try {
      await youtubeService.deleteYoutubeTrack(id)

      const unmarkDeleted = (rows) =>
        (rows || []).map((row) =>
          (row.existingSong?._id || row.existingSong?.id) === id
            ? { ...row, alreadyExists: false, existingSong: null }
            : row,
        )

      for (const [key, entry] of youtubeSearchCache.entries()) {
        youtubeSearchCache.set(key, {
          ...entry,
          results: unmarkDeleted(entry.results),
        })
      }

      set((state) => ({
        tracks: state.tracks.filter((item) => (item._id || item.id) !== id),
        currentYoutubeTrack:
          (state.currentYoutubeTrack?._id || state.currentYoutubeTrack?.id) === id
            ? null
            : state.currentYoutubeTrack,
        searchResults: unmarkDeleted(state.searchResults),
        echoMix: unmarkDeleted(state.echoMix),
      }))
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to delete YouTube track.')
      set({ error: message })
      throw error
    }
  },
}))
