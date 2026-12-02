import { useEffect, useRef } from 'react'
import { usePlayerStore } from '../../store/playerStore.js'
import { useSettingsStore } from '../../store/settingsStore.js'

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
  const loadedVideoIdRef = useRef(null)
  const progressTimerRef = useRef(null)
  const lastSeekAtRef = useRef(0)
  const seekExpectedTargetRef = useRef(0)

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const volume = usePlayerStore((state) => state.volume)
  const isMuted = usePlayerStore((state) => state.isMuted)
  const seekTarget = usePlayerStore((state) => state.seekTarget)
  const seekVersion = usePlayerStore((state) => state.seekVersion)

  const isYoutubeActive = currentTrack?.type === 'youtube' && Boolean(currentTrack.youtubeId)

  useEffect(() => {
    if (!isYoutubeActive) {
      if (progressTimerRef.current) {
        clearInterval(progressTimerRef.current)
        progressTimerRef.current = null
      }
      if (ytPlayerRef.current) {
        ytPlayerRef.current.pauseVideo?.()
      }
      loadedVideoIdRef.current = null
      return
    }

    let cancelled = false
    const videoId = currentTrack.youtubeId

    loadYoutubeIframeApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return

        const applyAudioSettings = (player) => {
          const store = usePlayerStore.getState()
          player.setVolume?.(Math.round((store.volume ?? 0.85) * 100))
          if (store.isMuted) {
            player.mute?.()
          } else {
            player.unMute?.()
          }
        }

        if (ytPlayerRef.current) {
          if (loadedVideoIdRef.current !== videoId) {
            loadedVideoIdRef.current = videoId
            lastSeekAtRef.current = 0
            ytPlayerRef.current.loadVideoById(videoId)
          }
          applyAudioSettings(ytPlayerRef.current)
          return
        }

        loadedVideoIdRef.current = videoId
        ytPlayerRef.current = new YT.Player(hostRef.current, {
          videoId,
          playerVars: {
            autoplay: 1,
            controls: 0,
            enablejsapi: 1,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return
              applyAudioSettings(event.target)
              const duration = event.target.getDuration?.() || 0
              if (duration > 0) {
                usePlayerStore.getState().setProgress({ duration })
              }
              usePlayerStore.getState().setPlaybackStatus({ isBuffering: false, error: null })
              if (usePlayerStore.getState().isPlaying) {
                event.target.playVideo?.()
              }
            },
            onStateChange: (event) => {
              const store = usePlayerStore.getState()
              if (store.currentTrack?.type !== 'youtube') return

              const { PLAYING, PAUSED, BUFFERING, ENDED } = YT.PlayerState
              const isSeekingNow = Date.now() - lastSeekAtRef.current < 1500

              if (event.data === BUFFERING) {
                store.setPlaybackStatus({ isBuffering: true })
              } else if (event.data === PLAYING) {
                const duration = event.target.getDuration?.() || store.duration
                store.setProgress({ duration })
                store.setPlaybackStatus({ isBuffering: false, isPlaying: true, error: null })
              } else if (event.data === PAUSED) {
                // Ignore transient PAUSED frames emitted by YouTube while seeking
                if (!isSeekingNow) {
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
        if (!cancelled) {
          usePlayerStore.getState().setPlaybackStatus({
            isBuffering: false,
            isPlaying: false,
            error: 'Failed to load YouTube player API.',
          })
        }
      })

    if (!progressTimerRef.current) {
      progressTimerRef.current = setInterval(() => {
        const player = ytPlayerRef.current
        const store = usePlayerStore.getState()
        if (!player || store.currentTrack?.type !== 'youtube') return

        const ytState = player.getPlayerState?.()
        const isYtActuallyPlaying = ytState === window.YT?.PlayerState?.PLAYING

        if (!store.isPlaying && !isYtActuallyPlaying) return

        const currentTime = player.getCurrentTime?.()
        const duration = player.getDuration?.()

        // While YouTube completes an active seek, prevent stale pre-seek timestamps from snapping timeline back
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
            ...(Number.isFinite(duration) && duration > 0 ? { duration } : {}),
          })
        }
      }, 200)
    }

    return () => {
      cancelled = true
    }
  }, [isYoutubeActive, currentTrack?.youtubeId])

  useEffect(() => {
    const player = ytPlayerRef.current
    if (!player || !isYoutubeActive) return
    if (isPlaying) {
      player.playVideo?.()
    } else {
      player.pauseVideo?.()
    }
  }, [isPlaying, isYoutubeActive])

  useEffect(() => {
    const player = ytPlayerRef.current
    if (!player || !isYoutubeActive || seekVersion === 0) return

    lastSeekAtRef.current = Date.now()
    seekExpectedTargetRef.current = seekTarget
    player.seekTo?.(seekTarget, true)
    if (usePlayerStore.getState().isPlaying) {
      player.playVideo?.()
    }
  }, [seekTarget, seekVersion, isYoutubeActive])

  useEffect(() => {
    const player = ytPlayerRef.current
    if (!player || !isYoutubeActive) return
    player.setVolume?.(Math.round((volume ?? 0.85) * 100))
    if (isMuted || volume === 0) {
      player.mute?.()
    } else {
      player.unMute?.()
    }
  }, [volume, isMuted, isYoutubeActive])

  useEffect(() => {
    return () => {
      if (progressTimerRef.current) {
        clearInterval(progressTimerRef.current)
      }
      ytPlayerRef.current?.destroy?.()
      ytPlayerRef.current = null
    }
  }, [])

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed bottom-0 right-0 -z-10 h-[200px] w-[200px] overflow-hidden opacity-0"
    >
      <div ref={hostRef} className="h-full w-full" />
    </div>
  )
}
