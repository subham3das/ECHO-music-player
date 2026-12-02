import { useEffect, useRef } from 'react'
import { API_URL } from '../services/api.js'
import { usePlayerStore } from '../store/playerStore.js'
import { getEchoMediaPlugin, isNativeAndroid } from '../utils/nativeBridge.js'

const ORIGIN_ROOT = API_URL.replace(/\/api\/?$/, '')

function resolveArtworkUrl(track) {
  const raw = track?.coverImage || track?.thumbnail || ''
  if (!raw) return ''
  if (/^(https?:|data:|blob:)/i.test(raw)) return raw
  if (raw.startsWith('/')) return `${ORIGIN_ROOT}${raw}`
  return raw
}

export function useMediaSession() {
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const duration = usePlayerStore((state) => state.duration)

  const preDuckVolumeRef = useRef(null)

  // Register Web MediaSession & native EchoMedia hardware actions for unified Echo playback
  useEffect(() => {
    if (typeof window === 'undefined') return undefined

    const handleAction = (action, positionMs) => {
      const store = usePlayerStore.getState()
      if (!store.currentTrack) return

      if (action === 'play') {
        if (!store.isPlaying) store.play()
      } else if (action === 'pause') {
        if (store.isPlaying) store.pause()
      } else if (action === 'next') {
        store.next()
      } else if (action === 'previous') {
        store.previous()
      } else if (action === 'seek' && typeof positionMs === 'number') {
        store.seek(positionMs / 1000)
      } else if (action === 'duck') {
        if (preDuckVolumeRef.current === null) {
          preDuckVolumeRef.current = store.volume
        }
        store.setVolume(Math.min(store.volume, 0.25))
      } else if (action === 'unduck') {
        if (preDuckVolumeRef.current !== null) {
          const restore = preDuckVolumeRef.current
          preDuckVolumeRef.current = null
          store.setVolume(restore)
        }
      }
    }

    const mediaSession = window.navigator?.mediaSession
    if (mediaSession) {
      const safeSetHandler = (key, fn) => {
        try {
          mediaSession.setActionHandler(key, fn)
        } catch {
          // Unsupported action handler in current WebView
        }
      }
      safeSetHandler('play', () => handleAction('play'))
      safeSetHandler('pause', () => handleAction('pause'))
      safeSetHandler('nexttrack', () => handleAction('next'))
      safeSetHandler('previoustrack', () => handleAction('previous'))
      safeSetHandler('seekto', (details) => {
        if (typeof details?.seekTime === 'number') {
          usePlayerStore.getState().seek(details.seekTime)
        }
      })
    }

    const plugin = getEchoMediaPlugin()
    let pluginListenerPromise = null
    if (plugin) {
      pluginListenerPromise = plugin.addListener('mediaAction', (event) => {
        handleAction(event?.action, event?.positionMs)
      })
    }

    return () => {
      if (mediaSession) {
        ;['play', 'pause', 'nexttrack', 'previoustrack', 'seekto'].forEach((key) => {
          try {
            mediaSession.setActionHandler(key, null)
          } catch {
            // Ignore cleanup failure
          }
        })
      }
      pluginListenerPromise?.then((handle) => handle?.remove?.()).catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const hasTrack = Boolean(currentTrack)
    const artworkUrl = resolveArtworkUrl(currentTrack)
    const title = currentTrack?.title || 'Echo'
    const artist = currentTrack?.artist || currentTrack?.channel || 'Unknown Artist'
    const album = currentTrack?.album || ''
    const durationSec = Number.isFinite(duration) && duration > 0 ? duration : 0
    const rawTime = usePlayerStore.getState().currentTime
    const positionSec = Number.isFinite(rawTime) && rawTime >= 0 ? rawTime : 0

    const mediaSession = window.navigator?.mediaSession
    if (mediaSession) {
      if (!hasTrack) {
        mediaSession.metadata = null
        mediaSession.playbackState = 'none'
      } else {
        if (typeof window.MediaMetadata === 'function') {
          mediaSession.metadata = new window.MediaMetadata({
            title,
            artist,
            album,
            artwork: artworkUrl ? [{ src: artworkUrl }] : [],
          })
        }
        mediaSession.playbackState = isPlaying ? 'playing' : 'paused'
        if (typeof mediaSession.setPositionState === 'function' && durationSec > 0) {
          try {
            mediaSession.setPositionState({
              duration: durationSec,
              playbackRate: isPlaying ? 1 : 0,
              position: Math.min(positionSec, durationSec),
            })
          } catch {
            // Ignore invalid position state
          }
        }
      }
    }

    if (isNativeAndroid() && !hasTrack) {
      getEchoMediaPlugin()?.stopService().catch(() => {})
    }
  }, [currentTrack, isPlaying, duration])
}
