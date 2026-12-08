import { useEffect, useRef } from 'react'
import { App as CapApp } from '@capacitor/app'
import { usePlayerStore } from '../../store/playerStore.js'
import { useSleepTimerStore } from '../../store/sleepTimerStore.js'
import { handleTrackPlaybackEnded } from '../../utils/autoMix.js'
import { cn } from '../../utils/cn'
import { isNativeAndroid } from '../../utils/nativeBridge.js'

let ytApiPromise = null

function loadYoutubeIframeApi() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'))
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (ytApiPromise) return ytApiPromise

  ytApiPromise = new Promise((resolve) => {
    const previousCallback = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previousCallback?.()
      resolve(window.YT)
    }

    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement('script')
      script.src = 'https://www.youtube.com/iframe_api'
      script.async = true
      document.head.appendChild(script)
    }
  })

  return ytApiPromise
}

export function YoutubePlayer() {
  const hostRef = useRef(null)
  const ytPlayerRef = useRef(null)
  const isCreatingRef = useRef(false)
  const isReadyRef = useRef(false)
  const loadedVideoIdRef = useRef(null)
  const pendingVideoIdRef = useRef(null)
  const progressTimerRef = useRef(null)
  const lastLoadAtRef = useRef(0)
  const lastSeekAtRef = useRef(0)
  const seekExpectedTargetRef = useRef(0)

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isExpanded = usePlayerStore((state) => state.isExpanded)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const volume = usePlayerStore((state) => state.volume)
  const isMuted = usePlayerStore((state) => state.isMuted)
  const seekTarget = usePlayerStore((state) => state.seekTarget)
  const seekVersion = usePlayerStore((state) => state.seekVersion)
  const fadeMultiplier = useSleepTimerStore((state) => state.fadeMultiplier)

  const isYoutubeActive = currentTrack?.type === 'youtube' && Boolean(currentTrack.youtubeId)
  const targetVideoId = isYoutubeActive ? currentTrack.youtubeId : null

  // Foreground-only singleton YouTube IFrame initialization & video loading
  useEffect(() => {
    if (!isYoutubeActive || !targetVideoId) {
      pendingVideoIdRef.current = null
      loadedVideoIdRef.current = null
      if (ytPlayerRef.current && isReadyRef.current) {
        try {
          ytPlayerRef.current.pauseVideo?.()
        } catch {
          // Ignore pause error when switching back to uploaded audio
        }
      }
      return
    }

    pendingVideoIdRef.current = targetVideoId

    const applyAudioSettings = (player) => {
      const store = usePlayerStore.getState()
      const fade = useSleepTimerStore.getState().fadeMultiplier
      player.setVolume?.(Math.round((store.volume ?? 0.85) * fade * 100))
      if (store.isMuted || store.volume === 0) {
        player.mute?.()
      } else {
        player.unMute?.()
      }
    }

    const loadVideoIfNeeded = (player, videoId) => {
      if (!videoId || loadedVideoIdRef.current === videoId) return
      loadedVideoIdRef.current = videoId
      lastLoadAtRef.current = Date.now()
      lastSeekAtRef.current = 0
      player.loadVideoById({ videoId })
      applyAudioSettings(player)
    }

    if (ytPlayerRef.current) {
      if (isReadyRef.current) {
        loadVideoIfNeeded(ytPlayerRef.current, targetVideoId)
      }
      return
    }

    if (isCreatingRef.current) return
    isCreatingRef.current = true

    loadYoutubeIframeApi()
      .then((YT) => {
        if (!hostRef.current || ytPlayerRef.current) {
          isCreatingRef.current = false
          return
        }

        const initialVideoId = pendingVideoIdRef.current || targetVideoId
        loadedVideoIdRef.current = initialVideoId
        lastLoadAtRef.current = Date.now()

        ytPlayerRef.current = new YT.Player(hostRef.current, {
          videoId: initialVideoId,
          host: 'https://www.youtube.com',
          playerVars: {
            autoplay: 1,
            controls: 0,
            enablejsapi: 1,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              isCreatingRef.current = false
              isReadyRef.current = true
              const store = usePlayerStore.getState()

              applyAudioSettings(event.target)
              const latestWanted = pendingVideoIdRef.current
              if (latestWanted && latestWanted !== loadedVideoIdRef.current) {
                loadVideoIfNeeded(event.target, latestWanted)
              }

              const dur = event.target.getDuration?.() || 0
              if (dur > 0) {
                store.setProgress({ duration: dur })
              }
              store.setPlaybackStatus({ isBuffering: false, error: null })
              if (store.currentTrack?.type === 'youtube' && store.isPlaying) {
                event.target.playVideo?.()
              }
            },
            onStateChange: (event) => {
              const store = usePlayerStore.getState()
              if (store.currentTrack?.type !== 'youtube') return

              const { PLAYING, PAUSED, BUFFERING, ENDED } = YT.PlayerState
              const isSettling =
                Date.now() - lastLoadAtRef.current < 2500 ||
                Date.now() - lastSeekAtRef.current < 1500
              const userRecentlyToggled = Date.now() - (store.lastPlayToggleAt || 0) < 1100

              if (event.data === BUFFERING) {
                store.setPlaybackStatus({ isBuffering: true })
              } else if (event.data === PLAYING) {
                const dur = event.target.getDuration?.() || store.duration
                store.setProgress({ duration: dur })
                if (userRecentlyToggled && !store.isPlaying) {
                  event.target.pauseVideo?.()
                } else {
                  store.setPlaybackStatus({ isBuffering: false, isPlaying: true, error: null })
                }
              } else if (event.data === PAUSED) {
                if (!isSettling && !(userRecentlyToggled && store.isPlaying)) {
                  store.setPlaybackStatus({ isBuffering: false, isPlaying: false })
                }
              } else if (event.data === ENDED) {
                if (useSleepTimerStore.getState().mode === 'end_of_song') {
                  handleTrackPlaybackEnded(store.currentTrack).catch(() => {})
                } else if (store.repeatMode === 'one') {
                  lastSeekAtRef.current = Date.now()
                  seekExpectedTargetRef.current = 0
                  event.target.seekTo?.(0, true)
                  event.target.playVideo?.()
                } else {
                  handleTrackPlaybackEnded(store.currentTrack).catch(() => {})
                }
              }
            },
            onError: () => {
              usePlayerStore.getState().setPlaybackStatus({
                isBuffering: false,
                isPlaying: false,
                error: 'Unable to play YouTube track (embed restricted or unavailable).',
              })
            },
          },
        })
      })
      .catch(() => {
        isCreatingRef.current = false
        usePlayerStore.getState().setPlaybackStatus({
          isBuffering: false,
          isPlaying: false,
          error: 'Unable to load YouTube player.',
        })
      })
  }, [isYoutubeActive, targetVideoId])

  // Progress polling (runs only while YouTube playback is actively playing)
  useEffect(() => {
    if (!isYoutubeActive || !isPlaying) return undefined

    progressTimerRef.current = setInterval(() => {
      const player = ytPlayerRef.current
      const store = usePlayerStore.getState()
      if (!player || !isReadyRef.current || store.currentTrack?.type !== 'youtube') return

      const ytState = player.getPlayerState?.()
      const isYtActuallyPlaying = ytState === window.YT?.PlayerState?.PLAYING
      if (!store.isPlaying && !isYtActuallyPlaying) return

      const currentTime = player.getCurrentTime?.()
      const dur = player.getDuration?.()
      const sinceSeek = Date.now() - lastSeekAtRef.current
      if (sinceSeek < 1200 && Number.isFinite(currentTime)) {
        if (Math.abs(currentTime - seekExpectedTargetRef.current) > 2.5) {
          return
        }
      }

      if (isYtActuallyPlaying && !store.isPlaying) {
        if (Date.now() - (store.lastPlayToggleAt || 0) < 1100) {
          player.pauseVideo?.()
          return
        }
        store.setPlaybackStatus({ isPlaying: true, isBuffering: false })
      }

      if (Number.isFinite(currentTime)) {
        const loadedFrac = player.getVideoLoadedFraction?.()
        const resolvedDur = Number.isFinite(dur) && dur > 0 ? dur : store.duration
        store.setProgress({
          currentTime,
          ...(Number.isFinite(dur) && dur > 0 ? { duration: dur } : {}),
          ...(Number.isFinite(loadedFrac) && resolvedDur > 0
            ? { bufferedTime: Math.min(resolvedDur, loadedFrac * resolvedDur) }
            : {}),
        })
      }
    }, 250)

    return () => {
      if (progressTimerRef.current) {
        clearInterval(progressTimerRef.current)
        progressTimerRef.current = null
      }
    }
  }, [isYoutubeActive, isPlaying])

  // Play / Pause control
  useEffect(() => {
    const player = ytPlayerRef.current
    if (!player || !isReadyRef.current || !isYoutubeActive) return

    const YTState = window.YT?.PlayerState
    const ytState = player.getPlayerState?.()
    if (isPlaying) {
      if (ytState !== YTState?.PLAYING && ytState !== YTState?.BUFFERING) {
        player.playVideo?.()
      }
    } else if (ytState === YTState?.PLAYING || ytState === YTState?.BUFFERING) {
      player.pauseVideo?.()
    }
  }, [isPlaying, isYoutubeActive])

  // Seek sync
  useEffect(() => {
    const player = ytPlayerRef.current
    if (!player || !isReadyRef.current || !isYoutubeActive || seekVersion === 0) return

    lastSeekAtRef.current = Date.now()
    seekExpectedTargetRef.current = seekTarget
    player.seekTo?.(seekTarget, true)
    if (usePlayerStore.getState().isPlaying) {
      player.playVideo?.()
    }
  }, [seekTarget, seekVersion, isYoutubeActive])

  // Volume & Mute sync (applies Sleep Timer fade multiplier)
  useEffect(() => {
    const player = ytPlayerRef.current
    if (!player || !isReadyRef.current || !isYoutubeActive) return
    player.setVolume?.(Math.round((volume ?? 0.85) * fadeMultiplier * 100))
    if (isMuted || volume === 0) {
      player.mute?.()
    } else {
      player.unMute?.()
    }
  }, [volume, isMuted, fadeMultiplier, isYoutubeActive])

  // Enforce foreground-only YouTube playback on native Android only (web keeps playing across tabs/minimized windows)
  useEffect(() => {
    if (typeof document === 'undefined' || !isNativeAndroid()) return undefined

    const pauseYoutubeOnBackground = () => {
      const store = usePlayerStore.getState()
      if (store.currentTrack?.type !== 'youtube') return
      const player = ytPlayerRef.current
      if (player && isReadyRef.current) {
        try {
          player.pauseVideo?.()
        } catch {
          // Ignore pause error while suspending
        }
      }
      if (store.isPlaying) {
        store.setPlaybackStatus({ isPlaying: false, isBuffering: false })
      }
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        pauseYoutubeOnBackground()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)

    let appStateHandle = null
    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) {
        pauseYoutubeOnBackground()
      }
    })
      .then((handle) => {
        appStateHandle = handle
      })
      .catch(() => {})

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      appStateHandle?.remove?.()
    }
  }, [])

  // Cleanup singleton YT.Player when app root unmounts
  useEffect(() => {
    return () => {
      if (progressTimerRef.current) {
        clearInterval(progressTimerRef.current)
        progressTimerRef.current = null
      }
      ytPlayerRef.current?.destroy?.()
      ytPlayerRef.current = null
      isReadyRef.current = false
      isCreatingRef.current = false
    }
  }, [])

  const showVideoBackdrop = isYoutubeActive && isExpanded

  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none fixed overflow-hidden',
        showVideoBackdrop
          ? 'inset-x-0 top-0 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] md:inset-0 z-50 bg-black opacity-100'
          : 'bottom-0 right-0 z-0 h-[200px] w-[200px] opacity-[0.001]',
      )}
    >
      <div
        className={cn(
          'pointer-events-none h-full w-full',
          showVideoBackdrop &&
            'absolute left-1/2 top-1/2 h-[max(100vh,56.25vw)] w-[max(100vw,177.78vh)] -translate-x-1/2 -translate-y-1/2 scale-110 transform-gpu blur-xl will-change-transform',
        )}
      >
        <div ref={hostRef} className="pointer-events-none h-full w-full [&_iframe]:pointer-events-none" />
      </div>
    </div>
  )
}
