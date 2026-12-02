import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, Music2 } from 'lucide-react'
import { resolveArtworkUrl } from '../../utils/artwork.js'
import { cn } from '../../utils/cn'

export function PlayerArtwork({ track, isBuffering = false, size = 'md', className }) {
  const artworkUrl = resolveArtworkUrl(track)
  const sizeClasses = {
    sm: 'h-11 w-11 rounded-xl',
    md: 'h-12 w-12 rounded-xl',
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
          className="h-full w-full"
        >
          {artworkUrl ? (
            <img
              src={artworkUrl}
              alt={track.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-echo-muted">
              <Music2 className={size === 'lg' ? 'h-20 w-20' : 'h-5 w-5'} />
            </div>
          )}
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
