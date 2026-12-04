import { lazy, Suspense, useEffect, useRef } from 'react'
import { AnimatePresence, motion, useMotionValue, useSpring } from 'framer-motion'
import { Loader2 } from 'lucide-react'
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
  pointerRef,
}) {
  const trackKey = track?.id || track?._id || 'idle'
  const isUploadedWebAudio = !isYoutube && !isNativeAndroid()

  const stageRef = useRef(null)
  const beatScaleRef = useRef(null)
  const rippleOuterRef = useRef(null)
  const rippleInnerRef = useRef(null)

  const tiltX = useMotionValue(0)
  const tiltY = useMotionValue(0)
  const smoothRotateX = useSpring(tiltX, { stiffness: 180, damping: 24 })
  const smoothRotateY = useSpring(tiltY, { stiffness: 180, damping: 24 })

  // Pause expensive animation loops when minimized or page is hidden
  useEffect(() => {
    if (!isActive) return undefined
    let rafId = 0
    const startAt = performance.now()

    const tick = (now) => {
      if (!document.hidden) {
        const reactive = sampleAudioReactive({
          isUploadedWebAudio,
          isPlaying,
          elapsedSec: (now - startAt) / 1000,
        })
        const scale = isPlaying ? 1 + reactive.bass * 0.042 + reactive.beat * 0.015 : 1
        if (beatScaleRef.current) {
          beatScaleRef.current.style.transform = `scale(${scale.toFixed(4)})`
        }
        if (rippleInnerRef.current) {
          const s = isPlaying ? 1.03 + reactive.bass * 0.22 : 1.01
          const op = isPlaying ? 0.16 + reactive.bass * 0.26 : 0.07
          rippleInnerRef.current.style.transform = `scale(${s.toFixed(3)})`
          rippleInnerRef.current.style.opacity = op.toFixed(3)
        }
        if (rippleOuterRef.current) {
          const s = isPlaying ? 1.12 + reactive.energy * 0.34 : 1.04
          const op = isPlaying ? 0.08 + reactive.energy * 0.18 : 0.03
          rippleOuterRef.current.style.transform = `scale(${s.toFixed(3)})`
          rippleOuterRef.current.style.opacity = op.toFixed(3)
        }
      }
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [isActive, isPlaying, isUploadedWebAudio])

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
          />
        )}
      </Suspense>

      <div
        ref={rippleOuterRef}
        aria-hidden="true"
        style={{
          borderColor: palette?.accentHex || '#7C3AED',
          boxShadow: `0 0 65px 14px ${palette?.secondaryRgba || 'rgba(6, 182, 212, 0.16)'}`,
        }}
        className="pointer-events-none absolute h-[min(78vw,310px)] w-[min(78vw,310px)] rounded-full border opacity-10 blur-md transition-[border-color] duration-700 sm:h-76 sm:w-76"
      />

      <div
        ref={rippleInnerRef}
        aria-hidden="true"
        style={{
          background: `radial-gradient(circle, ${palette?.primaryRgba || 'rgba(124, 58, 237, 0.25)'} 0%, transparent 72%)`,
        }}
        className="pointer-events-none absolute h-[min(80vw,316px)] w-[min(80vw,316px)] rounded-full opacity-20 blur-xl transition-[background] duration-700 sm:h-76 sm:w-76"
      />

      <motion.div
        animate={{ y: isPlaying ? [-4, 4, -4] : 0 }}
        transition={
          isPlaying
            ? { duration: 6, repeat: Infinity, ease: 'easeInOut' }
            : { duration: 0.4, ease: 'easeOut' }
        }
        style={{
          perspective: 900,
          rotateX: smoothRotateX,
          rotateY: smoothRotateY,
          transformStyle: 'preserve-3d',
        }}
        whileHover={{ scale: 1.015 }}
        className="relative z-10"
      >
        <div
          ref={beatScaleRef}
          className="transition-[box-shadow] duration-500 will-change-transform"
        >
          <div
            style={{
              boxShadow: isPlaying
                ? `0 24px 60px -12px ${palette?.primaryRgba || 'rgba(0,0,0,0.55)'}, 0 12px 32px rgba(0,0,0,0.45)`
                : '0 18px 44px rgba(0,0,0,0.42)',
            }}
            className="relative w-[min(76vw,300px)] aspect-square overflow-hidden rounded-[28px] border border-white/15 bg-echo-surface/80 sm:w-72"
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={trackKey}
                initial={{ opacity: 0, scale: 0.91, y: 16, filter: 'blur(8px)' }}
                animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, scale: 0.86, filter: 'blur(12px)' }}
                transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                className="h-full w-full"
              >
                <TrackCover
                  track={track}
                  loading="eager"
                  iconClassName="h-20 w-20"
                />
              </motion.div>
            </AnimatePresence>

            {isBuffering && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50 backdrop-blur-[2px]">
                <Loader2 className={cn('h-8 w-8 animate-spin text-echo-secondary')} />
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  )
}
