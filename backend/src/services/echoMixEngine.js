import { Favorite } from '../models/Favorite.js'
import { ListeningHistory } from '../models/ListeningHistory.js'
import { Song } from '../models/Song.js'
import { User } from '../models/User.js'
import { serializeSong } from '../utils/songPresenter.js'

const EXTERNAL_SOURCE_TYPES = { $in: ['external', 'youtube'] }
const UPLOADED_SOURCE_TYPES = { $in: ['uploaded', 'upload'] }
const MIX_POOL_TTL_MS = 10 * 60 * 1000
const MIX_POOL_MAX_ENTRIES = 80
const DAILY_MIX_MAX_ENTRIES = 100
const echoMixPoolCache = new Map()
const recentMixSeenCache = new Map()
const dailyMixCache = new Map()

// Rejects lyric videos, audio-modified reuploads, covers, reactions, playlists, collections, compilations
const JUNK_PATTERNS = [
  /\blyrics?\b/i,
  /\blyrical\b/i,
  /\bslowed\b/i,
  /\breverb\b/i,
  /\bnightcore\b/i,
  /\b8d\b/i,
  /\b16d\b/i,
  /\bsped\s*up\b/i,
  /\bbass\s*boosted\b/i,
  /\bkaraoke\b/i,
  /\breaction\b/i,
  /\breacts?\b/i,
  /\bfull\s*album\b/i,
  /\bjukebox\b/i,
  /\bcompilation\b/i,
  /\bcollection\b/i,
  /\bplaylist\b/i,
  /\bnon[-\s]?stop\b/i,
  /\bmashup\b/i,
  /\bmegamix\b/i,
  /\b\d+\s*hour(s)?\b/i,
  /\bbest\s*of\b/i,
  /\bgreatest\s*hits\b/i,
  /\btop\s*\d+\s*songs\b/i,
  /\bguitar\s*lesson\b/i,
  /\bpiano\s*tutorial\b/i,
  /\bcover\s*by\b/i,
  /\(([^)]*\bcover\b[^)]*)\)/i,
  /\[([^\]]*\bcover\b[^\]]*)\]/i,
]

const OFFICIAL_CHANNEL_RE = /(\s-\s*topic$|vevo\b|official\b|records\b|t-series\b|sony\s*music\b|zee\s*music\b|yrf\b|universal\b|warner\b|columbia\b|atlantic\b|republic\b)/i
const OFFICIAL_TITLE_RE = /\b(official\s*(music\s*)?(video|audio|mv)|audio\s*release)\b/i

