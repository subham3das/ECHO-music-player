import { AnimatePresence, motion } from 'framer-motion'
import { Loader2 } from 'lucide-react'
import { cn } from '../../utils/cn'
import { TrackCover } from '../common/TrackCover'

export function PlayerArtwork({
  track,
  isBuffering = false,
  size = 'md',
  spinning = false,
  spinActive = false,
  className,
}) {
  const sizeClasses = {
    sm: spinning ? 'h-11 w-11 rounded-full' : 'h-11 w-11 rounded-xl',
    md: spinning ? 'h-12 w-12 rounded-full' : 'h-12 w-12 rounded-xl',
    lg: 'w-[min(76vw,300px)] aspect-square sm:w-72 rounded-[26px]',
  }

  return (
    <div
      className={cn(
        'relative shrink-0 overflow-hidden border border-echo-border bg-gradient-to-br from-echo-primary/25 via-echo-surface to-echo-secondary/20',
        sizeClasses[size],
        className,
      )}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={track?._id || 'idle'}
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.94 }}
          transition={{ duration: 0.2 }}
          className={cn(
            'h-full w-full',
            spinning && 'animate-[spin_18s_linear_infinite]',
            spinning && !spinActive && '[animation-play-state:paused]',
          )}
        >
          <TrackCover
            track={track}
            loading="eager"
            iconClassName={size === 'lg' ? 'h-20 w-20' : 'h-5 w-5'}
          />
        </motion.div>
      </AnimatePresence>

      {isBuffering && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50 backdrop-blur-[2px]">
          <Loader2 className={cn('animate-spin text-echo-secondary', size === 'lg' ? 'h-8 w-8' : 'h-4 w-4')} />
        </div>
      )}
    </div>
  )
}
