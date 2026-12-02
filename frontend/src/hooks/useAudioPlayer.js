import { useEffect, useRef } from 'react'
import { getStreamUrl } from '../services/songService.js'
import { usePlayerStore } from '../store/playerStore.js'
import { useSettingsStore } from '../store/settingsStore.js'

export function useAudioPlayer() {
  const audioRef = useRef(null)
  const loadedTrackIdRef = useRef(null)

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const volume = usePlayerStore((state) => state.volume)
  const isMuted = usePlayerStore((state) => state.isMuted)
  const seekTarget = usePlayerStore((state) => state.seekTarget)
  const seekVersion = usePlayerStore((state) => state.seekVersion)

  useEffect(() => {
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

  useEffect(() => {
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

  useEffect(() => {
    const audio = audioRef.current
    if (!audio || seekVersion === 0 || currentTrack?.type !== 'audio') return
    audio.currentTime = seekTarget
  }, [seekTarget, seekVersion, currentTrack])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.volume = isMuted ? 0 : volume
  }, [volume, isMuted])

  return audioRef
}
