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

  const tiltX = useMotionValue(0)
  const tiltY = useMotionValue(0)
  const smoothRotateX = useSpring(tiltX, { stiffness: 180, damping: 24 })
  const smoothRotateY = useSpring(tiltY, { stiffness: 180, damping: 24 })

  // Sync artwork beat scale to real Web Audio FFT onset analysis when active
  useEffect(() => {
    if (!isActive) return undefined
    let rafId = 0

    const tick = () => {
      if (!document.hidden && beatScaleRef.current) {
        const reactive = sampleAudioReactive({
          isUploadedWebAudio,
          isPlaying,
        })
        const scale = isPlaying
          ? 1 + reactive.beat * 0.085 + Math.max(0, reactive.bass - 0.1) * 0.025
          : 1
        beatScaleRef.current.style.transform = `scale(${scale.toFixed(4)})`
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
            isUploadedWebAudio={isUploadedWebAudio}
            isPlaying={isPlaying}
            pointerRef={pointerRef}
          />
        )}
      </Suspense>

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
          className="transition-[box-shadow] duration-300 will-change-transform"
        >
          <div
            style={{
              boxShadow: isPlaying
                ? '0 22px 54px rgba(0,0,0,0.58), 0 10px 28px rgba(0,0,0,0.42)'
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
