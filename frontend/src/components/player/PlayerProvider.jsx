import { useEffect, useRef } from 'react'
import { useAudioPlayer } from '../../hooks/useAudioPlayer'
import { useMediaSession } from '../../hooks/useMediaSession'
import { recordSongPlay } from '../../services/songService.js'
import { useFavoriteStore } from '../../store/favoriteStore.js'
import { useLibraryStore } from '../../store/libraryStore.js'
import { usePlayerStore } from '../../store/playerStore.js'
import { BackgroundPermissionPrompt } from './BackgroundPermissionPrompt'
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

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const lastRecordedKeyRef = useRef('')

  useEffect(() => {
    const trackId = currentTrack?.id || currentTrack?._id
    if (!trackId || !isPlaying) return
    if (lastRecordedKeyRef.current === trackId) return
    lastRecordedKeyRef.current = trackId
    recordSongPlay(trackId).catch(() => {})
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
      <MiniPlayer />
      <ExpandedPlayer />
      <Queue />
      <BackgroundPermissionPrompt />
    </>
  )
}