const SIMILAR_ARTISTS = {
  'arijit singh': ['Atif Aslam', 'Pritam', 'Vishal Mishra', 'Jubin Nautiyal', 'Darshan Raval', 'Armaan Malik'],
  'atif aslam': ['Arijit Singh', 'KK', 'Mohit Chauhan', 'Rahat Fateh Ali Khan', 'Anuv Jain'],
  'pritam': ['Arijit Singh', 'Amit Trivedi', 'Vishal-Shekhar', 'Sachin-Jigar', 'Shankar-Ehsaan-Loy'],
  'vishal mishra': ['Arijit Singh', 'Sachet Tandon', 'Darshan Raval', 'Pritam', 'Armaan Malik'],
  'darshan raval': ['Armaan Malik', 'Vishal Mishra', 'Arijit Singh', 'Jubin Nautiyal', 'Zaeden'],
  'anuv jain': ['Prateek Kuhad', 'The Local Train', 'When Chai Met Toast', 'Ritviz', 'Easy Wanderlings', 'Osho Jain'],
  'prateek kuhad': ['The Local Train', 'When Chai Met Toast', 'Ritviz', 'Easy Wanderlings', 'Anuv Jain', 'Taba Chake'],
  'the local train': ['When Chai Met Toast', 'Prateek Kuhad', 'Ritviz', 'Easy Wanderlings', 'Swastik The Band', 'Parvaaz'],
  'when chai met toast': ['Easy Wanderlings', 'Ritviz', 'Prateek Kuhad', 'The Local Train', 'Anuv Jain', 'Dream Note'],
  'ritviz': ['When Chai Met Toast', 'Easy Wanderlings', 'Zaeden', 'Prateek Kuhad', 'Anuv Jain', 'Nucleya'],
  'easy wanderlings': ['When Chai Met Toast', 'Prateek Kuhad', 'The Local Train', 'Anuv Jain', 'Taba Chake'],
  'the weeknd': ['Frank Ocean', 'Bruno Mars', 'Chase Atlantic', 'Miguel', 'Post Malone', 'Bryson Tiller'],
  'lana del rey': ['Cigarettes After Sex', 'Lorde', 'Mitski', 'Beach House', 'Arctic Monkeys'],
  'taylor swift': ['Sabrina Carpenter', 'Olivia Rodrigo', 'Gracie Abrams', 'Lorde', 'Maisie Peters'],
  'billie eilish': ['FINNEAS', 'Lorde', 'Clairo', 'Conan Gray', 'Olivia Rodrigo'],
  'coldplay': ['Imagine Dragons', 'OneRepublic', 'Keane', 'The Script', 'Snow Patrol'],
  'imagine dragons': ['OneRepublic', 'Coldplay', 'Fall Out Boy', 'Bastille', 'The Score'],
  'arctic monkeys': ['The Neighbourhood', 'Tame Impala', 'The Strokes', 'Cage The Elephant', 'Glass Animals'],
  'tame impala': ['MGMT', 'Pond', 'Foster The People', 'Mac DeMarco', 'Empire of the Sun'],
  'drake': ['Kendrick Lamar', 'J. Cole', 'Travis Scott', '21 Savage', 'Future', 'Metro Boomin'],
  'kendrick lamar': ['J. Cole', 'Baby Keem', 'Tyler, The Creator', 'Joey Bada$$', 'Anderson .Paak'],
  'ed sheeran': ['Shawn Mendes', 'Lewis Capaldi', 'Charlie Puth', 'James Arthur', 'Dean Lewis'],
  'dua lipa': ['Doja Cat', 'Ariana Grande', 'Kylie Minogue', 'Charli XCX', 'Miley Cyrus'],
  'bruno mars': ['Anderson .Paak', 'Silk Sonic', 'The Weeknd', 'Charlie Puth', 'Pharrell Williams'],
  'ap dhillon': ['Diljit Dosanjh', 'Karan Aujla', 'Shubh', 'Sidhu Moose Wala', 'Talwiinder'],
  'diljit dosanjh': ['AP Dhillon', 'Karan Aujla', 'Harrdy Sandhu', 'Guru Randhawa', 'Ammy Virk'],
}

const GENRE_QUERIES = {
  hindi: ['bollywood romantic official music video', 'hindi indie acoustic official audio', 'indian pop official release'],
  punjabi: ['punjabi pop official music video', 'punjabi chill hits official audio'],
  indie: ['indie alternative official music video', 'dream pop bedroom pop official audio'],
  rnb: ['modern rnb soul official audio', 'synth pop official music video'],
  hiphop: ['melodic hip hop official music video', 'rap official audio release'],
  rock: ['modern alt rock official video', 'indie rock official audio'],
  pop: ['contemporary pop official music video', 'synthwave pop official audio'],
  electronic: ['electronic chillout official audio', 'melodic house official release'],
}

const EXPLORATION_QUERIES = [
  'indie synth pop official music video',
  'soulful neo soul official audio',
  'acoustic singer songwriter official video',
  'ambient electronic official audio',
  'alternative rnb official music video',
  'dream pop indie official release',
  'nu disco funk official audio',
  'indian indie acoustic official video',
]

const MOOD_SPECS = {
  'late-night': {
    label: 'Late Night',
    queries: ['dark rnb chill official audio', 'late night dream pop official video', 'midnight neo soul official audio'],
  },
  chill: {
    label: 'Chill',
    queries: ['indie acoustic relaxing official audio', 'chill folk pop official video', 'mellow soul official audio'],
  },
  workout: {
    label: 'Workout',
    queries: ['high energy hip hop official music video', 'electronic dance official audio', 'alt rock anthem official video'],
  },
  study: {
    label: 'Study',
    queries: ['ambient neo classical official audio', 'instrumental jazz hop official audio', 'cinematic instrumental official'],
  },
  drive: {
    label: 'Drive',
    queries: ['synthwave retrowave official audio', 'night pop official music video', 'alt rock driving song official'],
  },
  sad: {
    label: 'Sad',
    queries: ['acoustic ballad heartbreak official video', 'emotional indie folk official audio', 'soulful piano ballad official'],
  },
  happy: {
    label: 'Happy',
    queries: ['upbeat indie pop official music video', 'feel good funk pop official audio', 'summer pop hits official video'],
  },
}

