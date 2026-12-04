import { isExternalTrack } from './trackSource.js'

export const COLLECTION_SORT_OPTIONS = [
  { label: 'Recently Added', value: 'recent' },
  { label: 'Title A–Z', value: 'title' },
  { label: 'Artist A–Z', value: 'artist' },
  { label: 'Most Played', value: 'plays' },
]

/**
 * Splits a heterogeneous array of tracks into Echo uploaded audio tracks
 * and YouTube community link tracks without mixing them.
 */
export function splitTracksBySource(tracks = []) {
  const uploaded = []
  const youtube = []

  for (const track of tracks) {
    if (!track) continue
    if (isExternalTrack(track)) {
      youtube.push(track)
    } else {
      uploaded.push(track)
    }
  }

  return { uploaded, youtube }
}

/**
 * Filters a single-source track list by search query and optional exact artist.
 */
export function filterTracks(tracks = [], { search = '', artist = '' } = {}) {
  const needle = search.trim().toLowerCase()
  const artistFilter = artist.trim().toLowerCase()

  return tracks.filter((track) => {
    if (artistFilter) {
      const trackArtist = (track.artist || track.channel || 'Unknown Artist').toLowerCase()
      if (trackArtist !== artistFilter) return false
    }

    if (!needle) return true

    const fields = [
      track.title,
      track.artist,
      track.album,
      track.channel,
      track.sharedBy?.name,
      track.uploadedBy?.name,
    ]
    return fields.some((field) => typeof field === 'string' && field.toLowerCase().includes(needle))
  })
}

/**
 * Returns a new array sorted according to `sortBy`.
 */
export function sortTracks(tracks = [], sortBy = 'recent') {
  const copy = [...tracks]
  switch (sortBy) {
    case 'title':
      return copy.sort((a, b) => (a.title || '').localeCompare(b.title || ''))
    case 'artist':
      return copy.sort((a, b) =>
        (a.artist || a.channel || 'Unknown Artist').localeCompare(
          b.artist || b.channel || 'Unknown Artist',
        ),
      )
    case 'plays':
      return copy.sort((a, b) => (b.playCount || 0) - (a.playCount || 0))
    case 'recent':
    default:
      return copy.sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
      )
  }
}

/**
 * Picks a random starting track and returns the remaining tracks from the same source.
 */
export function shuffleTracksForPlayback(tracks = []) {
  if (tracks.length === 0) return { first: null, upcoming: [] }
  const pool = [...tracks]
  const pickIdx = Math.floor(Math.random() * pool.length)
  const [first] = pool.splice(pickIdx, 1)
  return { first, upcoming: pool }
}
