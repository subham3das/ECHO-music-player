import { useEffect } from 'react'
import { useAudioPlayer } from '../../hooks/useAudioPlayer'
import { useMediaSession } from '../../hooks/useMediaSession'
import { useFavoriteStore } from '../../store/favoriteStore.js'
import { usePlayerStore } from '../../store/playerStore.js'
import { BackgroundPermissionPrompt } from './BackgroundPermissionPrompt'
import { ExpandedPlayer } from './ExpandedPlayer'
import { FloatingPlayer } from './FloatingPlayer'
import { MiniPlayer } from './MiniPlayer'
import { Queue } from './Queue'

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

  useEffect(() => {
    if (!useFavoriteStore.getState().hasLoaded) {
      useFavoriteStore.getState().fetchFavorites().catch(() => {})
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
      <FloatingPlayer />
      <MiniPlayer />
      <ExpandedPlayer />
      <Queue />
      <BackgroundPermissionPrompt />
    </>
  )
}
