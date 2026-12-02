import { Song } from '../models/Song.js'

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function mapTrack(song) {
  const artwork = song.coverImage || song.thumbnail || ''
  return {
    id: song._id.toString(),
    _id: song._id.toString(),
    type: 'audio',
    sourceType: song.sourceType || 'upload',
    importKind: song.importKind || '',
    title: song.title,
    artist: song.artist || 'Unknown Artist',
    album: song.album || 'Unknown Album',
    genre: song.genre || '',
    year: song.year ?? null,
    thumbnail: song.thumbnail || artwork,
    coverImage: artwork,
    duration: song.duration || 0,
    youtubeId: song.youtubeId || '',
    youtubeUrl: song.youtubeUrl || '',
    youtubePlaylistId: song.youtubePlaylistId || '',
    sourcePlaylistName: song.sourcePlaylistName || '',
    playCount: song.playCount || 0,
    isFavorite: Boolean(song.isFavorite),
    createdAt: song.createdAt,
  }
}

export async function getUnifiedLibrary({ userId, search, artist } = {}) {
  const filter = { uploadedBy: userId }

  if (search?.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i')
    filter.$or = [{ title: regex }, { artist: regex }, { album: regex }]
  }

  if (artist?.trim()) {
    filter.artist = new RegExp(escapeRegex(artist.trim()), 'i')
  }

  const songs = await Song.find(filter).sort({ createdAt: -1 })
  return songs.map(mapTrack)
}
