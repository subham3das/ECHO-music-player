import { useEffect, useRef } from 'react'
import { API_URL, getStoredToken } from '../services/api.js'
import { getStreamUrl } from '../services/songService.js'
import { usePlayerStore } from '../store/playerStore.js'
import { useSettingsStore } from '../store/settingsStore.js'
import { getEchoMediaPlugin, isNativeAndroid } from '../utils/nativeBridge.js'

const ORIGIN_ROOT = API_URL.replace(/\/api\/?$/, '')

function resolveArtworkUrl(track) {
  const raw = track?.coverImage || track?.thumbnail || ''
  if (!raw) return ''
  if (/^(https?:|data:|blob:)/i.test(raw)) return raw
  if (raw.startsWith('/')) return `${ORIGIN_ROOT}${raw}`
  return raw
}

export function useAudioPlayer() {
  const audioRef = useRef(null)
  const loadedTrackIdRef = useRef(null)
  const nativeReportedPlayingRef = useRef(null)
  const nativeTrackIdRef = useRef(null)

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const queue = usePlayerStore((state) => state.queue)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const volume = usePlayerStore((state) => state.volume)
  const isMuted = usePlayerStore((state) => state.isMuted)
  const repeatMode = usePlayerStore((state) => state.repeatMode)
  const seekTarget = usePlayerStore((state) => state.seekTarget)
  const seekVersion = usePlayerStore((state) => state.seekVersion)
  const autoplay = useSettingsStore((state) => state.autoplay)

  // Web HTML5 audio path (inactive on native Android where EchoPlaybackService owns audio)
  useEffect(() => {
    if (isNativeAndroid()) return undefined

    const audio = new Audio()
    audio.preload = 'metadata'
    audio.crossOrigin = 'use-credentials'
    audioRef.current = audio

    const handleLoadedMetadata = () => {
      if (usePlayerStore.getState().currentTrack?.type !== 'audio') return
      const duration = Number.isFinite(audio.duration) ? audio.duration : 0
      usePlayerStore.getState().setProgress({ duration })
      usePlayerStore.getState().setPlaybackStatus({ isBuffering: false })
    }

    const handleTimeUpdate = () => {
      if (usePlayerStore.getState().currentTrack?.type !== 'audio') return
      usePlayerStore.getState().setProgress({ currentTime: audio.currentTime || 0 })
    }

    const handleWaiting = () => {
      if (usePlayerStore.getState().currentTrack?.type !== 'audio') return
      usePlayerStore.getState().setPlaybackStatus({ isBuffering: true })
    }

    const handleCanPlay = () => {
      if (usePlayerStore.getState().currentTrack?.type !== 'audio') return
      usePlayerStore.getState().setPlaybackStatus({ isBuffering: false, error: null })
    }

    const handleEnded = () => {
      const state = usePlayerStore.getState()
      if (state.currentTrack?.type !== 'audio') return
      if (state.repeatMode === 'one') {
        audio.currentTime = 0
        audio.play().catch(() => {})
        return
      }
      if (!useSettingsStore.getState().autoplay) {
        state.pause()
        return
      }
      state.next()
    }

    const handleError = () => {
      if (!audio.src || usePlayerStore.getState().currentTrack?.type !== 'audio') return
      usePlayerStore.getState().setPlaybackStatus({
        isBuffering: false,
        isPlaying: false,
        error: 'Unable to stream this track. Check your connection or audio format.',
      })
    }

    audio.addEventListener('loadedmetadata', handleLoadedMetadata)
    audio.addEventListener('timeupdate', handleTimeUpdate)
    audio.addEventListener('waiting', handleWaiting)
    audio.addEventListener('canplay', handleCanPlay)
    audio.addEventListener('playing', handleCanPlay)
    audio.addEventListener('ended', handleEnded)
    audio.addEventListener('error', handleError)

    return () => {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata)
      audio.removeEventListener('timeupdate', handleTimeUpdate)
      audio.removeEventListener('waiting', handleWaiting)
      audio.removeEventListener('canplay', handleCanPlay)
      audio.removeEventListener('playing', handleCanPlay)
      audio.removeEventListener('ended', handleEnded)
      audio.removeEventListener('error', handleError)
      audioRef.current = null
    }
  }, [])

  // Native Android Foreground Service listeners & Recents-kill state restoration
  useEffect(() => {
    const plugin = getEchoMediaPlugin()
    if (!plugin) return undefined

    const statusSub = plugin.addListener('playbackStatus', (status) => {
      if (!status) return
      const store = usePlayerStore.getState()
      const activeId = store.currentTrack?.id || store.currentTrack?._id
      if (!store.currentTrack || store.currentTrack.type !== 'audio') return
      if (status.trackId && activeId !== status.trackId) return

      nativeReportedPlayingRef.current = Boolean(status.isPlaying)
      store.setProgress({
        currentTime: Number(status.currentTime) || 0,
        ...(Number(status.duration) > 0 ? { duration: Number(status.duration) } : {}),
      })
      store.setPlaybackStatus({
        isBuffering: Boolean(status.isBuffering),
        isPlaying: Boolean(status.isPlaying),
        error: status.error || null,
      })
    })

    const trackChangedSub = plugin.addListener('nativeTrackChanged', () => {
      plugin
        .getPlaybackSnapshot()
        .then((snap) => {
          if (!snap?.hasTrack || snap.trackType !== 'audio') return
          nativeTrackIdRef.current = snap.trackId
          nativeReportedPlayingRef.current = Boolean(snap.isPlaying)
          usePlayerStore.setState((prev) => ({
            currentTrack: {
              id: snap.trackId,
              _id: snap.trackId,
              type: 'audio',
              title: snap.title || 'Echo',
              artist: snap.artist || 'Unknown Artist',
              album: snap.album || '',
              coverImage: snap.artworkUrl || '',
              thumbnail: snap.artworkUrl || '',
              duration: snap.durationSec || 0,
            },
            trackType: 'audio',
            queue: prev.queue.filter((item) => (item.id || item._id) !== snap.trackId),
            isPlaying: Boolean(snap.isPlaying),
            currentTime: snap.currentTimeSec || 0,
            duration: snap.durationSec || 0,
            isBuffering: false,
            error: null,
          }))
        })
        .catch(() => {})
    })

    if (!usePlayerStore.getState().currentTrack) {
      plugin
        .getPlaybackSnapshot()
        .then((snap) => {
          if (!snap?.hasTrack || snap.trackType !== 'audio' || usePlayerStore.getState().currentTrack) {
            return
          }
          nativeTrackIdRef.current = snap.trackId
          nativeReportedPlayingRef.current = Boolean(snap.isPlaying)
          usePlayerStore.setState({
            currentTrack: {
              id: snap.trackId,
              _id: snap.trackId,
              type: 'audio',
              title: snap.title || 'Echo',
              artist: snap.artist || 'Unknown Artist',
              album: snap.album || '',
              coverImage: snap.artworkUrl || '',
              thumbnail: snap.artworkUrl || '',
              duration: snap.durationSec || 0,
            },
            trackType: 'audio',
            isPlaying: Boolean(snap.isPlaying),
            currentTime: snap.currentTimeSec || 0,
            duration: snap.durationSec || 0,
            isBuffering: false,
            error: null,
          })
        })
        .catch(() => {})
    }

    return () => {
      statusSub.then((h) => h?.remove?.()).catch(() => {})
      trackChangedSub.then((h) => h?.remove?.()).catch(() => {})
    }
  }, [])

  // Web audio source & playback sync
  useEffect(() => {
    if (isNativeAndroid()) return

    const audio = audioRef.current
    if (!audio) return

    if (!currentTrack || currentTrack.type !== 'audio') {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      loadedTrackIdRef.current = null
      return
    }

    const trackId = currentTrack.id || currentTrack._id
    if (loadedTrackIdRef.current !== trackId) {
      loadedTrackIdRef.current = trackId
      audio.src = getStreamUrl(trackId)
      audio.load()
    }

    if (isPlaying) {
      audio.play().catch(() => {
        usePlayerStore.getState().setPlaybackStatus({
          isPlaying: false,
          isBuffering: false,
        })
      })
    } else {
      audio.pause()
    }
  }, [currentTrack, isPlaying])

  // Native Android audio playback sync
  useEffect(() => {
    const plugin = getEchoMediaPlugin()
    if (!plugin) return

    if (!currentTrack || currentTrack.type !== 'audio') {
      if (nativeTrackIdRef.current) {
        nativeTrackIdRef.current = null
        nativeReportedPlayingRef.current = null
        plugin.stopService().catch(() => {})
      }
      return
    }

    const trackId = currentTrack.id || currentTrack._id
    const effectiveVol = isMuted ? 0 : volume
    if (nativeTrackIdRef.current !== trackId) {
      nativeTrackIdRef.current = trackId
      nativeReportedPlayingRef.current = Boolean(isPlaying)
      plugin
        .playAudioTrack({
          trackId,
          streamUrl: getStreamUrl(trackId),
          authToken: getStoredToken() || '',
          title: currentTrack.title || 'Echo',
          artist: currentTrack.artist || 'Unknown Artist',
          album: currentTrack.album || '',
          artworkUrl: resolveArtworkUrl(currentTrack),
          durationMs: Math.round((currentTrack.duration || 0) * 1000),
          positionMs: Math.round((usePlayerStore.getState().currentTime || 0) * 1000),
          volume: effectiveVol,
          repeatMode,
          autoplay,
          isPlaying: Boolean(isPlaying),
        })
        .catch(() => {})
      return
    }

    if (nativeReportedPlayingRef.current !== Boolean(isPlaying)) {
      nativeReportedPlayingRef.current = Boolean(isPlaying)
      plugin.setNativePlaybackState({ isPlaying: Boolean(isPlaying) }).catch(() => {})
    }
  }, [currentTrack, isPlaying, isMuted, volume, repeatMode, autoplay])

  // Seek sync (Web & Native Android)
  useEffect(() => {
    if (seekVersion === 0 || currentTrack?.type !== 'audio') return
    if (isNativeAndroid()) {
      const plugin = getEchoMediaPlugin()
      plugin?.setNativePlaybackState({ seekMs: Math.round(seekTarget * 1000) }).catch(() => {})
      return
    }
    const audio = audioRef.current
    if (!audio) return
    audio.currentTime = seekTarget
  }, [seekTarget, seekVersion, currentTrack])

  // Volume sync (Web & Native Android)
  useEffect(() => {
    const nextVol = isMuted ? 0 : volume
    if (isNativeAndroid()) {
      const plugin = getEchoMediaPlugin()
      if (currentTrack?.type === 'audio') {
        plugin?.setNativePlaybackState({ volume: nextVol }).catch(() => {})
      }
      return
    }
    const audio = audioRef.current
    if (!audio) return
    audio.volume = nextVol
  }, [volume, isMuted, currentTrack])

  // Queue + Repeat + Autoplay sync to background service (survives Recents UI swipe)
  useEffect(() => {
    const plugin = getEchoMediaPlugin()
    if (!plugin) return
    const serialized = (queue || [])
      .filter((item) => item?.type === 'audio')
      .slice(0, 40)
      .map((item) => {
        const id = item.id || item._id
        return {
          id,
          type: 'audio',
          streamUrl: getStreamUrl(id),
          title: item.title || 'Echo',
          artist: item.artist || 'Unknown Artist',
          album: item.album || '',
          artworkUrl: resolveArtworkUrl(item),
          durationMs: Math.round((item.duration || 0) * 1000),
        }
      })

    plugin
      .syncQueue({
        queueJson: JSON.stringify(serialized),
        authToken: getStoredToken() || '',
        repeatMode,
        autoplay,
      })
      .catch(() => {})
  }, [queue, repeatMode, autoplay])

  return audioRef
}
