import mongoose from 'mongoose'
import { validateCoverSize } from '../middleware/uploadMiddleware.js'
import { Song } from '../models/Song.js'
import { ApiError } from '../utils/ApiError.js'
import {
  extractAudioMetadata,
  generateFallbackArtwork,
  normalizeMetadata,
} from './metadataService.js'
import {
  deleteCoverArtwork,
  deleteFile,
  getCoverFilePath,
  getFilePath,
  uploadCoverArtwork,
  uploadFile,
} from './storageService.js'

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function parseOptionalYear(rawYear) {
  if (rawYear === undefined) return undefined
  if (rawYear === null || String(rawYear).trim() === '') return null
  const num = Number.parseInt(String(rawYear).trim(), 10)
  if (!Number.isInteger(num) || num < 1900 || num > 2100) {
    throw new ApiError(400, 'Year must be between 1900 and 2100', 'INVALID_YEAR')
  }
  return num
}

async function cleanupUploadedFiles(audioFile, coverFile) {
  if (audioFile?.filename) {
    await deleteFile(`uploads/audio/${audioFile.filename}`).catch(() => {})
  }
  if (coverFile?.filename) {
    await deleteCoverArtwork(`uploads/covers/${coverFile.filename}`).catch(() => {})
  }
}

export async function createUploadedSong({
  file,
  coverFile,
  userId,
  metadataOverrides = {},
}) {
  if (!file) {
    throw new ApiError(400, 'Audio file is required (field name: audio)', 'MISSING_FILE')
  }

  try {
    validateCoverSize(coverFile)

    const extracted = await extractAudioMetadata(file.path || file.buffer, {
      originalname: file.originalname,
      mimetype: file.mimetype,
    })

    const hasNameOverride = Boolean(metadataOverrides.title?.trim() || metadataOverrides.artist?.trim())
    const baseCover =
      hasNameOverride && extracted.coverImage?.startsWith('data:image/svg+xml')
        ? ''
        : extracted.coverImage

    const finalMeta = normalizeMetadata({
      title: metadataOverrides.title?.trim() || extracted.title,
      artist: metadataOverrides.artist?.trim() || extracted.artist,
      album: metadataOverrides.album?.trim() || extracted.album,
      genre: metadataOverrides.genre?.trim() || extracted.genre,
      year: metadataOverrides.year !== undefined ? parseOptionalYear(metadataOverrides.year) : extracted.year,
      coverImage: baseCover,
      duration: extracted.duration,
    })

    const existing = await Song.findOne({
      uploadedBy: userId,
      title: new RegExp(`^${escapeRegex(finalMeta.title)}$`, 'i'),
      artist: new RegExp(`^${escapeRegex(finalMeta.artist)}$`, 'i'),
    })
    if (existing) {
      throw new ApiError(409, 'This song already exists in your library', 'DUPLICATE_SONG')
    }

    const stored = await uploadFile({
      buffer: file.buffer,
      filePath: file.path,
      filename: file.filename,
      originalname: file.originalname,
    })

    let uploadedCoverPath = ''
    if (coverFile) {
      try {
        const storedCover = await uploadCoverArtwork({
          buffer: coverFile.buffer,
          filePath: coverFile.path,
          filename: coverFile.filename,
          originalname: coverFile.originalname,
          mimetype: coverFile.mimetype,
        })
        uploadedCoverPath = storedCover.url
      } catch (error) {
        await deleteFile(stored.key).catch(() => {})
        throw error
      }
    }

    try {
      const song = await Song.create({
        title: finalMeta.title,
        artist: finalMeta.artist,
        album: finalMeta.album,
        genre: finalMeta.genre || '',
        year: finalMeta.year ?? null,
        coverImage: uploadedCoverPath || finalMeta.coverImage,
        audioFile: stored.key,
        duration: finalMeta.duration,
        fileSize: stored.size,
        mimeType: file.mimetype || 'audio/mpeg',
        uploadedBy: userId,
      })

      return song
    } catch (error) {
      await deleteFile(stored.key).catch(() => {})
      if (uploadedCoverPath) {
        await deleteCoverArtwork(uploadedCoverPath).catch(() => {})
      }
      throw error
    }
  } catch (error) {
    await cleanupUploadedFiles(file, coverFile)
    throw error
  }
}

