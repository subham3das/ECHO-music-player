import mongoose from 'mongoose'
import { User } from '../models/User.js'

function extractUserId(ref) {
  if (!ref) return ''
  if (typeof ref === 'object' && ref._id) {
    return ref._id.toString()
  }
  return ref.toString()
}

export function isExternalSongDoc(song) {
  if (!song) return false
  return (
    song.sourceType === 'external' ||
    song.sourceType === 'youtube' ||
    Boolean(song.youtubeId) ||
    Boolean(song.externalUrl)
  )
}

export function extractUploadedById(song) {
  return extractUserId(song?.uploadedBy)
}

export function extractSharedById(song) {
  return extractUserId(song?.sharedBy) || extractUploadedById(song)
}

export function isSongUploader(song, userId) {
  if (!song || !userId) return false
  return extractUploadedById(song) === userId.toString()
}

export function canUserModifySong(song, userId, userRole = 'user') {
  if (!song || !userId) return false
  if (isExternalSongDoc(song)) {
    return extractSharedById(song) === userId.toString() || userRole === 'admin'
  }
  return isSongUploader(song, userId)
}

export function canUserReadSong(song, userId) {
  if (!song) return false
  if (isSongUploader(song, userId)) return true
  if (extractUserId(song.sharedBy) === userId?.toString()) return true
  if (isExternalSongDoc(song)) return true
  const visibility = song.visibility || 'global'
  return visibility === 'global'
}

export function formatUploader(uploadedBy) {
  if (!uploadedBy) return null
  if (typeof uploadedBy === 'object' && (uploadedBy._id || uploadedBy.id)) {
    const id = (uploadedBy._id || uploadedBy.id).toString()
    return {
      _id: id,
      id,
      name: uploadedBy.name || 'Echo User',
      avatar: uploadedBy.avatar || '',
    }
  }
  const id = uploadedBy.toString()
  return { _id: id, id, name: 'Echo User', avatar: '' }
}

export async function getAddedByCountMap(songIds = []) {
  const objectIds = []
  for (const id of songIds) {
    if (mongoose.isValidObjectId(id)) {
      objectIds.push(new mongoose.Types.ObjectId(id.toString()))
    }
  }
  if (objectIds.length === 0) return new Map()

  const rows = await User.aggregate([
    { $match: { librarySongs: { $in: objectIds } } },
    { $unwind: '$librarySongs' },
    { $match: { librarySongs: { $in: objectIds } } },
    { $group: { _id: '$librarySongs', count: { $sum: 1 } } },
  ])

  const counts = new Map()
  for (const row of rows) {
    counts.set(row._id.toString(), row.count)
  }
  return counts
}

export function serializeSong(songDoc, { addedByCount, inLibrary } = {}) {
  const song = typeof songDoc?.toObject === 'function' ? songDoc.toObject() : songDoc
  if (!song) return null
  const id = song._id?.toString() || song.id
  const rawSourceType =
    song.sourceType || (song.youtubeId || song.externalUrl ? 'external' : 'uploaded')
  const isExternal =
    rawSourceType === 'external' ||
    rawSourceType === 'youtube' ||
    Boolean(song.youtubeId) ||
    Boolean(song.externalUrl)
  const sourceType = isExternal ? 'external' : 'uploaded'
  const artwork = song.coverImage || song.thumbnail || ''
  const uploader = isExternal ? null : formatUploader(song.uploadedBy)
  const sharer = isExternal ? formatUploader(song.sharedBy || song.uploadedBy) : null

  return {
    id,
    _id: id,
    type: isExternal ? 'youtube' : 'audio',
    sourceType,
    platform: isExternal ? song.platform || 'youtube' : '',
    externalUrl: isExternal ? song.externalUrl || song.youtubeUrl || '' : '',
    metadataQuality: song.metadataQuality || 'approved',
    importKind: song.importKind || '',
    title: song.title,
    artist: song.artist || 'Unknown Artist',
    album: song.album || (isExternal ? 'YouTube' : 'Unknown Album'),
    genre: song.genre || '',
    year: song.year ?? null,
    thumbnail: song.thumbnail || artwork,
    coverImage: artwork,
    audioKey: song.audioKey || '',
    audioFile: song.audioFile || '',
    duration: song.duration || 0,
    fileSize: song.fileSize || 0,
    mimeType: song.mimeType || '',
    youtubeId: song.youtubeId || '',
    youtubeUrl: song.youtubeUrl || song.externalUrl || '',
    youtubePlaylistId: song.youtubePlaylistId || '',
    sourcePlaylistName: song.sourcePlaylistName || '',
    visibility: song.visibility || (isExternal ? 'private' : 'global'),
    uploadedBy: uploader,
    sharedBy: sharer,
    playCount: song.playCount || 0,
    isFavorite: Boolean(song.isFavorite),
    ...(addedByCount !== undefined ? { addedByCount } : {}),
    ...(inLibrary !== undefined ? { inLibrary: Boolean(inLibrary) } : {}),
    createdAt: song.createdAt,
    updatedAt: song.updatedAt,
  }
}
