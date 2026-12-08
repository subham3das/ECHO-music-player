import { AnimatePresence, motion } from 'framer-motion'
import { Check, Plus } from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { useLibraryStore } from '../../store/libraryStore.js'
import { cn } from '../../utils/cn'
import { triggerHaptic } from '../../utils/haptics.js'
import { saveEchoMixTrackToEcho } from '../../utils/autoMix.js'
import { isMongoObjectId } from '../../utils/mongoId.js'

export function LibraryButton({
  track,
  size = 'md',
  className,
  stopPropagation = true,
  onAfterToggle,
}) {
  const trackId = track?.id || track?._id
  const inStore = useLibraryStore((state) =>
    Boolean(trackId) && state.tracks.some((item) => (item.id || item._id) === trackId),
  )
  const toggleLibrary = useLibraryStore((state) => state.toggleLibrary)
  const toast = useToast()

  const isAdded = inStore

  const handleClick = async (event) => {
    if (stopPropagation) event.stopPropagation()
    if (!track || !trackId) return
    triggerHaptic('light')
    const nextAdded = !isAdded
    onAfterToggle?.(nextAdded)
    try {
      let targetTrack = { ...track, _id: trackId, id: trackId }
      if (!isMongoObjectId(trackId) && track.youtubeId) {
        const saved = await saveEchoMixTrackToEcho(track)
        if (!saved) {
          onAfterToggle?.(!nextAdded)
          return
        }
        const savedId = saved._id || saved.id
        targetTrack = { ...saved, _id: savedId, id: savedId }
      }
      await toggleLibrary(targetTrack)
    } catch {
      onAfterToggle?.(!nextAdded)
      toast.error('Library update failed', 'Could not update your library.')
    }
  }

  const sizeClass = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-10 w-10' : 'h-9 w-9'

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.82 }}
      animate={{ scale: isAdded ? [1, 1.24, 0.94, 1] : [1, 0.92, 1] }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      onClick={handleClick}
      aria-label={isAdded ? 'In your library (click to remove)' : 'Save to library'}
      title={isAdded ? 'In Library' : 'Add to Library'}
      aria-pressed={isAdded}
      className={cn(
        'flex shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors duration-200 hover:bg-[var(--echo-hover)] select-none',
        sizeClass,
        isAdded ? 'text-echo-secondary' : 'text-echo-muted hover:text-echo-text',
        className,
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        {isAdded ? (
          <motion.span
            key="added"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={{ duration: 0.16 }}
            className={cn(
              'flex items-center justify-center rounded-full bg-echo-secondary text-echo-bg shadow-sm',
              size === 'lg' ? 'h-6 w-6' : 'h-5 w-5',
            )}
          >
            <Check className={cn(size === 'lg' ? 'h-3.5 w-3.5' : 'h-3 w-3', 'stroke-[2.75]')} />
          </motion.span>
        ) : (
          <motion.span
            key="add"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ duration: 0.16 }}
            className="flex items-center justify-center"
          >
            <Plus className={size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'} />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  )
}
