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
  canUserModifySong,
  canUserReadSong,
  getAddedByCountMap,
  isExternalSongDoc,
  serializeSong,
} from '../utils/songPresenter.js'
import { computeContributorScore, computeUploaderBadges } from '../utils/uploaderBadges.js'
import {
  buildAudioKey,
  deleteFile as deleteB2File,
  getFileStream as getB2FileStream,
  uploadFile as uploadB2File,
} from './b2Storage.js'
import { recordListeningEvent, updateListeningProgress } from './listeningHistoryService.js'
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
const EXTERNAL_SOURCE_TYPES = { $in: ['external', 'youtube'] }
const GLOBAL_SHOWCASE_FILTER = {
  $or: [
    { sourceType: UPLOADED_SOURCE_TYPES, visibility: 'global' },
    { sourceType: EXTERNAL_SOURCE_TYPES },
  ],
}

function dedupeShowcaseDocs(docs = [], limit = 8) {
  const seen = new Set()
  const out = []
  for (const doc of docs) {
    if (!doc?._id) continue
    const isExt = doc.sourceType === 'external' || doc.sourceType === 'youtube' || Boolean(doc.youtubeId)
    const key = isExt && doc.youtubeId ? `yt:${doc.youtubeId}` : doc._id.toString()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(doc)
    if (out.length >= limit) break
  }
  return out
}

const INVALID_ARTIST_VALUES = new Set([
  '',
  'unknown',
  'unknown artist',
  'various',
  'various artists',
  'n/a',
  'none',
  'artist',
])

const INVALID_TITLE_VALUES = new Set([
  '',
  'untitled',
  'unknown',
  'audio',
  'song',
  'track',
  'new recording',
  'recording',
])

/**
 * Gates Echo Global Library visibility so missing/placeholder artist or junk
 * titles stay private until fixed by the contributor.
 */
