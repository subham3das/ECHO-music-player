import { Song } from '../models/Song.js'
import { YoutubeTrack } from '../models/YoutubeTrack.js'

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function mapAudioTrack(song) {
  return {
    id: song._id.toString(),
    _id: song._id.toString(),
    type: 'audio',
    title: song.title,
    artist: song.artist || 'Unknown Artist',
    album: song.album || 'Unknown Album',
    genre: song.genre || '',
    year: song.year ?? null,
    thumbnail: song.coverImage || '',
    coverImage: song.coverImage || '',
    duration: song.duration || 0,
    playCount: song.playCount || 0,
    isFavorite: Boolean(song.isFavorite),
    createdAt: song.createdAt,
  }
}

function mapYoutubeTrack(track) {
  const artwork = track.coverImage || track.thumbnail || ''
  return {
    id: track._id.toString(),
    _id: track._id.toString(),
    type: 'youtube',
    title: track.title,
    artist: track.artist || track.channel || 'YouTube',
    album: track.album || track.sourcePlaylistName || 'YouTube',
    thumbnail: artwork,
    coverImage: artwork,
    duration: track.duration || 0,
    youtubeId: track.youtubeId,
    youtubeUrl: track.youtubeUrl,
    sourceType: track.sourceType || 'single',
    youtubePlaylistId: track.youtubePlaylistId || '',
    sourcePlaylistName: track.sourcePlaylistName || '',
    playCount: track.playCount || 0,
    createdAt: track.createdAt,
  }
}

export async function getUnifiedLibrary({ userId, search, artist } = {}) {
  const songFilter = { uploadedBy: userId }
  const youtubeFilter = { addedBy: userId }

  if (search?.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i')
    songFilter.$or = [{ title: regex }, { artist: regex }, { album: regex }]
    youtubeFilter.$and = youtubeFilter.$and || []
    youtubeFilter.$and.push({
      $or: [{ title: regex }, { artist: regex }, { channel: regex }, { album: regex }],
    })
  }

  if (artist?.trim()) {
    const artistRegex = new RegExp(escapeRegex(artist.trim()), 'i')
    songFilter.artist = artistRegex
    youtubeFilter.$and = youtubeFilter.$and || []
    youtubeFilter.$and.push({
      $or: [{ artist: artistRegex }, { channel: artistRegex }],
    })
  }

  const [songs, youtubeTracks] = await Promise.all([
    Song.find(songFilter).sort({ createdAt: -1 }),
    YoutubeTrack.find(youtubeFilter).sort({ createdAt: -1 }),
  ])

  const combined = [...songs.map(mapAudioTrack), ...youtubeTracks.map(mapYoutubeTrack)]

  combined.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  )

  return combined
}