const DAILY_MIX_THEMES = [
  {
    id: 'indie',
    name: 'Daily Mix 1',
    theme: 'Indie',
    subtitle: 'Acoustic, bedroom pop & indie bands',
    defaultArtists: ['Anuv Jain', 'Prateek Kuhad', 'The Local Train', 'When Chai Met Toast', 'Ritviz', 'Easy Wanderlings'],
    fallbackQueries: ['indian indie official audio', 'indie folk acoustic official music video'],
    accent: 'from-violet-600/35 via-indigo-500/20 to-slate-900/70 border-violet-400/35',
  },
  {
    id: 'hindi-pop',
    name: 'Daily Mix 2',
    theme: 'Hindi Pop',
    subtitle: 'Modern Bollywood & soulful vocals',
    defaultArtists: ['Arijit Singh', 'Vishal Mishra', 'Pritam', 'Atif Aslam', 'Darshan Raval'],
    fallbackQueries: ['hindi pop official music video', 'bollywood soulful official audio'],
    accent: 'from-rose-600/35 via-pink-500/20 to-slate-900/70 border-rose-400/35',
  },
  {
    id: 'international',
    name: 'Daily Mix 3',
    theme: 'International',
    subtitle: 'Global pop, R&B & alt crossovers',
    defaultArtists: ['The Weeknd', 'Billie Eilish', 'Coldplay', 'Arctic Monkeys', 'Tame Impala', 'Dua Lipa'],
    fallbackQueries: ['contemporary pop official music video', 'modern rnb official audio'],
    accent: 'from-cyan-500/35 via-sky-500/20 to-slate-900/70 border-cyan-400/35',
  },
  {
    id: 'chill',
    name: 'Daily Mix 4',
    theme: 'Chill',
    subtitle: 'Laid-back late evening grooves',
    defaultArtists: ['Lana Del Rey', 'Cigarettes After Sex', 'Frank Ocean', 'Prateek Kuhad', 'Clairo'],
    fallbackQueries: ['chill acoustic indie official audio', 'mellow neo soul official audio'],
    accent: 'from-amber-500/30 via-orange-500/20 to-stone-900/70 border-amber-400/35',
  },
  {
    id: 'workout',
    name: 'Daily Mix 5',
    theme: 'Workout',
    subtitle: 'High-tempo beats & adrenaline',
    defaultArtists: ['Imagine Dragons', 'Drake', 'Kendrick Lamar', 'AP Dhillon', 'Bruno Mars'],
    fallbackQueries: ['high energy hip hop official audio', 'electronic dance official music video'],
    accent: 'from-emerald-500/35 via-teal-500/20 to-slate-900/70 border-emerald-400/35',
  },
]

export function clearEchoMixPoolCache() {
  echoMixPoolCache.clear()
  recentMixSeenCache.clear()
  dailyMixCache.clear()
}

export function isUsableArtist(name = '') {
  const clean = String(name || '').trim().toLowerCase()
  return Boolean(
    clean &&
      clean !== 'unknown' &&
      clean !== 'unknown artist' &&
      clean !== 'youtube' &&
      clean !== 'various artists',
  )
}

