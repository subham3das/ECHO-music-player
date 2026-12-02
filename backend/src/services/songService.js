import fs from 'node:fs/promises'
import mongoose from 'mongoose'
import { validateCoverSize } from '../middleware/uploadMiddleware.js'
import { Favorite } from '../models/Favorite.js'
import { ListeningHistory } from '../models/ListeningHistory.js'
import { Playlist } from '../models/Playlist.js'
import { Song } from '../models/Song.js'
import { User } from '../models/User.js'
import { ApiError } from '../utils/ApiError.js'
import {
  canUserReadSong,
  getAddedByCountMap,
  isSongUploader,
  serializeSong,
} from '../utils/songPresenter.js'
import { computeUploaderBadges } from '../utils/uploaderBadges.js'
import {
  buildAudioKey,
  deleteFile as deleteB2File,
  getFileStream as getB2FileStream,
  uploadFile as uploadB2File,
} from './b2Storage.js'
import { recordListeningEvent } from './listeningHistoryService.js'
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
} from './storageService.js'

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const UPLOADED_SOURCE_TYPES = { $in: ['uploaded', 'upload'] }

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

async function hydrateSongs(songDocs, userId) {
  const user = userId ? await User.findById(userId).select('librarySongs').lean() : null
  const librarySet = new Set((user?.librarySongs || []).map((id) => id.toString()))
  const countsMap = await getAddedByCountMap(songDocs.map((song) => song._id))

  return songDocs.map((song) => {
    const id = song._id.toString()
    return serializeSong(song, {
      addedByCount: countsMap.get(id) ?? 0,
      inLibrary: librarySet.has(id),
    })
  })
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
      sourceType: UPLOADED_SOURCE_TYPES,
      title: new RegExp(`^${escapeRegex(finalMeta.title)}$`, 'i'),
      artist: new RegExp(`^${escapeRegex(finalMeta.artist)}$`, 'i'),
    })
    if (existing) {
      throw new ApiError(409, 'This song already exists in your uploads', 'DUPLICATE_SONG')
    }

    const audioBuffer = file.buffer || (file.path ? await fs.readFile(file.path) : null)
    const audioMimeType = file.mimetype || 'audio/mpeg'
    const audioKey = buildAudioKey(userId, file.originalname)

    const stored = await uploadB2File(audioBuffer, audioKey, audioMimeType)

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
        await deleteB2File(stored.key).catch(() => {})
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
        audioKey: stored.key,
        audioFile: '',
        duration: finalMeta.duration,
        fileSize: stored.size,
        mimeType: audioMimeType,
        uploadedBy: userId,
        visibility: 'global',
        sourceType: 'uploaded',
      })

      await User.updateOne({ _id: userId }, { $addToSet: { librarySongs: song._id } })
      await song.populate('uploadedBy', 'name avatar')

      return serializeSong(song, { addedByCount: 1, inLibrary: true })
    } catch (error) {
      await deleteB2File(stored.key).catch(() => {})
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
    const song = await getSongForUser(songId, userId, { requireOwner: true })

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

    await song.populate('uploadedBy', 'name avatar')
    return serializeSong(song)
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

  const filter = { uploadedBy: userId, sourceType: UPLOADED_SOURCE_TYPES }

  if (search?.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i')
    filter.$or = [{ title: regex }, { artist: regex }, { album: regex }]
  }

  if (artist?.trim()) {
    filter.artist = new RegExp(escapeRegex(artist.trim()), 'i')
  }

  const [songs, total] = await Promise.all([
    Song.find(filter)
      .populate('uploadedBy', 'name avatar')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit),
    Song.countDocuments(filter),
  ])

  const hydrated = await hydrateSongs(songs, userId)

  return {
    songs: hydrated,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit) || 1,
    },
  }
}

export async function getSongForUser(songId, userId, { requireOwner = false } = {}) {
  if (!mongoose.isValidObjectId(songId)) {
    throw new ApiError(400, 'Invalid song ID', 'INVALID_ID')
  }

  const song = await Song.findById(songId)
    .populate('uploadedBy', 'name avatar')
    .populate('sharedBy', 'name avatar')
  if (!song) {
    throw new ApiError(404, 'Song not found', 'SONG_NOT_FOUND')
  }

  const allowed = requireOwner
    ? isSongUploader(song, userId)
    : canUserReadSong(song, userId)

  if (!allowed) {
    throw new ApiError(403, 'Not authorized to access this song', 'FORBIDDEN')
  }

  return song
}

