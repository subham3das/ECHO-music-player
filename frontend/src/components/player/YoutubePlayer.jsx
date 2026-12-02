import { useEffect, useRef } from 'react'
import { App as CapApp } from '@capacitor/app'
import { usePlayerStore } from '../../store/playerStore.js'
import { useSettingsStore } from '../../store/settingsStore.js'
import { cn } from '../../utils/cn'
import { isNativeAndroid } from '../../utils/nativeBridge.js'

let ytApiPromise = null

const YT_STATE_LABELS = {
  [-1]: 'UNSTARTED',
  0: 'ENDED',
  1: 'PLAYING',
  2: 'PAUSED',
  3: 'BUFFERING',
  5: 'CUED',
}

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

  const isYoutubeActive = currentTrack?.type === 'youtube' && Boolean(currentTrack.youtubeId)
  const targetVideoId = isYoutubeActive ? currentTrack.youtubeId : null

  // Track activation & one-time singleton YT.Player initialization (never destroys on track/state change)
  useEffect(() => {
    if (!isYoutubeActive || !targetVideoId) {
      pendingVideoIdRef.current = null
      if (ytPlayerRef.current && isReadyRef.current) {
        try {
          ytPlayerRef.current.pauseVideo?.()
        } catch {
          // Ignore pause error when switching back to audio
        }
      }
      return
    }

    pendingVideoIdRef.current = targetVideoId

    const applyAudioSettings = (player) => {
      const store = usePlayerStore.getState()
      player.setVolume?.(Math.round((store.volume ?? 0.85) * 100))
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
      console.info('[EchoYT] loadVideoById:', videoId)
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
        console.info('[EchoYT] Creating singleton YT.Player for:', initialVideoId)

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
              console.info('[EchoYT] onReady, activeVideo:', loadedVideoIdRef.current)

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
              const label = YT_STATE_LABELS[event.data] || String(event.data)
              console.info('[EchoYT] onStateChange:', event.data, label)

              const store = usePlayerStore.getState()
              if (store.currentTrack?.type !== 'youtube') return

              const { PLAYING, PAUSED, BUFFERING, ENDED } = YT.PlayerState
              const isSettling =
                Date.now() - lastLoadAtRef.current < 2500 ||
                Date.now() - lastSeekAtRef.current < 1500

              if (event.data === BUFFERING) {
                store.setPlaybackStatus({ isBuffering: true })
              } else if (event.data === PLAYING) {
                const dur = event.target.getDuration?.() || store.duration
                store.setProgress({ duration: dur })
                store.setPlaybackStatus({ isBuffering: false, isPlaying: true, error: null })
              } else if (event.data === PAUSED) {
                // Ignore transient PAUSED frames emitted during initial buffering or seeking
                if (!isSettling) {
                  store.setPlaybackStatus({ isBuffering: false, isPlaying: false })
                }
              } else if (event.data === ENDED) {
                if (store.repeatMode === 'one') {
                  lastSeekAtRef.current = Date.now()
                  seekExpectedTargetRef.current = 0
                  event.target.seekTo?.(0, true)
                  event.target.playVideo?.()
                } else if (!useSettingsStore.getState().autoplay) {
                  store.pause()
                } else {
                  store.next()
                }
              }
            },
            onError: (event) => {
              console.error('[EchoYT] onError code:', event?.data)
              usePlayerStore.getState().setPlaybackStatus({
                isBuffering: false,
                isPlaying: false,
                error: 'Unable to play YouTube track (embed restricted or unavailable).',
              })
            },
          },
        })
      })
      .catch((err) => {
        isCreatingRef.current = false
        console.error('[EchoYT] IFrame API load failed:', err)
        usePlayerStore.getState().setPlaybackStatus({
          isBuffering: false,
          isPlaying: false,
          error: 'Failed to load YouTube player API.',
        })
      })
  }, [isYoutubeActive, targetVideoId])

  // Poll playback progress while a YouTube track is active (single stable interval)
  useEffect(() => {
    if (progressTimerRef.current) return undefined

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
        store.setPlaybackStatus({ isPlaying: true, isBuffering: false })
      }

      if (Number.isFinite(currentTime)) {
        store.setProgress({
          currentTime,
          ...(Number.isFinite(dur) && dur > 0 ? { duration: dur } : {}),
        })
      }
    }, 250)

    return () => {
      if (progressTimerRef.current) {
        clearInterval(progressTimerRef.current)
        progressTimerRef.current = null
      }
    }
  }, [])

  // Play / Pause control without re-triggering play while already playing or buffering
  useEffect(() => {
    const player = ytPlayerRef.current
    if (!player || !isReadyRef.current || !isYoutubeActive) return
    if (Date.now() - lastLoadAtRef.current < 400) return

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

  // Seek without recreating player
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

  // Volume & Mute without recreating player
  useEffect(() => {
    const player = ytPlayerRef.current
    if (!player || !isReadyRef.current || !isYoutubeActive) return
    player.setVolume?.(Math.round((volume ?? 0.85) * 100))
    if (isMuted || volume === 0) {
      player.mute?.()
    } else {
      player.unMute?.()
    }
  }, [volume, isMuted, isYoutubeActive])

  // Android lifecycle: never destroy YT player in background; resume cleanly when returning active
  useEffect(() => {
    if (!isNativeAndroid()) return undefined
    let listenerHandle = null
    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) return
      const store = usePlayerStore.getState()
      const player = ytPlayerRef.current
      if (!player || !isReadyRef.current || store.currentTrack?.type !== 'youtube') return
      if (store.isPlaying) {
        const YTState = window.YT?.PlayerState
        const state = player.getPlayerState?.()
        if (state === YTState?.PAUSED || state === YTState?.CUED) {
          player.playVideo?.()
        }
      }
    })
      .then((h) => {
        listenerHandle = h
      })
      .catch(() => {})

    return () => {
      listenerHandle?.remove?.()
    }
  }, [])

  // Destroy player ONLY when entire app root unmounts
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

  const showDesktopAmbient = isYoutubeActive && isExpanded

  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none fixed overflow-hidden',
        showDesktopAmbient
          ? 'bottom-0 right-0 z-0 h-[200px] w-[200px] opacity-[0.001] md:inset-0 md:bottom-auto md:right-auto md:z-50 md:h-screen md:w-screen md:bg-echo-bg md:opacity-100'
          : 'bottom-0 right-0 z-0 h-[200px] w-[200px] opacity-[0.001]',
      )}
    >
      <div
        className={cn(
          'h-full w-full',
          showDesktopAmbient &&
            'md:absolute md:left-1/2 md:top-1/2 md:h-[max(100vh,56.25vw)] md:w-[max(100vw,177.78vh)] md:-translate-x-1/2 md:-translate-y-1/2 md:scale-105 md:opacity-65',
        )}
      >
        <div ref={hostRef} className="h-full w-full" />
      </div>
      {showDesktopAmbient && (
        <div className="hidden md:block md:absolute md:inset-0 md:bg-echo-bg/45 md:backdrop-blur-md" />
      )}
    </div>
  )
}
