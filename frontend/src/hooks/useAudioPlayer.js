import { useEffect, useRef } from 'react'
import { getStoredToken } from '../services/api.js'
import { getAuthenticatedStreamUrl, getStreamUrl } from '../services/songService.js'
import { useAuthStore } from '../store/authStore.js'
import { usePlayerStore } from '../store/playerStore.js'
import { useSettingsStore } from '../store/settingsStore.js'
import { useSleepTimerStore } from '../store/sleepTimerStore.js'
import { resolveArtworkUrl } from '../utils/artwork.js'
import { connectAudioAnalyser, resumeAudioContext } from '../utils/audioReactive.js'
import { handleTrackPlaybackEnded } from '../utils/autoMix.js'
import { getEchoMediaPlugin, isNativeAndroid } from '../utils/nativeBridge.js'
import { getTrackSourceType } from '../utils/trackSource.js'

export function useAudioPlayer() {
  const audioRef = useRef(null)
  const loadedTrackIdRef = useRef(null)
  const objectUrlRef = useRef(null)
  const fetchAbortRef = useRef(null)
  const nativeReportedPlayingRef = useRef(null)
  const nativeTrackIdRef = useRef(null)

  const revokeObjectUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = null
    }
  }

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const queue = usePlayerStore((state) => state.queue)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const volume = usePlayerStore((state) => state.volume)
  const isMuted = usePlayerStore((state) => state.isMuted)
  const repeatMode = usePlayerStore((state) => state.repeatMode)
  const seekTarget = usePlayerStore((state) => state.seekTarget)
  const seekVersion = usePlayerStore((state) => state.seekVersion)
  const autoplay = useSettingsStore((state) => state.autoplay)
  const fadeMultiplier = useSleepTimerStore((state) => state.fadeMultiplier)

  // Web HTML5 audio path (inactive on native Android where EchoPlaybackService owns audio)
  useEffect(() => {
    if (isNativeAndroid()) return undefined

    const audio = new Audio()
    audio.crossOrigin = 'anonymous'
    audio.preload = 'metadata'
    audioRef.current = audio
    connectAudioAnalyser(audio)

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
      if (useSleepTimerStore.getState().mode === 'end_of_song') {
        handleTrackPlaybackEnded(state.currentTrack).catch(() => {})
        return
      }
      if (state.repeatMode === 'one') {
        audio.currentTime = 0
        audio.play().catch(() => {})
        return
      }
      handleTrackPlaybackEnded(state.currentTrack).catch(() => {})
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
      fetchAbortRef.current?.abort()
      fetchAbortRef.current = null
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      revokeObjectUrl()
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

      const recentlyToggled = Date.now() - (store.lastPlayToggleAt || 0) < 900
      const resolvedPlaying = recentlyToggled ? store.isPlaying : Boolean(status.isPlaying)
      nativeReportedPlayingRef.current = resolvedPlaying
      store.setProgress({
        currentTime: Number(status.currentTime) || 0,
        ...(Number(status.duration) > 0 ? { duration: Number(status.duration) } : {}),
      })
      store.setPlaybackStatus({
        isBuffering: Boolean(status.isBuffering),
        isPlaying: resolvedPlaying,
        error: status.error || null,
      })

      const timerResult = useSleepTimerStore.getState().evaluateTimer()
      if (timerResult.expired) {
        store.pause()
        plugin.setNativePlaybackState({ isPlaying: false }).catch(() => {})
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('echo:sleep-timer-expired'))
        }
      }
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
              sourceType: 'uploaded',
              title: snap.title || 'Echo',
              artist: snap.artist || 'Unknown Artist',
              album: snap.album || '',
              coverImage: snap.artworkUrl || '',
              thumbnail: snap.artworkUrl || '',
              duration: snap.durationSec || 0,
            },
            currentSourceType: 'uploaded',
            trackType: 'audio',
            queue: prev.queue.filter(
              (item) =>
                getTrackSourceType(item) === 'uploaded' && (item.id || item._id) !== snap.trackId,
            ),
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
              sourceType: 'uploaded',
              title: snap.title || 'Echo',
              artist: snap.artist || 'Unknown Artist',
              album: snap.album || '',
              coverImage: snap.artworkUrl || '',
              thumbnail: snap.artworkUrl || '',
              duration: snap.durationSec || 0,
            },
            currentSourceType: 'uploaded',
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

  // Web progressive audio streaming via short-lived signed stream URL (HTTP 206 Range ready)
  useEffect(() => {
    if (isNativeAndroid()) return

    const audio = audioRef.current
    if (!audio) return

    if (!currentTrack || currentTrack.type !== 'audio') {
      fetchAbortRef.current?.abort()
      fetchAbortRef.current = null
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      revokeObjectUrl()
      loadedTrackIdRef.current = null
      return
    }

    const trackId = currentTrack.id || currentTrack._id
    if (loadedTrackIdRef.current !== trackId) {
      loadedTrackIdRef.current = trackId
      fetchAbortRef.current?.abort()
      const controller = new AbortController()
      fetchAbortRef.current = controller

      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      revokeObjectUrl()
      usePlayerStore.getState().setPlaybackStatus({ isBuffering: true, error: null })

      ;(async () => {
        try {
          const signedUrl = await getAuthenticatedStreamUrl(trackId)
          if (controller.signal.aborted || loadedTrackIdRef.current !== trackId) return
          const streamUrl = signedUrl || getStreamUrl(trackId)
          if (!streamUrl) {
            throw new Error('Backend unavailable. Please check your internet connection.')
          }

          audio.src = streamUrl
          audio.load()

          if (usePlayerStore.getState().isPlaying) {
            resumeAudioContext()
            audio.play().catch(() => {
              usePlayerStore.getState().setPlaybackStatus({
                isPlaying: false,
                isBuffering: false,
              })
            })
          } else {
            usePlayerStore.getState().setPlaybackStatus({ isBuffering: false })
          }
        } catch (err) {
          if (controller.signal.aborted || err?.name === 'AbortError') return
          loadedTrackIdRef.current = null
          usePlayerStore.getState().setPlaybackStatus({
            isBuffering: false,
            isPlaying: false,
            error:
              err?.message || 'Unable to stream this track. Check your connection or audio format.',
          })
        }
      })()
      return
    }

    if (!audio.src) return

    if (isPlaying) {
      resumeAudioContext()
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

  // Native Android audio playback sync (requests short-lived signed stream URL for MediaPlayer)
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
    const effectiveVol = (isMuted ? 0 : volume) * useSleepTimerStore.getState().fadeMultiplier
    const authToken = getStoredToken() || useAuthStore.getState().token || ''
    if (nativeTrackIdRef.current !== trackId) {
      nativeTrackIdRef.current = trackId
      nativeReportedPlayingRef.current = Boolean(isPlaying)
      usePlayerStore.getState().setPlaybackStatus({ isBuffering: true, error: null })

      ;(async () => {
        try {
          const streamUrl = await getAuthenticatedStreamUrl(trackId)
          if (nativeTrackIdRef.current !== trackId) return
          await plugin.playAudioTrack({
            trackId,
            streamUrl,
            authToken,
            title: currentTrack.title || 'Echo',
            artist: currentTrack.artist || 'Unknown Artist',
            album: currentTrack.album || '',
            artworkUrl: resolveArtworkUrl(currentTrack),
            durationMs: Math.round((currentTrack.duration || 0) * 1000),
            positionMs: Math.round((usePlayerStore.getState().currentTime || 0) * 1000),
            volume: effectiveVol,
            repeatMode,
            autoplay,
            isPlaying: Boolean(usePlayerStore.getState().isPlaying),
          })
        } catch (err) {
          if (nativeTrackIdRef.current !== trackId) return
          nativeTrackIdRef.current = null
          usePlayerStore.getState().setPlaybackStatus({
            isBuffering: false,
            isPlaying: false,
            error: err?.message || 'Unable to stream this track.',
          })
        }
      })()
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

  // Volume sync (Web & Native Android, applies Sleep Timer fade multiplier)
  useEffect(() => {
    const nextVol = (isMuted ? 0 : volume) * fadeMultiplier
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
  }, [volume, isMuted, fadeMultiplier, currentTrack])

  // Queue + Repeat + Autoplay sync to background service (survives Recents UI swipe)
  useEffect(() => {
    const plugin = getEchoMediaPlugin()
    if (!plugin) return
    const serialized = (queue || [])
      .filter((item) => item?.type === 'audio' && getTrackSourceType(item) === 'uploaded')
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
        authToken: getStoredToken() || useAuthStore.getState().token || '',
        repeatMode,
        autoplay,
      })
      .catch(() => {})
  }, [queue, repeatMode, autoplay])

  return audioRef
}