export function evaluateMetadataQuality({ title = '', artist = '' } = {}) {
  const cleanTitle = String(title || '').trim()
  const cleanArtist = String(artist || '').trim()
  const titleLower = cleanTitle.toLowerCase()
  const artistLower = cleanArtist.toLowerCase()
  const reasons = []

  if (
    cleanTitle.length < 2 ||
    INVALID_TITLE_VALUES.has(titleLower) ||
    /^(track|audio|song|recording)[\s_-]*\d*$/i.test(cleanTitle)
  ) {
    reasons.push('Valid song title is required')
  }

  if (cleanArtist.length < 2 || INVALID_ARTIST_VALUES.has(artistLower)) {
    reasons.push('Real artist name is required before publishing to Global Library')
  }

  return {
    approved: reasons.length === 0,
    reasons,
  }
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
      await User.updateOne({ _id: userId }, { $inc: { duplicateUploadsCount: 1 } }).catch(() => {})
      throw new ApiError(409, 'This song already exists in your uploads', 'DUPLICATE_SONG')
    }

    const quality = evaluateMetadataQuality({
      title: finalMeta.title,
      artist: finalMeta.artist,
    })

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
        visibility: quality.approved ? 'global' : 'private',
        metadataQuality: quality.approved ? 'approved' : 'needs_metadata',
        sourceType: 'uploaded',
      })

      await User.updateOne(
        { _id: userId },
        {
          $addToSet: { librarySongs: song._id },
          $inc: { totalUploadsCount: 1 },
        },
      )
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
  userRole = 'user',
  updates = {},
  coverFile,
  removeCover = false,
}) {
  try {
    validateCoverSize(coverFile)
    const song = await getSongForUser(songId, userId, { requireOwner: true, userRole })
    const isExternal = isExternalSongDoc(song)

    const nextTitle =
      updates.title !== undefined && String(updates.title).trim()
        ? String(updates.title).trim()
        : song.title
    const nextArtist =
      updates.artist !== undefined
        ? String(updates.artist).trim() || 'Unknown Artist'
        : song.artist

    if (!isExternal && (nextTitle !== song.title || nextArtist !== song.artist)) {
      const duplicate = await Song.findOne({
        _id: { $ne: song._id },
        uploadedBy: userId,
        sourceType: UPLOADED_SOURCE_TYPES,
        title: new RegExp(`^${escapeRegex(nextTitle)}$`, 'i'),
        artist: new RegExp(`^${escapeRegex(nextArtist)}$`, 'i'),
      })
      if (duplicate) {
        throw new ApiError(409, 'Another song with this title and artist already exists', 'DUPLICATE_SONG')
      }
    }

    song.title = nextTitle
    song.artist = nextArtist
    if (!isExternal) {
      const nextQuality = evaluateMetadataQuality({ title: nextTitle, artist: nextArtist })
      song.metadataQuality = nextQuality.approved ? 'approved' : 'needs_metadata'
      song.visibility = nextQuality.approved ? 'global' : 'private'
    } else {
      song.visibility = 'global'
    }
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

    await song.populate([
      { path: 'uploadedBy', select: 'name avatar' },
      { path: 'sharedBy', select: 'name avatar' },
    ])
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

export async function getSongForUser(
  songId,
  userId,
  { requireOwner = false, userRole = 'user' } = {},
) {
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
    ? canUserModifySong(song, userId, userRole)
    : canUserReadSong(song, userId)

  if (!allowed) {
    throw new ApiError(403, 'Not authorized to access this song', 'FORBIDDEN')
  }

  return song
}

export async function getSongDetailsForUser(songId, userId) {
  const song = await getSongForUser(songId, userId)
  const uploaderId = song.uploadedBy?._id || song.uploadedBy
  const isExternal = song.sourceType === 'youtube' || song.sourceType === 'external'
  const [countsMap, inLibrary, uploaderMeta] = await Promise.all([
    getAddedByCountMap([song._id]),
    User.exists({ _id: userId, librarySongs: song._id }),
    !isExternal && uploaderId ? getUploaderStatsSummary(uploaderId) : null,
  ])

  const serialized = serializeSong(song, {
    addedByCount: countsMap.get(song._id.toString()) ?? 0,
    inLibrary: Boolean(inLibrary),
  })

  if (uploaderMeta && serialized.uploadedBy) {
    serialized.uploadedBy = {
      ...serialized.uploadedBy,
      songsUploaded: uploaderMeta.approvedUploads,
      approvedUploads: uploaderMeta.approvedUploads,
      communityAdds: uploaderMeta.songsSaved,
      contributorScore: uploaderMeta.contributorScore,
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

export async function recordSongProgress(songId, userId, progressSec = 0) {
  const song = await getSongForUser(songId, userId)
  const saved = await updateListeningProgress({
    userId,
    songId: song._id,
    progressSec,
  })
  return {
    songId: song._id.toString(),
    progressSec: saved?.progressSec ?? 0,
  }
}

export async function getHomeFeedForUser(userId) {
  const user = await User.findById(userId).select('librarySongs').lean()
  const libraryIds = (user?.librarySongs || []).map((id) => id.toString())
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)

  const [
    historyRows,
    favoriteRows,
    recentTrendingStats,
    libraryDocs,
    popularUploadedDocs,
    allMostPlayedRaw,
    newUploadDocs,
    communityLinksRaw,
    recentlySharedRaw,
    globalPool,
    earlyContributors,
  ] = await Promise.all([
    ListeningHistory.find({ user: userId })
      .sort({ playedAt: -1 })
      .limit(30)
      .populate({
        path: 'song',
        populate: [
          { path: 'uploadedBy', select: 'name avatar' },
          { path: 'sharedBy', select: 'name avatar' },
        ],
      }),
    Favorite.find({ user: userId })
      .sort({ createdAt: -1 })
      .limit(15)
      .populate('song', 'title artist youtubeId'),
    ListeningHistory.aggregate([
      { $match: { playedAt: { $gte: since } } },
      { $group: { _id: '$song', recentPlays: { $sum: 1 } } },
      { $sort: { recentPlays: -1 } },
      { $limit: 30 },
    ]),
    libraryIds.length > 0
      ? Song.find({ _id: { $in: libraryIds } })
          .populate('uploadedBy', 'name avatar')
          .populate('sharedBy', 'name avatar')
          .sort({ createdAt: -1 })
          .limit(12)
      : [],
    Song.find({ sourceType: UPLOADED_SOURCE_TYPES, visibility: 'global' })
      .populate('uploadedBy', 'name avatar')
      .sort({ playCount: -1, createdAt: -1 })
      .limit(8),
    Song.find(GLOBAL_SHOWCASE_FILTER)
      .populate('uploadedBy', 'name avatar')
      .populate('sharedBy', 'name avatar')
      .sort({ playCount: -1, createdAt: -1 })
      .limit(24),
    Song.find({ sourceType: UPLOADED_SOURCE_TYPES, visibility: 'global' })
      .populate('uploadedBy', 'name avatar')
      .sort({ createdAt: -1 })
      .limit(8),
    Song.find({ sourceType: EXTERNAL_SOURCE_TYPES })
      .populate('sharedBy', 'name avatar')
      .populate('uploadedBy', 'name avatar')
      .sort({ playCount: -1, createdAt: -1 })
      .limit(24),
    Song.find({ sourceType: EXTERNAL_SOURCE_TYPES })
      .populate('sharedBy', 'name avatar')
      .populate('uploadedBy', 'name avatar')
      .sort({ createdAt: -1 })
      .limit(24),
    Song.find(GLOBAL_SHOWCASE_FILTER)
      .populate('uploadedBy', 'name avatar')
      .populate('sharedBy', 'name avatar')
      .sort({ playCount: -1, createdAt: -1 })
      .limit(32),
    getTopUploadersLeaderboard(6),
  ])

  const recentSeen = new Set()
  const recentDocs = []
  const resumeMetaMap = new Map()
  for (const row of historyRows) {
    const song = row.song
    if (!song?._id) continue
    const id = song._id.toString()
    if (recentSeen.has(id)) continue
    recentSeen.add(id)
    recentDocs.push(song)
    resumeMetaMap.set(id, {
      resumePositionSec: Math.max(0, Number(row.progressSec ?? row.durationPlayed ?? 0) || 0),
      lastPlayedAt: row.playedAt || null,
    })
    if (recentDocs.length >= 10) break
  }

  const recentTrendingIds = recentTrendingStats.map((r) => r._id)
  const recentPlayWeight = new Map(
    recentTrendingStats.map((r) => [r._id.toString(), r.recentPlays]),
  )
  const recentTrendingSongs =
    recentTrendingIds.length > 0
      ? await Song.find({ ...GLOBAL_SHOWCASE_FILTER, _id: { $in: recentTrendingIds } })
          .populate('uploadedBy', 'name avatar')
          .populate('sharedBy', 'name avatar')
      : []

  const trendingMergedMap = new Map()
  for (const s of [...recentTrendingSongs, ...allMostPlayedRaw]) {
    if (s?._id) trendingMergedMap.set(s._id.toString(), s)
  }
  const trendingAllSorted = Array.from(trendingMergedMap.values()).sort((a, b) => {
    const scoreA = (recentPlayWeight.get(a._id.toString()) || 0) * 3 + (a.playCount || 0)
    const scoreB = (recentPlayWeight.get(b._id.toString()) || 0) * 3 + (b.playCount || 0)
    if (scoreB !== scoreA) return scoreB - scoreA
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  })

  const recentlyAddedCombined = [...newUploadDocs, ...recentlySharedRaw].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  )

  const mostPlayedDocs = dedupeShowcaseDocs(allMostPlayedRaw, 8)
  const trendingDocs = dedupeShowcaseDocs(trendingAllSorted, 8)
  const communityLinkDocs = dedupeShowcaseDocs(communityLinksRaw, 8)
  const recentlySharedDocs = dedupeShowcaseDocs(recentlySharedRaw, 8)
  const recentlyAddedDocs = dedupeShowcaseDocs(recentlyAddedCombined, 10)
  const spotlightDoc = mostPlayedDocs[0] || trendingDocs[0] || newUploadDocs[0] || null

  const artistScores = new Map()
  const scoreArtist = (rawArtist, weight) => {
    const clean = String(rawArtist || '').trim()
    const lower = clean.toLowerCase()
    if (!clean || lower === 'unknown artist' || lower === 'unknown' || lower === 'youtube') return
    artistScores.set(clean, (artistScores.get(clean) || 0) + weight)
  }
  for (const row of favoriteRows) scoreArtist(row?.song?.artist, 3)
  for (const doc of recentDocs) scoreArtist(doc?.artist, 1)
  const topLikedArtist =
    Array.from(artistScores.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || null

  const favoriteArtists = new Set(recentDocs.map((s) => (s.artist || '').toLowerCase()).filter(Boolean))
  const recommendedPool = dedupeShowcaseDocs(
    globalPool.filter((doc) => !libraryIds.includes(doc._id.toString())),
    24,
  )
  const recommendedDocs = recommendedPool
    .sort((a, b) => {
      const aArtistMatch = favoriteArtists.has((a.artist || '').toLowerCase()) ? 1 : 0
      const bArtistMatch = favoriteArtists.has((b.artist || '').toLowerCase()) ? 1 : 0
      if (bArtistMatch !== aArtistMatch) return bArtistMatch - aArtistMatch
      return (b.playCount || 0) - (a.playCount || 0)
    })
    .slice(0, 8)

  const uniqueMap = new Map()
  for (const doc of [
    spotlightDoc,
    ...recentDocs,
    ...libraryDocs,
    ...popularUploadedDocs,
    ...mostPlayedDocs,
    ...trendingDocs,
    ...communityLinkDocs,
    ...recentlySharedDocs,
    ...recentlyAddedDocs,
    ...newUploadDocs,
    ...recommendedDocs,
  ]) {
    if (doc?._id) uniqueMap.set(doc._id.toString(), doc)
  }

  const hydratedAll = await hydrateSongs(Array.from(uniqueMap.values()), userId)
  const byId = new Map(hydratedAll.map((item) => [item._id, item]))

  return {
    mostPlayedSpotlight: spotlightDoc ? byId.get(spotlightDoc._id.toString()) || null : null,
    recentlyPlayed: recentDocs
      .map((doc) => {
        const hydrated = byId.get(doc._id.toString())
        if (!hydrated) return null
        const resume = resumeMetaMap.get(doc._id.toString())
        return {
          ...hydrated,
          resumePositionSec: resume?.resumePositionSec || 0,
          lastPlayedAt: resume?.lastPlayedAt || null,
        }
      })
      .filter(Boolean),
    mostPlayed: mostPlayedDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
    trending: trendingDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
    trendingUploaded: popularUploadedDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
    communityLinks: communityLinkDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
    recentlyShared: recentlySharedDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
    recentlyAdded: recentlyAddedDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
    newUploads: newUploadDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
    earlyContributors,
    becauseYouLiked: topLikedArtist ? { artist: topLikedArtist } : null,
    recommended: recommendedDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
    library: libraryDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
    popular: popularUploadedDocs.map((doc) => byId.get(doc._id.toString())).filter(Boolean),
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

function countValidMetadataSongs(songs = []) {
  let valid = 0
  for (const s of songs) {
    if (evaluateMetadataQuality({ title: s.title, artist: s.artist }).approved) {
      valid += 1
    }
  }
  return valid
}

async function getUploaderStatsSummary(uploaderId) {
  if (!mongoose.isValidObjectId(uploaderId)) return null
  const uid = new mongoose.Types.ObjectId(uploaderId.toString())
  const [userDoc, approvedSongDocs, totalAllUploads, addsMap, orderMap] = await Promise.all([
    User.findById(uid).select('totalUploadsCount deletedUploadsCount duplicateUploadsCount').lean(),
    Song.find({ uploadedBy: uid, sourceType: UPLOADED_SOURCE_TYPES, visibility: 'global' })
      .select('title artist playCount')
      .lean(),
    Song.countDocuments({ uploadedBy: uid, sourceType: UPLOADED_SOURCE_TYPES }),
    getCommunityAddsByUploaderMap([uid]),
    getContributorOrderMap(),
  ])

  const approvedUploads = approvedSongDocs.length
  const totalPlays = approvedSongDocs.reduce((sum, s) => sum + (s.playCount || 0), 0)
  const songsSaved = addsMap.get(uid.toString()) || 0
  const deletedUploads = userDoc?.deletedUploadsCount || 0
  const duplicateUploads = userDoc?.duplicateUploadsCount || 0
  const totalUploads = Math.max(
    userDoc?.totalUploadsCount || 0,
    totalAllUploads + deletedUploads,
  )
  const correctMetadataUploads = countValidMetadataSongs(approvedSongDocs)
  const contributorScore = computeContributorScore({
    approvedUploads,
    correctMetadataUploads,
    songsSaved,
    songPlays: totalPlays,
    deletedUploads,
    duplicateUploads,
  })
  const contributorOrder = orderMap.get(uid.toString()) ?? null

  return {
    totalUploads,
    approvedUploads,
    songsUploaded: approvedUploads,
    communityAdds: songsSaved,
    songsSaved,
    playsReceived: totalPlays,
    totalPlays,
    deletedUploads,
    duplicateUploads,
    contributorScore,
    badges: computeUploaderBadges({
      songsUploaded: approvedUploads,
      communityAdds: songsSaved,
      contributorOrder,
      contributorScore,
    }),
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
      totalUploads: stats?.totalUploads ?? uploads.length,
      approvedUploads: stats?.approvedUploads ?? uploads.length,
      songsUploaded: stats?.songsUploaded ?? uploads.length,
      communityAdds: stats?.communityAdds ?? 0,
      songsSaved: stats?.songsSaved ?? 0,
      playsReceived: stats?.playsReceived ?? totalPlays,
      totalPlays,
      deletedUploads: stats?.deletedUploads ?? 0,
      duplicateUploads: stats?.duplicateUploads ?? 0,
      contributorScore: stats?.contributorScore ?? 0,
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
          songTitlesAndArtists: {
            $push: { title: '$title', artist: '$artist' },
          },
        },
      },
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
          deletedUploadsCount: { $ifNull: ['$user.deletedUploadsCount', 0] },
          duplicateUploadsCount: { $ifNull: ['$user.duplicateUploadsCount', 0] },
          songsUploaded: 1,
          totalPlays: 1,
          songTitlesAndArtists: 1,
        },
      },
    ]),
    getContributorOrderMap(),
  ])

  const addsMap = await getCommunityAddsByUploaderMap(rows.map((r) => r.rawUserId))

  const scored = rows.map((row) => {
    const songsSaved = addsMap.get(row.userId) || 0
    const contributorOrder = orderMap.get(row.userId) ?? null
    const correctMetadataUploads = countValidMetadataSongs(row.songTitlesAndArtists)
    const contributorScore = computeContributorScore({
      approvedUploads: row.songsUploaded,
      correctMetadataUploads,
      songsSaved,
      songPlays: row.totalPlays,
      deletedUploads: row.deletedUploadsCount || 0,
      duplicateUploads: row.duplicateUploadsCount || 0,
    })

    return {
      userId: row.userId,
      name: row.name,
      avatar: row.avatar || '',
      approvedUploads: row.songsUploaded,
      songsUploaded: row.songsUploaded,
      songsSaved,
      communityAdds: songsSaved,
      playsReceived: row.totalPlays,
      totalPlays: row.totalPlays,
      deletedUploads: row.deletedUploadsCount || 0,
      duplicateUploads: row.duplicateUploadsCount || 0,
      contributorScore,
      badges: computeUploaderBadges({
        songsUploaded: row.songsUploaded,
        communityAdds: songsSaved,
        contributorOrder,
        contributorScore,
      }),
    }
  })

  scored.sort((a, b) => {
    if (b.contributorScore !== a.contributorScore) return b.contributorScore - a.contributorScore
    if (b.approvedUploads !== a.approvedUploads) return b.approvedUploads - a.approvedUploads
    return b.totalPlays - a.totalPlays
  })

  return scored.slice(0, safeLimit).map((row, idx) => ({
    rank: idx + 1,
    ...row,
  }))
}

export async function getSongStreamData(songId, userId, rangeHeader) {
  const song = await getSongForUser(songId, userId)
  if (!song.audioKey && !song.audioFile && (song.sourceType === 'youtube' || song.sourceType === 'external')) {
    throw new ApiError(
      400,
      'External links play inside the app using the external player',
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

export async function deleteUserSong(songId, userId, userRole = 'user') {
  const song = await getSongForUser(songId, userId, { requireOwner: true, userRole })
  const isEchoUpload = song.sourceType !== 'youtube' && song.sourceType !== 'external'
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
    ...(isEchoUpload
      ? [User.updateOne({ _id: userId }, { $inc: { deletedUploadsCount: 1 } })]
      : []),
  ])

  await song.deleteOne()
  return { id: song._id.toString() }
}
