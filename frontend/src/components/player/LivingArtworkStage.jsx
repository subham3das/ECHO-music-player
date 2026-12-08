import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useMotionValue, useSpring } from 'framer-motion'
import { Loader2, Music2 } from 'lucide-react'
import { sampleAudioReactive } from '../../utils/audioReactive.js'
import { cn } from '../../utils/cn'
import { isNativeAndroid } from '../../utils/nativeBridge.js'
import { TrackCover } from '../common/TrackCover'

const LivingCanvas = lazy(() => import('./LivingCanvas'))

export function LivingArtworkStage({
  track,
  palette,
  isPlaying,
  isBuffering,
  isYoutube,
  isActive = true,
  showLyrics = false,
  pointerRef,
}) {
  const trackKey = track?.id || track?._id || 'idle'
  const isUploadedWebAudio = !isYoutube && !isNativeAndroid()

  const stageRef = useRef(null)
  const beatScaleRef = useRef(null)
  const glowCardRef = useRef(null)
  const gyroBaseRef = useRef(null)
  const [transitionDim, setTransitionDim] = useState(false)

  const tiltX = useMotionValue(0)
  const tiltY = useMotionValue(0)
  const smoothRotateX = useSpring(tiltX, { stiffness: 180, damping: 24 })
  const smoothRotateY = useSpring(tiltY, { stiffness: 180, damping: 24 })

  // Subtle glow crossfade pulse when switching tracks
  useEffect(() => {
    setTransitionDim(true)
    const id = setTimeout(() => setTransitionDim(false), 260)
    return () => clearTimeout(id)
  }, [trackKey])

  // Android / mobile gyroscope tilt (cleanly clamped to ±6°, falls back to cursor on desktop)
  useEffect(() => {
    if (!isActive || typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      return undefined
    }
    gyroBaseRef.current = null
    const handleOrientation = (event) => {
      if (typeof event.beta !== 'number' || typeof event.gamma !== 'number') return
      if (!gyroBaseRef.current) {
        gyroBaseRef.current = { beta: event.beta, gamma: event.gamma }
        return
      }
      const dGamma = Math.max(-1, Math.min(1, (event.gamma - gyroBaseRef.current.gamma) / 28))
      const dBeta = Math.max(-1, Math.min(1, (event.beta - gyroBaseRef.current.beta) / 28))
      tiltX.set(-dBeta * 5.5)
      tiltY.set(dGamma * 5.5)
      if (pointerRef) {
        pointerRef.current = { x: dGamma, y: dBeta }
      }
    }

    window.addEventListener('deviceorientation', handleOrientation, { passive: true })
    return () => window.removeEventListener('deviceorientation', handleOrientation)
  }, [isActive, pointerRef, tiltX, tiltY])

  // Real bass-kick pulse (100% -> 102.4% -> 100%) on Web Echo audio, gentle breathing on YouTube/native
  useEffect(() => {
    if (!isActive) return undefined
    let rafId = 0
    const startAt = performance.now()
    const baseColor = palette?.primaryRgba || 'rgba(139, 92, 246, 0.24)'

    const tick = (now) => {
      if (!document.hidden && beatScaleRef.current) {
        const reactive = sampleAudioReactive({ isUploadedWebAudio, isPlaying })
        const elapsed = (now - startAt) / 1000
        const breath = isPlaying ? 0.5 + 0.5 * Math.sin(elapsed * 1.35) : 0
        const scale = isPlaying
          ? isUploadedWebAudio
            ? 1 + reactive.beat * 0.024 + reactive.bass * 0.008
            : 1 + breath * 0.011
          : 1
        beatScaleRef.current.style.transform = `scale(${scale.toFixed(4)})`

        if (glowCardRef.current) {
          const glowSpread = isPlaying
            ? isUploadedWebAudio
              ? 46 + reactive.beat * 26
              : 46 + breath * 12
            : 36
          glowCardRef.current.style.boxShadow = isPlaying
            ? `0 22px ${glowSpread.toFixed(0)}px -10px ${baseColor}, 0 12px 32px rgba(0,0,0,0.48)`
            : '0 18px 44px rgba(0,0,0,0.42)'
        }
      }
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [isActive, isPlaying, isUploadedWebAudio, palette?.primaryRgba])

  const handlePointerMove = (e) => {
    const el = stageRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1
    const clampedX = Math.max(-1, Math.min(1, nx))
    const clampedY = Math.max(-1, Math.min(1, ny))
    tiltX.set(-clampedY * 6)
    tiltY.set(clampedX * 6)
    if (pointerRef) {
      pointerRef.current = { x: clampedX, y: clampedY }
    }
  }

  const handlePointerLeave = () => {
    tiltX.set(0)
    tiltY.set(0)
    if (pointerRef) {
      pointerRef.current = { x: 0, y: 0 }
    }
  }

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative flex items-center justify-center py-2"
    >
      <Suspense fallback={null}>
        {isActive && (
          <LivingCanvas
            active={isActive && !document.hidden}
            accentHex={palette?.accentHex}
            isUploadedWebAudio={isUploadedWebAudio}
            isPlaying={isPlaying}
            pointerRef={pointerRef}
            transitionDim={transitionDim}
          />
        )}
      </Suspense>

      <motion.div
        animate={{ y: isPlaying ? [-4, 4, -4] : 0 }}
        transition={
          isPlaying
            ? { duration: 6.5, repeat: Infinity, ease: 'easeInOut' }
            : { duration: 0.4, ease: 'easeOut' }
        }
        style={{
          perspective: 900,
          rotateX: smoothRotateX,
          rotateY: smoothRotateY,
          transformStyle: 'preserve-3d',
        }}
        whileHover={{ scale: 1.014 }}
        className="relative z-10"
      >
        <div
          ref={beatScaleRef}
          className="will-change-transform"
        >
          <div
            ref={glowCardRef}
            style={{
              boxShadow: '0 18px 44px rgba(0,0,0,0.42)',
            }}
            className="relative w-[min(74vw,296px)] aspect-square overflow-hidden rounded-[28px] border border-white/15 bg-echo-surface/80 transition-[box-shadow] duration-300 sm:w-72"
          >
            <AnimatePresence mode="wait">
              {showLyrics ? (
                <motion.div
                  key={`lyrics-${trackKey}`}
                  data-lyrics-slot="reserved"
                  initial={{ opacity: 0, scale: 0.94, filter: 'blur(8px)' }}
                  animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, scale: 0.92, filter: 'blur(8px)' }}
                  transition={{ duration: 0.28, ease: 'easeOut' }}
                  className="flex h-full w-full flex-col items-center justify-center gap-3 bg-black/55 px-6 text-center backdrop-blur-xl"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-white/85">
                    <Music2 className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-white">Synchronized Lyrics</p>
                    <p className="text-xs leading-relaxed text-white/65">
                      Lyrics for <span className="text-white/90">{track?.title || 'this track'}</span> will appear here cleanly in sync.
                    </p>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key={trackKey}
                  initial={{ opacity: 0, scale: 0.92, y: 18, filter: 'blur(10px)' }}
                  animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, scale: 0.84, filter: 'blur(14px)' }}
                  transition={{ duration: 0.44, ease: [0.22, 1, 0.36, 1] }}
                  className="h-full w-full"
                >
                  <TrackCover
                    track={track}
                    loading="eager"
                    iconClassName="h-20 w-20"
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {isBuffering && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/45 backdrop-blur-[2px]">
                <Loader2 className={cn('h-8 w-8 animate-spin text-white/90')} />
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  )
}