export async function updateSongForUser({
  songId,
  userId,
  updates = {},
  coverFile,
  removeCover = false,
}) {
  try {
    validateCoverSize(coverFile)
    const song = await getSongForUser(songId, userId)

    const nextTitle =
      updates.title !== undefined && String(updates.title).trim()
        ? String(updates.title).trim()
        : song.title
    const nextArtist =
      updates.artist !== undefined
        ? String(updates.artist).trim() || 'Unknown Artist'
        : song.artist

    if (nextTitle !== song.title || nextArtist !== song.artist) {
      const duplicate = await Song.findOne({
        _id: { $ne: song._id },
        uploadedBy: userId,
        title: new RegExp(`^${escapeRegex(nextTitle)}$`, 'i'),
        artist: new RegExp(`^${escapeRegex(nextArtist)}$`, 'i'),
      })
      if (duplicate) {
        throw new ApiError(409, 'Another song with this title and artist already exists', 'DUPLICATE_SONG')
      }
    }

    song.title = nextTitle
    song.artist = nextArtist
    if (updates.album !== undefined) {
      song.album = String(updates.album).trim() || 'Unknown Album'
    }
    if (updates.genre !== undefined) {
      song.genre = String(updates.genre).trim()
    }
    if (updates.year !== undefined) {
      song.year = parseOptionalYear(updates.year)
    }

    const previousCover = song.coverImage
    let newlyUploadedCover = ''

    if (coverFile) {
      const uploaded = await uploadCoverArtwork({
        buffer: coverFile.buffer,
        filePath: coverFile.path,
        filename: coverFile.filename,
        originalname: coverFile.originalname,
        mimetype: coverFile.mimetype,
      })
      newlyUploadedCover = uploaded.url
      song.coverImage = uploaded.url
    } else if (removeCover === true || removeCover === 'true') {
      song.coverImage = generateFallbackArtwork({ title: nextTitle, artist: nextArtist })
    } else if (!song.coverImage || song.coverImage.startsWith('data:image/svg+xml')) {
      song.coverImage = generateFallbackArtwork({ title: nextTitle, artist: nextArtist })
    }

    try {
      await song.save()
    } catch (error) {
      if (newlyUploadedCover) {
        await deleteCoverArtwork(newlyUploadedCover).catch(() => {})
      }
      throw error
    }

    if ((newlyUploadedCover || removeCover === true || removeCover === 'true') && previousCover) {
      await deleteCoverArtwork(previousCover).catch(() => {})
    }

    return song
  } catch (error) {
    if (coverFile?.filename) {
      await deleteCoverArtwork(`uploads/covers/${coverFile.filename}`).catch(() => {})
    }
    throw error
  }
}

export async function listUserSongs({ userId, search, artist, page = 1, limit = 20 }) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1)
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20))
  const skip = (safePage - 1) * safeLimit

  const filter = { uploadedBy: userId }

  if (search?.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i')
    filter.$or = [{ title: regex }, { artist: regex }, { album: regex }]
  }

  if (artist?.trim()) {
    filter.artist = new RegExp(escapeRegex(artist.trim()), 'i')
  }

  const [songs, total] = await Promise.all([
    Song.find(filter).sort({ createdAt: -1 }).skip(skip).limit(safeLimit),
    Song.countDocuments(filter),
  ])

  return {
    songs,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit) || 1,
    },
  }
}

export async function getSongForUser(songId, userId) {
  if (!mongoose.isValidObjectId(songId)) {
    throw new ApiError(400, 'Invalid song ID', 'INVALID_ID')
  }

  const song = await Song.findById(songId)
  if (!song) {
    throw new ApiError(404, 'Song not found', 'SONG_NOT_FOUND')
  }

  if (song.uploadedBy.toString() !== userId.toString()) {
    throw new ApiError(403, 'Not authorized to access this song', 'FORBIDDEN')
  }

  return song
}

export async function getSongStreamData(songId, userId) {
  const song = await getSongForUser(songId, userId)
  if (song.audioFile) {
    const { filePath, size } = await getFilePath(song.audioFile)
    return { song, filePath, size }
  }
  if (song.sourceType === 'youtube') {
    return { song, filePath: null, size: song.fileSize || 0 }
  }
  const { filePath, size } = await getFilePath(song.audioFile)
  return { song, filePath, size }
}

export async function getSongCoverData(filename) {
  return getCoverFilePath(filename)
}

export async function deleteUserSong(songId, userId) {
  const song = await getSongForUser(songId, userId)
  if (song.audioFile) {
    await deleteFile(song.audioFile).catch(() => {})
  }
  await deleteCoverArtwork(song.coverImage).catch(() => {})
  await song.deleteOne()
  return { id: song._id.toString() }
}