export async function getSongDetailsForUser(songId, userId) {
  const song = await getSongForUser(songId, userId)
  const uploaderId = song.uploadedBy?._id || song.uploadedBy
  const isYoutube = song.sourceType === 'youtube'
  const [countsMap, inLibrary, uploaderMeta] = await Promise.all([
    getAddedByCountMap([song._id]),
    isYoutube ? false : User.exists({ _id: userId, librarySongs: song._id }),
    !isYoutube && uploaderId ? getUploaderStatsSummary(uploaderId) : null,
  ])

  const serialized = serializeSong(song, {
    addedByCount: countsMap.get(song._id.toString()) ?? 0,
    inLibrary: Boolean(inLibrary),
  })

  if (uploaderMeta && serialized.uploadedBy) {
    serialized.uploadedBy = {
      ...serialized.uploadedBy,
      songsUploaded: uploaderMeta.songsUploaded,
      communityAdds: uploaderMeta.communityAdds,
      badges: uploaderMeta.badges,
    }
  }

  return serialized
}

export async function browseGlobalSongs({
  userId,
  section = 'all',
  search = '',
  page = 1,
  limit = 24,
}) {
  const baseFilter = { sourceType: UPLOADED_SOURCE_TYPES, visibility: 'global' }
  if (search?.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i')
    baseFilter.$or = [{ title: regex }, { artist: regex }, { album: regex }]
  }

  const safeLimit = Math.min(60, Math.max(1, Number.parseInt(limit, 10) || 24))
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1)
  const skip = (safePage - 1) * safeLimit

  const computeTrendingDocs = async (take) => {
    const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
    const historyTop = await ListeningHistory.aggregate([
      { $match: { playedAt: { $gte: since } } },
      { $group: { _id: '$song', recentPlays: { $sum: 1 } } },
      { $sort: { recentPlays: -1 } },
      { $limit: take * 2 },
    ])

    const recentIds = historyTop.map((row) => row._id)
    const recentPlayWeight = new Map(historyTop.map((row) => [row._id.toString(), row.recentPlays]))

    const [recentHistorySongs, fallbackSongs] = await Promise.all([
      recentIds.length > 0
        ? Song.find({ ...baseFilter, _id: { $in: recentIds } }).populate('uploadedBy', 'name avatar')
        : [],
      Song.find(baseFilter)
        .populate('uploadedBy', 'name avatar')
        .sort({ playCount: -1, createdAt: -1 })
        .limit(take),
    ])

    const combined = new Map()
    for (const song of recentHistorySongs) {
      combined.set(song._id.toString(), song)
    }
    for (const song of fallbackSongs) {
      const key = song._id.toString()
      if (!combined.has(key)) combined.set(key, song)
    }

    return Array.from(combined.values())
      .sort((a, b) => {
        const scoreA = (recentPlayWeight.get(a._id.toString()) || 0) * 3 + (a.playCount || 0)
        const scoreB = (recentPlayWeight.get(b._id.toString()) || 0) * 3 + (b.playCount || 0)
        if (scoreB !== scoreA) return scoreB - scoreA
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      })
      .slice(0, take)
  }

  if (section === 'all') {
    const sectionLimit = Math.min(20, safeLimit)
    const [recentDocs, popularDocs, trendingDocs] = await Promise.all([
      Song.find(baseFilter)
        .populate('uploadedBy', 'name avatar')
        .sort({ createdAt: -1 })
        .limit(sectionLimit),
      Song.find(baseFilter)
        .populate('uploadedBy', 'name avatar')
        .sort({ playCount: -1, createdAt: -1 })
        .limit(sectionLimit),
      computeTrendingDocs(sectionLimit),
    ])

    const uniqueMap = new Map()
    for (const doc of [...recentDocs, ...popularDocs, ...trendingDocs]) {
      uniqueMap.set(doc._id.toString(), doc)
    }
    const hydratedAll = await hydrateSongs(Array.from(uniqueMap.values()), userId)
    const byId = new Map(hydratedAll.map((item) => [item._id, item]))

    return {
      recentlyUploaded: recentDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
      trending: trendingDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
      popular: popularDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
    }
  }

  let docs = []
  const total = await Song.countDocuments(baseFilter)
  if (section === 'trending') {
    const allTrending = await computeTrendingDocs(skip + safeLimit)
    docs = allTrending.slice(skip, skip + safeLimit)
  } else if (section === 'popular') {
    docs = await Song.find(baseFilter)
      .populate('uploadedBy', 'name avatar')
      .sort({ playCount: -1, createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
  } else {
    docs = await Song.find(baseFilter)
      .populate('uploadedBy', 'name avatar')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
  }

  const songs = await hydrateSongs(docs, userId)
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

export async function recordSongPlay(songId, userId, durationPlayed = 0) {
  const song = await getSongForUser(songId, userId)
  const updated = await Song.findByIdAndUpdate(
    song._id,
    { $inc: { playCount: 1 } },
    { new: true },
  )
  await recordListeningEvent({ userId, songId: song._id, durationPlayed })
  return {
    songId: song._id.toString(),
    playCount: updated?.playCount ?? (song.playCount || 0) + 1,
  }
}

export async function getHomeFeedForUser(userId) {
  const user = await User.findById(userId).select('librarySongs').lean()
  const libraryIds = (user?.librarySongs || []).map((id) => id.toString())

  const [historyRows, libraryDocs, popularDocs, globalPool] = await Promise.all([
    ListeningHistory.find({ user: userId })
      .sort({ playedAt: -1 })
      .limit(30)
      .populate({
        path: 'song',
        populate: { path: 'uploadedBy', select: 'name avatar' },
      }),
    libraryIds.length > 0
      ? Song.find({ _id: { $in: libraryIds } })
          .populate('uploadedBy', 'name avatar')
          .sort({ createdAt: -1 })
          .limit(12)
      : [],
    Song.find({ sourceType: UPLOADED_SOURCE_TYPES, visibility: 'global' })
      .populate('uploadedBy', 'name avatar')
      .sort({ playCount: -1, createdAt: -1 })
      .limit(8),
    Song.find({ sourceType: UPLOADED_SOURCE_TYPES, visibility: 'global' })
      .populate('uploadedBy', 'name avatar')
      .sort({ playCount: -1, createdAt: -1 })
      .limit(24),
  ])

  const recentSeen = new Set()
  const recentDocs = []
  for (const row of historyRows) {
    const song = row.song
    if (!song?._id) continue
    const id = song._id.toString()
    if (recentSeen.has(id)) continue
    recentSeen.add(id)
    recentDocs.push(song)
    if (recentDocs.length >= 8) break
  }

  const favoriteArtists = new Set(recentDocs.map((s) => (s.artist || '').toLowerCase()).filter(Boolean))
  const recommendedDocs = globalPool
    .filter((doc) => !libraryIds.includes(doc._id.toString()))
    .sort((a, b) => {
      const aArtistMatch = favoriteArtists.has((a.artist || '').toLowerCase()) ? 1 : 0
      const bArtistMatch = favoriteArtists.has((b.artist || '').toLowerCase()) ? 1 : 0
      if (bArtistMatch !== aArtistMatch) return bArtistMatch - aArtistMatch
      return (b.playCount || 0) - (a.playCount || 0)
    })
    .slice(0, 8)

  const uniqueMap = new Map()
  for (const doc of [...recentDocs, ...libraryDocs, ...popularDocs, ...recommendedDocs]) {
    uniqueMap.set(doc._id.toString(), doc)
  }

  const hydratedAll = await hydrateSongs(Array.from(uniqueMap.values()), userId)
  const byId = new Map(hydratedAll.map((item) => [item._id, item]))

  return {
    recentlyPlayed: recentDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
    recommended: recommendedDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
    library: libraryDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
    popular: popularDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
  }
}

async function getContributorOrderMap() {
  const earliest = await Song.aggregate([
    { $match: { sourceType: { $in: ['uploaded', 'upload'] }, visibility: 'global' } },
    { $group: { _id: '$uploadedBy', firstUploadAt: { $min: '$createdAt' } } },
    { $sort: { firstUploadAt: 1 } },
    { $limit: 50 },
  ])
  const orderMap = new Map()
  earliest.forEach((row, index) => {
    orderMap.set(row._id.toString(), index + 1)
  })
  return orderMap
}

async function getCommunityAddsByUploaderMap(uploaderObjectIds = []) {
  if (uploaderObjectIds.length === 0) return new Map()
  const uploaderSongs = await Song.find({
    uploadedBy: { $in: uploaderObjectIds },
    sourceType: UPLOADED_SOURCE_TYPES,
    visibility: 'global',
  })
    .select('_id uploadedBy')
    .lean()

  if (uploaderSongs.length === 0) return new Map()

  const countsBySong = await getAddedByCountMap(uploaderSongs.map((s) => s._id))
  const addsByUploader = new Map()
  for (const s of uploaderSongs) {
    const uid = s.uploadedBy.toString()
    const c = countsBySong.get(s._id.toString()) || 0
    addsByUploader.set(uid, (addsByUploader.get(uid) || 0) + c)
  }
  return addsByUploader
}

async function getUploaderStatsSummary(uploaderId) {
  if (!mongoose.isValidObjectId(uploaderId)) return null
  const uid = new mongoose.Types.ObjectId(uploaderId.toString())
  const [songsUploaded, addsMap, orderMap] = await Promise.all([
    Song.countDocuments({ uploadedBy: uid, sourceType: UPLOADED_SOURCE_TYPES, visibility: 'global' }),
    getCommunityAddsByUploaderMap([uid]),
    getContributorOrderMap(),
  ])
  const communityAdds = addsMap.get(uid.toString()) || 0
  const contributorOrder = orderMap.get(uid.toString()) ?? null
  return {
    songsUploaded,
    communityAdds,
    badges: computeUploaderBadges({ songsUploaded, communityAdds, contributorOrder }),
  }
}

export async function getUploaderProfileForUser(uploaderId, viewerId) {
  if (!mongoose.isValidObjectId(uploaderId)) {
    throw new ApiError(400, 'Invalid uploader ID', 'INVALID_ID')
  }
  const user = await User.findById(uploaderId).select('name avatar createdAt').lean()
  if (!user) {
    throw new ApiError(404, 'Uploader not found', 'USER_NOT_FOUND')
  }

  const [songDocs, stats] = await Promise.all([
    Song.find({ uploadedBy: uploaderId, sourceType: UPLOADED_SOURCE_TYPES, visibility: 'global' })
      .populate('uploadedBy', 'name avatar')
      .sort({ createdAt: -1 })
      .limit(50),
    getUploaderStatsSummary(uploaderId),
  ])

  const uploads = await hydrateSongs(songDocs, viewerId)
  const totalPlays = uploads.reduce((sum, s) => sum + (s.playCount || 0), 0)

  return {
    user: {
      id: user._id.toString(),
      _id: user._id.toString(),
      name: user.name,
      avatar: user.avatar || '',
      joinedAt: user.createdAt,
    },
    stats: {
      songsUploaded: stats?.songsUploaded ?? uploads.length,
      communityAdds: stats?.communityAdds ?? 0,
      totalPlays,
    },
    badges: stats?.badges || [],
    uploads,
  }
}

export async function getTopUploadersLeaderboard(limit = 50) {
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50))
  const [rows, orderMap] = await Promise.all([
    Song.aggregate([
      { $match: { sourceType: { $in: ['uploaded', 'upload'] }, visibility: 'global' } },
      {
        $group: {
          _id: '$uploadedBy',
          songsUploaded: { $sum: 1 },
          totalPlays: { $sum: '$playCount' },
        },
      },
      { $sort: { songsUploaded: -1, totalPlays: -1 } },
      { $limit: safeLimit },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'user',
        },
      },
      { $unwind: '$user' },
      {
        $project: {
          _id: 0,
          rawUserId: '$_id',
          userId: { $toString: '$_id' },
          name: '$user.name',
          avatar: '$user.avatar',
          songsUploaded: 1,
          totalPlays: 1,
        },
      },
    ]),
    getContributorOrderMap(),
  ])

  const addsMap = await getCommunityAddsByUploaderMap(rows.map((r) => r.rawUserId))

  return rows.map((row, idx) => {
    const communityAdds = addsMap.get(row.userId) || 0
    const contributorOrder = orderMap.get(row.userId) ?? null
    return {
      rank: idx + 1,
      userId: row.userId,
      name: row.name,
      avatar: row.avatar || '',
      songsUploaded: row.songsUploaded,
      totalPlays: row.totalPlays,
      communityAdds,
      badges: computeUploaderBadges({
        songsUploaded: row.songsUploaded,
        communityAdds,
        contributorOrder,
      }),
    }
  })
}