export function normalizeSongFingerprint(title = '', artist = '') {
  const cleanTitle = String(title || '')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b(feat\.?|ft\.?|official|video|audio|mv|hd|4k)\b/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const cleanArtist = String(artist || '')
    .toLowerCase()
    .replace(/\s-\s*topic$/i, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return `${cleanTitle}::${cleanArtist}`
}

export function isJunkRecommendation(item = {}, seedTitle = '') {
  const rawTitle = String(item.rawTitle || item.title || '').trim()
  const channel = String(item.channel || '').trim()
  const combined = `${rawTitle} ${channel}`

  if (!rawTitle || !item.youtubeId) return true
  if (JUNK_PATTERNS.some((re) => re.test(combined))) return true

  if (/\bremix\b/i.test(rawTitle) && !/\bremix\b/i.test(seedTitle) && !OFFICIAL_CHANNEL_RE.test(channel)) {
    return true
  }

  const dur = Number(item.duration) || 0
  if (dur > 0 && (dur < 60 || dur > 600)) return true

  return false
}

export function scoreCandidate(item = {}, { preferredArtistsLower = new Set(), similarArtistsLower = new Set(), bucket = 'discovery' } = {}) {
  let score = 0
  const channel = String(item.channel || '').trim()
  const rawTitle = String(item.rawTitle || item.title || '').trim()
  const artistLower = String(item.artist || '').trim().toLowerCase()

  if (OFFICIAL_CHANNEL_RE.test(channel)) score += 45
  if (OFFICIAL_TITLE_RE.test(rawTitle)) score += 25
  if (artistLower && channel.toLowerCase().includes(artistLower)) score += 22

  if (item.alreadyExists && item.existingSong) {
    score += 12 + Math.min(20, (item.existingSong.playCount || 0) * 2)
  }

  if (artistLower && preferredArtistsLower.has(artistLower)) score += 18
  if (artistLower && similarArtistsLower.has(artistLower)) score += 22
  if (bucket === 'explore') score += 8

  const dur = Number(item.duration) || 0
  if (dur >= 120 && dur <= 340) score += 10

  return score
}

/**
 * Performs multi-hop BFS across the artist graph (e.g. Anuv Jain -> Prateek Kuhad -> The Local Train -> ...).
 */
export function getMultiHopSimilarArtists(preferredArtists = [], dbPoolDocs = [], maxResults = 14) {
  const seedLower = new Set(preferredArtists.map((a) => a.toLowerCase()))
  const visited = new Set(seedLower)
  const queue = preferredArtists.map((name) => ({ name, depth: 0 }))
  const discovered = []

  while (queue.length > 0 && discovered.length < maxResults) {
    const { name, depth } = queue.shift()
    if (depth >= 2) continue
    const neighbors = SIMILAR_ARTISTS[name.toLowerCase()] || []
    for (const rel of neighbors) {
      const lower = rel.toLowerCase()
      if (visited.has(lower)) continue
      visited.add(lower)
      discovered.push(rel)
      queue.push({ name: rel, depth: depth + 1 })
      if (discovered.length >= maxResults) break
    }
  }

  for (const doc of dbPoolDocs) {
    if (discovered.length >= maxResults) break
    const artist = String(doc?.artist || '').trim()
    const lower = artist.toLowerCase()
    if (!isUsableArtist(artist) || visited.has(lower)) continue
    visited.add(lower)
    discovered.push(artist)
  }

  return discovered
}

function inferGenres({ artists = [], titles = [] }) {
  const text = `${artists.join(' ')} ${titles.join(' ')}`.toLowerCase()
  const detected = []

  if (/(anuv|prateek|local train|chai met toast|ritviz|wanderlings|tame impala|arctic|clairo|lorde|mitski)/.test(text)) {
    detected.push('indie')
  }
  if (/(arijit|atif|pritam|jubin|vishal|shreya|neha|sonu|darshan|kesariya|tum hi|dil|pyaar|ishq)/.test(text)) {
    detected.push('hindi')
  }
  if (/(ap dhillon|diljit|karan aujla|shubh|sidhu|jatt)/.test(text)) {
    detected.push('punjabi')
  }
  if (/(weeknd|frank ocean|sza|miguel|brent|tiller|daniel caesar|khalid)/.test(text)) {
    detected.push('rnb')
  }
  if (/(drake|kendrick|j\.?\s*cole|travis|future|eminem|metro|kanye)/.test(text)) {
    detected.push('hiphop')
  }
  if (/(coldplay|imagine dragons|linkin park|queen|metallica|radiohead|green day)/.test(text)) {
    detected.push('rock')
  }
  if (/(calvin harris|daft punk|odesza|flume|martin garrix|fred again|kygo|ritviz)/.test(text)) {
    detected.push('electronic')
  }
  if (detected.length === 0) detected.push('pop', 'indie')

  return Array.from(new Set(detected))
}

function hashSeed(str = '') {
  let h = 2166136261
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function pickRandomDistinct(items = [], count = 1, offsetSeed = 0) {
  if (items.length <= count) return items
  const copy = [...items]
  let seed = (offsetSeed >>> 0) || 1
  for (let i = copy.length - 1; i > 0; i -= 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0
    const j = seed % (i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy.slice(0, count)
}

function interleaveDiverseMix({
  pools,
  limit,
  excludeYoutubeIds,
  excludeFingerprints,
  maxPerArtist = 2,
}) {
  // ~25% preferred, ~25% multi-hop similar, ~20% genre, ~15% community, ~15% random exploration
  const cadence = ['preferred', 'similar', 'genre', 'community', 'preferred', 'similar', 'explore']
  const artistCounts = new Map()
  const chosen = []
  const usedYt = new Set(excludeYoutubeIds)
  const usedFp = new Set(excludeFingerprints)
  const cursors = Object.fromEntries(Object.keys(pools).map((k) => [k, 0]))

  const takeNextFrom = (bucketName, ignoreCap = false) => {
    const list = pools[bucketName] || []
    while (cursors[bucketName] < list.length) {
      const candidate = list[cursors[bucketName]]
      cursors[bucketName] += 1
      if (!candidate?.youtubeId || usedYt.has(candidate.youtubeId)) continue
      const fp = normalizeSongFingerprint(candidate.title, candidate.artist)
      if (fp && usedFp.has(fp)) continue
      const artistKey = String(candidate.artist || '').trim().toLowerCase()
      if (!ignoreCap && artistKey && (artistCounts.get(artistKey) || 0) >= maxPerArtist) continue

      usedYt.add(candidate.youtubeId)
      if (fp) usedFp.add(fp)
      if (artistKey) artistCounts.set(artistKey, (artistCounts.get(artistKey) || 0) + 1)
      const { _score, rawTitle, ...cleanTrack } = candidate
      return cleanTrack
    }
    return null
  }

  let idleRounds = 0
  let step = 0
  while (chosen.length < limit && idleRounds < cadence.length * 2) {
    const bucket = cadence[step % cadence.length]
    step += 1
    const picked = takeNextFrom(bucket)
    if (picked) {
      chosen.push(picked)
      idleRounds = 0
    } else {
      idleRounds += 1
    }
  }

  if (chosen.length < limit) {
    for (const ignoreCap of [false, true]) {
      for (const bucket of Object.keys(pools)) {
        while (chosen.length < limit) {
          const picked = takeNextFrom(bucket, ignoreCap)
          if (!picked) break
          chosen.push(picked)
        }
      }
    }
  }

  return chosen
}

function recordSeenMixIds(uidStr, tracks = []) {
  const prev = recentMixSeenCache.get(uidStr)
  const set = prev && Date.now() - prev.at < MIX_POOL_TTL_MS ? new Set(prev.ids) : new Set()
  for (const t of tracks) {
    if (t?.youtubeId) set.add(t.youtubeId)
  }
  while (set.size > 48) {
    const oldest = set.values().next().value
    if (oldest) set.delete(oldest)
  }
  recentMixSeenCache.set(uidStr, { ids: set, at: Date.now() })
}

async function gatherUserTasteSignals(userId) {
  const [historyRows, favoriteRows, userDoc, communityTrendingDocs, recentUploadsDocs] = await Promise.all([
    userId
      ? ListeningHistory.find({ user: userId })
          .sort({ playedAt: -1 })
          .limit(30)
          .populate('song', 'title artist youtubeId sourceType')
      : [],
    userId
      ? Favorite.find({ user: userId })
          .sort({ createdAt: -1 })
          .limit(20)
          .populate('song', 'title artist youtubeId sourceType')
      : [],
    userId ? User.findById(userId).select('librarySongs').lean() : null,
    Song.find({ sourceType: EXTERNAL_SOURCE_TYPES, visibility: 'global' })
      .sort({ playCount: -1, createdAt: -1 })
      .limit(30)
      .populate('sharedBy', 'name avatar')
      .populate('uploadedBy', 'name avatar'),
    Song.find({ sourceType: UPLOADED_SOURCE_TYPES, visibility: 'global' })
      .sort({ createdAt: -1 })
      .limit(12)
      .select('title artist')
      .lean(),
  ])

  const libraryIds = (userDoc?.librarySongs || []).slice(0, 25)
  const libraryDocs =
    libraryIds.length > 0
      ? await Song.find({ _id: { $in: libraryIds } }).select('title artist youtubeId').lean()
      : []

  return { historyRows, favoriteRows, libraryDocs, communityTrendingDocs, recentUploadsDocs }
}

export async function generateEchoMix({
  userId,
  seedTitle = '',
  seedArtist = '',
  mood = '',
  mode = '',
  excludeYoutubeId = '',
  excludeIds = [],
  refresh = false,
  limit = 12,
  searchYoutube,
} = {}) {
  const safeLimit = Math.min(20, Math.max(4, Number.parseInt(limit, 10) || 12))
  const uidStr = userId?.toString() || 'anon'
  const cleanMood = String(mood || '').trim().toLowerCase()
  const cleanMode = String(mode || '').trim().toLowerCase()
  const cleanSeedTitle = String(seedTitle || '').trim()
  const cleanSeedArtist = String(seedArtist || '').trim()
  const moodSpec = MOOD_SPECS[cleanMood] || null

  const seenEntry = recentMixSeenCache.get(uidStr)
  const seenRecentIds =
    refresh && seenEntry && Date.now() - seenEntry.at < MIX_POOL_TTL_MS
      ? Array.from(seenEntry.ids)
      : []

  const excludeYtSet = new Set(
    [excludeYoutubeId, ...(Array.isArray(excludeIds) ? excludeIds : []), ...seenRecentIds].filter(Boolean),
  )
  const excludeFpSet = new Set()
  if (cleanSeedTitle) {
    excludeFpSet.add(normalizeSongFingerprint(cleanSeedTitle, cleanSeedArtist))
  }

  const cacheKey = moodSpec
    ? `${uidStr}:mood:${cleanMood}`
    : cleanMode === 'surprise'
      ? `${uidStr}:surprise`
      : cleanSeedTitle || cleanSeedArtist
        ? `${uidStr}:seed:${cleanSeedTitle.toLowerCase()}:${cleanSeedArtist.toLowerCase()}`
        : `${uidStr}:home`

  // Only reuse cache when NOT explicitly refreshing; Refresh always generates a fresh rotated query mix
  const cachedPool = echoMixPoolCache.get(cacheKey)
  if (!refresh && cachedPool && cachedPool.expiresAt > Date.now()) {
    const freshBatch = interleaveDiverseMix({
      pools: cachedPool.pools,
      limit: safeLimit,
      excludeYoutubeIds: excludeYtSet,
      excludeFingerprints: excludeFpSet,
    })
    if (freshBatch.length >= Math.min(4, safeLimit)) {
      recordSeenMixIds(uidStr, freshBatch)
      return { tracks: freshBatch, seeds: cachedPool.seeds, basedOn: cachedPool.basedOn }
    }
  }

  const {
    historyRows,
    favoriteRows,
    libraryDocs,
    communityTrendingDocs,
    recentUploadsDocs,
  } = await gatherUserTasteSignals(userId)

  const artistScores = new Map()
  const collectedTitles = []
  const bumpArtist = (rawArtist, weight) => {
    const clean = String(rawArtist || '').trim()
    if (!isUsableArtist(clean)) return
    artistScores.set(clean, (artistScores.get(clean) || 0) + weight)
  }

  if (isUsableArtist(cleanSeedArtist)) bumpArtist(cleanSeedArtist, 5)
  if (cleanSeedTitle) collectedTitles.push(cleanSeedTitle)

  for (const row of favoriteRows) {
    if (!row?.song) continue
    bumpArtist(row.song.artist, 4)
    if (row.song.title) collectedTitles.push(row.song.title)
  }
  for (const doc of libraryDocs) {
    bumpArtist(doc.artist, 3)
    if (doc.title) collectedTitles.push(doc.title)
  }
  historyRows.forEach((row, idx) => {
    if (!row?.song) return
    bumpArtist(row.song.artist, idx < 5 ? 3.5 : 2)
    if (row.song.title) collectedTitles.push(row.song.title)
    if (row.song.youtubeId && !excludeYoutubeId && idx === 0) {
      excludeFpSet.add(normalizeSongFingerprint(row.song.title, row.song.artist))
    }
  })
  // Blend Recent Uploads artist/genre signals
  for (const doc of recentUploadsDocs) {
    bumpArtist(doc.artist, 1)
    if (doc.title) collectedTitles.push(doc.title)
  }

  const preferredArtists = Array.from(artistScores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)

  const similarArtists = getMultiHopSimilarArtists(preferredArtists, communityTrendingDocs, 14)
  const genres = inferGenres({ artists: preferredArtists, titles: collectedTitles })

  const nextGen = (cachedPool?.generationCount || 0) + 1
  const seedNum = refresh ? Date.now() + nextGen * 131 : hashSeed(`${uidStr}:${new Date().toISOString().slice(0, 10)}`)
  const pickedPreferred = pickRandomDistinct(preferredArtists.slice(0, 8), 2, seedNum + 3)
  const pickedSimilar = pickRandomDistinct(similarArtists, 3, seedNum + 11)
  const genrePoolQueries = genres.flatMap((g) => GENRE_QUERIES[g] || [])
  const pickedGenreQuery = pickRandomDistinct(genrePoolQueries, 1, seedNum + 19)[0] || GENRE_QUERIES.pop[0]
  const pickedExploreQuery = pickRandomDistinct(EXPLORATION_QUERIES, 1, seedNum + 29)[0]

  const runFilteredQuery = async (query, bucket, qLimit = 10) => {
    try {
      const rows = await searchYoutube({ query, limit: qLimit })
      return (rows || [])
        .filter((item) => !isJunkRecommendation(item, cleanSeedTitle))
        .map((item) => ({ ...item, _bucket: bucket }))
    } catch {
      return []
    }
  }

  let rawBuckets
  if (moodSpec) {
    const moodQueries = pickRandomDistinct(moodSpec.queries, 2, seedNum + 5)
    const [m1, m2, exp] = await Promise.all([
      runFilteredQuery(moodQueries[0], 'preferred', 12),
      moodQueries[1] ? runFilteredQuery(moodQueries[1], 'similar', 10) : Promise.resolve([]),
      runFilteredQuery(pickedExploreQuery, 'explore', 8),
    ])
    rawBuckets = { preferred: m1, similar: m2, genre: [], explore: exp }
  } else {
    const prefSuffix = refresh && nextGen % 2 === 1 ? 'official audio' : 'official music video'
    const prefQueries = pickedPreferred.map((a) => `${a} ${prefSuffix}`)
    const simQueries = pickedSimilar.map((a) => `${a} official audio`)
    const settled = await Promise.all([
      ...prefQueries.map((q) => runFilteredQuery(q, 'preferred', 10)),
      ...simQueries.map((q) => runFilteredQuery(q, 'similar', 10)),
      runFilteredQuery(pickedGenreQuery, 'genre', 10),
      runFilteredQuery(pickedExploreQuery, 'explore', 8),
    ])
    rawBuckets = { preferred: [], similar: [], genre: [], explore: [] }
    for (const batch of settled) {
      for (const item of batch) {
        if (rawBuckets[item._bucket]) rawBuckets[item._bucket].push(item)
      }
    }
  }

  const communityCandidates = (communityTrendingDocs || [])
    .map((doc) => {
      const s = serializeSong(doc)
      return {
        youtubeId: s.youtubeId,
        youtubeUrl: s.youtubeUrl || s.externalUrl || `https://www.youtube.com/watch?v=${s.youtubeId}`,
        sourceType: 'youtube',
        title: s.title,
        rawTitle: s.title,
        artist: s.artist,
        channel: s.sharedBy?.name || s.artist,
        duration: s.duration || 0,
        thumbnail: s.thumbnail || s.coverImage || '',
        alreadyExists: true,
        existingSong: s,
        _bucket: 'community',
      }
    })
    .filter((item) => !isJunkRecommendation(item, cleanSeedTitle))

  const preferredArtistsLower = new Set(preferredArtists.map((a) => a.toLowerCase()))
  const similarArtistsLower = new Set(similarArtists.map((a) => a.toLowerCase()))

  const scoreAndSort = (list, bucket) =>
    [...list]
      .map((item) => {
        const { _bucket, ...rest } = item
        return {
          ...rest,
          _score: scoreCandidate(item, { preferredArtistsLower, similarArtistsLower, bucket }),
        }
      })
      .sort((a, b) => b._score - a._score)

  const pools = {
    preferred: scoreAndSort(rawBuckets.preferred, 'preferred'),
    similar: scoreAndSort(rawBuckets.similar, 'similar'),
    genre: scoreAndSort(rawBuckets.genre, 'genre'),
    community: scoreAndSort(communityCandidates, 'community'),
    explore: scoreAndSort(rawBuckets.explore, 'explore'),
  }

  const seeds = moodSpec
    ? [moodSpec.label]
    : cleanMode === 'surprise'
      ? ['Surprise Radio', ...pickedSimilar.slice(0, 2)]
      : [...pickedPreferred.slice(0, 2), ...pickedSimilar.slice(0, 2)].filter(Boolean)

  const basedOn = moodSpec
    ? `${moodSpec.label} Mood Mix`
    : seeds.length > 0
      ? seeds.join(' · ')
      : 'Echo Discovery'

  if (echoMixPoolCache.size >= MIX_POOL_MAX_ENTRIES) {
    const oldestKey = echoMixPoolCache.keys().next().value
    if (oldestKey !== undefined) echoMixPoolCache.delete(oldestKey)
  }
  echoMixPoolCache.set(cacheKey, {
    expiresAt: Date.now() + MIX_POOL_TTL_MS,
    generationCount: nextGen,
    pools,
    seeds,
    basedOn,
  })

  // First try excluding all recently served IDs; if user refreshed through entire pool, fall back to only excluding excludeYoutubeId
  let tracks = interleaveDiverseMix({
    pools,
    limit: safeLimit,
    excludeYoutubeIds: excludeYtSet,
    excludeFingerprints: excludeFpSet,
  })
  if (tracks.length < Math.min(4, safeLimit) && seenRecentIds.length > 0) {
    tracks = interleaveDiverseMix({
      pools,
      limit: safeLimit,
      excludeYoutubeIds: new Set(excludeYoutubeId ? [excludeYoutubeId] : []),
      excludeFingerprints: excludeFpSet,
    })
  }

  recordSeenMixIds(uidStr, tracks)
  return { tracks, seeds, basedOn }
}

export async function generateDailyMixes({
  userId,
  dateKey = new Date().toISOString().slice(0, 10),
  searchYoutube,
} = {}) {
  const uidStr = userId?.toString() || 'anon'
  const cacheKey = `${uidStr}:${dateKey}`
  const cached = dailyMixCache.get(cacheKey)
  if (cached) {
    return { dateKey, mixes: cached }
  }

  const { historyRows, favoriteRows, libraryDocs } = await gatherUserTasteSignals(userId)
  const userArtists = []
  const seen = new Set()
  for (const src of [
    ...favoriteRows.map((r) => r?.song?.artist),
    ...libraryDocs.map((d) => d?.artist),
    ...historyRows.map((r) => r?.song?.artist),
  ]) {
    const clean = String(src || '').trim()
    if (!isUsableArtist(clean) || seen.has(clean.toLowerCase())) continue
    seen.add(clean.toLowerCase())
    userArtists.push(clean)
  }

  const userSimilar = getMultiHopSimilarArtists(userArtists, [], 12)
  const daySeed = hashSeed(`${uidStr}:${dateKey}`)

  const mixes = await Promise.all(
    DAILY_MIX_THEMES.map(async (spec, idx) => {
      const mixSeed = daySeed + idx * 71
      const poolArtists =
        idx === 0 && userArtists.length > 0
          ? Array.from(new Set([...userArtists.slice(0, 2), ...userSimilar, ...spec.defaultArtists]))
          : spec.defaultArtists
      const chosenArtist = pickRandomDistinct(poolArtists, 1, mixSeed)[0]
      const secondaryArtist = pickRandomDistinct(poolArtists.filter((a) => a !== chosenArtist), 1, mixSeed + 17)[0]
      const query = chosenArtist ? `${chosenArtist} official audio` : spec.fallbackQueries[0]
      const altQuery = secondaryArtist
        ? `${secondaryArtist} official music video`
        : spec.fallbackQueries[1] || spec.fallbackQueries[0]

      const [resA, resB] = await Promise.all([
        searchYoutube({ query, limit: 8 }).catch(() => []),
        searchYoutube({ query: altQuery, limit: 6 }).catch(() => []),
      ])

      const combined = [...(resA || []), ...(resB || [])].filter((item) => !isJunkRecommendation(item))
      const tracks = []
      const usedYt = new Set()
      const usedFp = new Set()
      for (const item of combined) {
        if (!item?.youtubeId || usedYt.has(item.youtubeId)) continue
        const fp = normalizeSongFingerprint(item.title, item.artist)
        if (fp && usedFp.has(fp)) continue
        usedYt.add(item.youtubeId)
        if (fp) usedFp.add(fp)
        const { rawTitle, ...cleanTrack } = item
        tracks.push(cleanTrack)
        if (tracks.length >= 10) break
      }

      const headlineArtists = [chosenArtist, secondaryArtist].filter(Boolean).slice(0, 2)
      return {
        id: `daily-${spec.id}-${dateKey}`,
        name: spec.name,
        theme: spec.theme,
        subtitle: headlineArtists.length > 0 ? `${headlineArtists.join(' · ')} & more` : spec.subtitle,
        accent: spec.accent,
        artwork: tracks[0]?.thumbnail || '',
        dateKey,
        tracks,
      }
    }),
  )

  const populatedMixes = mixes.filter((m) => m.tracks.length > 0)
  if (dailyMixCache.size >= DAILY_MIX_MAX_ENTRIES) {
    const oldestKey = dailyMixCache.keys().next().value
    if (oldestKey !== undefined) dailyMixCache.delete(oldestKey)
  }
  if (populatedMixes.length > 0) {
    dailyMixCache.set(cacheKey, populatedMixes)
  }

  return { dateKey, mixes: populatedMixes }
}
