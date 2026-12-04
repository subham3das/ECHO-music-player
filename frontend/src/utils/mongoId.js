const MONGO_OBJECT_ID_RE = /^[a-f\d]{24}$/i

/**
 * Checks whether an ID is a persisted MongoDB ObjectId (as opposed to an
 * ephemeral client recommendation ID such as `yt:<youtubeId>`).
 */
export function isMongoObjectId(value) {
  return typeof value === 'string' && MONGO_OBJECT_ID_RE.test(value)
}

export function getTrackId(track) {
  return track?.id || track?._id || ''
}
