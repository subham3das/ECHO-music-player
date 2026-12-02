import mongoose from 'mongoose'
import { User } from '../models/User.js'

export function extractUploadedById(song) {
  if (!song?.uploadedBy) return ''
  if (typeof song.uploadedBy === 'object' && song.uploadedBy._id) {
    return song.uploadedBy._id.toString()
  }
  return song.uploadedBy.toString()
}

export function isSongUploader(song, userId) {
  if (!song || !userId) return false
  return extractUploadedById(song) === userId.toString()
}

export function canUserReadSong(song, userId) {
  if (!song) return false
  if (isSongUploader(song, userId)) return true
  const visibility = song.visibility || (song.sourceType === 'youtube' ? 'private' : 'global')
  return song.sourceType !== 'youtube' && visibility === 'global'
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
  const sourceType = song.sourceType || (song.youtubeId ? 'youtube' : 'upload')
  const artwork = song.coverImage || song.thumbnail || ''
  const uploader = formatUploader(song.uploadedBy)

  return {
    id,
    _id: id,
    type: sourceType === 'youtube' ? 'youtube' : 'audio',
    sourceType,
    importKind: song.importKind || '',
    title: song.title,
    artist: song.artist || 'Unknown Artist',
    album: song.album || (sourceType === 'youtube' ? 'YouTube' : 'Unknown Album'),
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
    youtubeUrl: song.youtubeUrl || '',
    youtubePlaylistId: song.youtubePlaylistId || '',
    sourcePlaylistName: song.sourcePlaylistName || '',
    visibility: song.visibility || (sourceType === 'youtube' ? 'private' : 'global'),
    uploadedBy: uploader,
    playCount: song.playCount || 0,
    isFavorite: Boolean(song.isFavorite),
    ...(addedByCount !== undefined ? { addedByCount } : {}),
    ...(inLibrary !== undefined ? { inLibrary: Boolean(inLibrary) } : {}),
    createdAt: song.createdAt,
    updatedAt: song.updatedAt,
  }
}
