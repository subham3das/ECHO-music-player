import { motion } from 'framer-motion'
import { Heart } from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { useFavoriteStore } from '../../store/favoriteStore.js'
import { cn } from '../../utils/cn'
import { saveEchoMixTrackToEcho } from '../../utils/autoMix.js'
import { isMongoObjectId } from '../../utils/mongoId.js'

export function FavoriteButton({
  track,
  onToggle,
  size = 'md',
  className,
  iconClassName,
  stopPropagation = true,
}) {
  const trackId = track?.id || track?._id
  const isLiked = useFavoriteStore((state) =>
    Boolean(trackId) && state.favorites.some((item) => (item.id || item._id) === trackId),
  )
  const toggleFavorite = useFavoriteStore((state) => state.toggleFavorite)
  const toast = useToast()

  const handleClick = async (event) => {
    if (stopPropagation) event.stopPropagation()
    if (!track || !trackId) return
    if (onToggle) {
      onToggle(track)
      return
    }
    try {
      let targetTrack = { ...track, _id: trackId }
      if (!isMongoObjectId(trackId) && track.youtubeId) {
        const saved = await saveEchoMixTrackToEcho(track)
        if (!saved) return
        targetTrack = saved
      }
      await toggleFavorite({ ...targetTrack, _id: targetTrack._id || targetTrack.id })
    } catch (err) {
      toast.error('Favorite failed', err?.message || 'Unable to update favorite status.')
    }
  }

  const sizeClass = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-10 w-10' : 'h-9 w-9'
  const heartSize = size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.8 }}
      animate={{ scale: isLiked ? [1, 1.28, 0.94, 1] : [1, 0.92, 1] }}
      transition={{ duration: 0.32, ease: 'easeOut' }}
      onClick={handleClick}
      aria-label={isLiked ? 'Remove from favorites' : 'Add to favorites'}
      aria-pressed={isLiked}
      className={cn(
        'flex shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors duration-200 hover:bg-[var(--echo-hover)] select-none',
        sizeClass,
        isLiked ? 'text-echo-highlight' : 'text-echo-muted hover:text-echo-text',
        className,
      )}
    >
      <Heart
        className={cn(
          heartSize,
          'transition-all duration-200',
          isLiked && 'fill-current scale-105',
          iconClassName,
        )}
      />
    </motion.button>
  )
}