export async function getSongStreamData(songId, userId, rangeHeader) {
  const song = await getSongForUser(songId, userId)
  if (!song.audioKey && !song.audioFile && song.sourceType === 'youtube') {
    throw new ApiError(
      400,
      'YouTube tracks play inside the app using the YouTube player',
      'YOUTUBE_IN_APP_ONLY',
    )
  }

  if (song.audioKey) {
    const b2Stream = await getB2FileStream(song.audioKey, rangeHeader)
    return {
      storage: 'b2',
      song,
      ...b2Stream,
    }
  }

  const { filePath, size } = await getFilePath(song.audioFile)
  return { storage: 'local', song, filePath, size }
}

export async function getSongCoverData(filename) {
  return getCoverFilePath(filename)
}

export async function deleteUserSong(songId, userId) {
  const song = await getSongForUser(songId, userId, { requireOwner: true })
  if (song.audioKey) {
    await deleteB2File(song.audioKey)
  }
  if (song.audioFile) {
    await deleteFile(song.audioFile).catch(() => {})
  }
  await deleteCoverArtwork(song.coverImage).catch(() => {})

  await Promise.all([
    User.updateMany({ librarySongs: song._id }, { $pull: { librarySongs: song._id } }),
    Playlist.updateMany({ songs: song._id }, { $pull: { songs: song._id } }),
    Favorite.deleteMany({ song: song._id }),
    ListeningHistory.deleteMany({ song: song._id }),
  ])

  await song.deleteOne()
  return { id: song._id.toString() }
}
