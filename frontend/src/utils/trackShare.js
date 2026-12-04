import { getTrackId, isMongoObjectId } from './mongoId.js'

export async function shareTrack(track, toast) {
  if (!track) return
  const id = getTrackId(track)
  const shareUrl =
    track.youtubeUrl ||
    track.externalUrl ||
    (isMongoObjectId(id) && typeof window !== 'undefined'
      ? `${window.location.origin}/songs/${id}`
      : typeof window !== 'undefined'
        ? window.location.href
        : '')

  const title = track.title || 'Echo Track'
  const text = `Listen to "${title}" by ${track.artist || track.channel || 'Echo Artist'} on Echo`

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ title, text, url: shareUrl })
      return
    } catch (err) {
      if (err?.name === 'AbortError') return
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText && shareUrl) {
    try {
      await navigator.clipboard.writeText(shareUrl)
      toast?.success?.('Link copied', `${title} link copied to clipboard.`)
      return
    } catch {
      // Fall through cleanly
    }
  }

  toast?.info?.('Share ready', shareUrl || title)
}
