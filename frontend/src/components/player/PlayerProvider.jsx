import { useCallback, useEffect, useRef } from 'react'
import { useToast } from '../../hooks/useToast'
import { useAudioPlayer } from '../../hooks/useAudioPlayer'
import { useMediaSession } from '../../hooks/useMediaSession'
import { recordSongPlay, updateSongProgress } from '../../services/songService.js'
import { useFavoriteStore } from '../../store/favoriteStore.js'
import { useLibraryStore } from '../../store/libraryStore.js'
import { usePlayerStore } from '../../store/playerStore.js'
import { useSleepTimerStore } from '../../store/sleepTimerStore.js'
import { isMongoObjectId } from '../../utils/mongoId.js'
import { BackgroundPermissionPrompt } from './BackgroundPermissionPrompt'
import { DesktopPlayerShell } from './DesktopPlayerShell'
import { ExpandedPlayer } from './ExpandedPlayer'
import { FloatingPlayer } from './FloatingPlayer'
import { MiniPlayer } from './MiniPlayer'
import { Queue } from './Queue'
import { YoutubePlayer } from './YoutubePlayer'

function isEditableTarget(target) {
  if (!target) return false
  const tag = target.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  )
}

export function PlayerProvider({ children }) {
  useAudioPlayer()
  useMediaSession()
  const toast = useToast()

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const sleepMode = useSleepTimerStore((state) => state.mode)
  const lastRecordedKeyRef = useRef('')
  const lastSyncedProgressRef = useRef({ trackId: '', sec: -1, at: 0 })

  const notifySleepExpired = useCallback(() => {
    toast.info('Sleep timer ended', 'Playback has stopped.')
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification('Echo Sleep Timer', {
          body: 'Sleep timer ended — playback stopped.',
        })
      } catch {
        // Ignore browsers blocking foreground constructor Notification
      }
    }
  }, [toast])

  useEffect(() => {
    const onExpiredEvent = () => notifySleepExpired()
    window.addEventListener('echo:sleep-timer-expired', onExpiredEvent)
    return () => window.removeEventListener('echo:sleep-timer-expired', onExpiredEvent)
  }, [notifySleepExpired])

  useEffect(() => {
    if (sleepMode !== 'duration') return undefined

    const checkTimer = () => {
      const result = useSleepTimerStore.getState().evaluateTimer()
      if (result.expired) {
        usePlayerStore.getState().pause()
        notifySleepExpired()
      }
    }

    checkTimer()
    const timerId = setInterval(checkTimer, 1000)
    const onVisibility = () => {
      if (!document.hidden) checkTimer()
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      clearInterval(timerId)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [sleepMode, notifySleepExpired])

  useEffect(() => {
    const trackId = currentTrack?.id || currentTrack?._id
    if (!trackId || !isPlaying || !isMongoObjectId(trackId)) return
    if (lastRecordedKeyRef.current === trackId) return
    lastRecordedKeyRef.current = trackId
    recordSongPlay(trackId).catch(() => {})
  }, [currentTrack, isPlaying])

  useEffect(() => {
    const trackId = currentTrack?.id || currentTrack?._id
    if (!trackId || !isMongoObjectId(trackId)) return undefined

    const flushProgress = (force = false) => {
      const sec = Math.floor(usePlayerStore.getState().currentTime || 0)
      if (sec < 3) return
      const prev = lastSyncedProgressRef.current
      const now = Date.now()
      if (!force && prev.trackId === trackId && (Math.abs(sec - prev.sec) < 10 || now - prev.at < 14000)) {
        return
      }
      lastSyncedProgressRef.current = { trackId, sec, at: now }
      updateSongProgress(trackId, sec).catch(() => {})
    }

    if (!isPlaying) {
      flushProgress(true)
      return undefined
    }

    const intervalId = setInterval(() => flushProgress(false), 15000)
    return () => {
      clearInterval(intervalId)
      flushProgress(true)
    }
  }, [currentTrack, isPlaying])

  useEffect(() => {
    if (!currentTrack) {
      lastRecordedKeyRef.current = ''
    }
  }, [currentTrack])

  useEffect(() => {
    if (!useFavoriteStore.getState().hasLoaded) {
      useFavoriteStore.getState().fetchFavorites().catch(() => {})
    }
    if (!useLibraryStore.getState().hasLoaded) {
      useLibraryStore.getState().fetchLibrary().catch(() => {})
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (isEditableTarget(event.target)) return
      const store = usePlayerStore.getState()
      if (!store.currentTrack) return

      if (event.code === 'Space') {
        event.preventDefault()
        store.togglePlay()
      } else if (event.code === 'ArrowRight') {
        event.preventDefault()
        store.next()
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault()
        store.previous()
      } else if (event.key === 'm' || event.key === 'M') {
        event.preventDefault()
        store.toggleMute()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  return (
    <>
      {children}
      <YoutubePlayer />
      <FloatingPlayer />
      <DesktopPlayerShell />
      <MiniPlayer />
      <ExpandedPlayer />
      <Queue />
      <BackgroundPermissionPrompt />
    </>
  )
}
