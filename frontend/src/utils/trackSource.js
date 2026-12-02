/**
 * Identifies external link-based tracks (e.g. YouTube) cleanly across both
 * canonical `sourceType: "external"` and legacy `"youtube"` payloads.
 */
export function isExternalTrack(track) {
  if (!track) return false
  return (
    track.sourceType === 'external' ||
    track.sourceType === 'youtube' ||
    track.type === 'youtube' ||
    track.trackType === 'youtube' ||
    Boolean(track.youtubeId) ||
    Boolean(track.externalUrl)
  )
}

/**
 * Normalizes any track object into one of the two queue source buckets:
 * `"youtube"` or `"uploaded"`, or `null` when missing.
 */
export function getTrackSourceType(track) {
  if (!track) return null
  return isExternalTrack(track) ? 'youtube' : 'uploaded'
}
