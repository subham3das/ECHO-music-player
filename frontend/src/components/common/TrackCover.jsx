import { useState } from 'react'
import { Music2, Video } from 'lucide-react'
import { resolveArtworkUrl } from '../../utils/artwork.js'
import { cn } from '../../utils/cn'
import { isExternalTrack } from '../../utils/trackSource.js'

/**
 * Renders track artwork with automatic broken-image fallback to a clean Echo/YouTube icon tile.
 */
export function TrackCover({ track, alt, className, iconClassName = 'h-6 w-6', loading = 'lazy' }) {
  const artwork = resolveArtworkUrl(track)
  const [failedSrc, setFailedSrc] = useState('')
  const isExternal = isExternalTrack(track)
  const canShowImage = Boolean(artwork) && failedSrc !== artwork

  if (canShowImage) {
    return (
      <img
        src={artwork}
        alt={alt || track?.title || 'Track artwork'}
        loading={loading}
        decoding="async"
        onError={() => setFailedSrc(artwork)}
        className={cn('h-full w-full object-cover', className)}
      />
    )
  }

  return (
    <div
      className={cn(
        'flex h-full w-full items-center justify-center',
        isExternal
          ? 'bg-gradient-to-br from-echo-highlight/20 via-echo-surface to-echo-primary/15 text-echo-highlight'
          : 'bg-gradient-to-br from-echo-primary/25 via-echo-surface to-echo-secondary/20 text-echo-muted',
        className,
      )}
    >
      {isExternal ? <Video className={iconClassName} /> : <Music2 className={iconClassName} />}
    </div>
  )
}
