import { Favorite } from '../models/Favorite.js'
import { ListeningHistory } from '../models/ListeningHistory.js'
import { Song } from '../models/Song.js'
import { User } from '../models/User.js'
import { serializeSong } from '../utils/songPresenter.js'

const EXTERNAL_SOURCE_TYPES = { $in: ['external', 'youtube'] }
const MIX_POOL_TTL_MS = 12 * 60 * 1000
const MIX_POOL_MAX_ENTRIES = 80
const echoMixPoolCache = new Map()

// Rejects lyric videos, audio-modified reuploads, covers, reactions, compilations, and duplicate mixes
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
  'anuv jain': ['Prateek Kuhad', 'The Local Train', 'Osho Jain', 'When Chai Met Toast', 'Ritviz'],
  'prateek kuhad': ['Anuv Jain', 'When Chai Met Toast', 'The Yellow Diary', 'Zaeden', 'Taba Chake'],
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

export function clearEchoMixPoolCache() {
  echoMixPoolCache.clear()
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

  // Block remix unless user's seed itself is a remix or channel looks official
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

function inferGenres({ artists = [], titles = [] }) {
  const text = `${artists.join(' ')} ${titles.join(' ')}`.toLowerCase()
  const detected = []

  if (/(arijit|atif|pritam|jubin|vishal|shreya|neha|sonu|darshan|anuv|prateek|kesariya|tum hi|dil|pyaar|ishq)/.test(text)) {
    detected.push('hindi')
  }
  if (/(ap dhillon|diljit|karan aujla|shubh|sidhu|jatt|mundian)/.test(text)) {
    detected.push('punjabi')
  }
  if (/(weeknd|frank ocean|sza|miguel|brent|tiller|daniel caesar|khalid)/.test(text)) {
    detected.push('rnb')
  }
  if (/(drake|kendrick|j\.?\s*cole|travis|future|eminem|metro|kanye)/.test(text)) {
    detected.push('hiphop')
  }
  if (/(arctic monkeys|tame impala|lana del rey|mitski|clairo|cigarettes after sex|neighbourhood|nirvana)/.test(text)) {
    detected.push('indie')
  }
  if (/(coldplay|imagine dragons|linkin park|queen|metallica|radiohead|green day)/.test(text)) {
    detected.push('rock')
  }
  if (/(calvin harris|daft punk|odesza|flume|martin garrix|fred again|kygo)/.test(text)) {
    detected.push('electronic')
  }
  if (detected.length === 0) detected.push('pop', 'indie')

  return Array.from(new Set(detected))
}

function getSimilarArtistsForList(preferredArtists = [], dbPoolDocs = []) {
  const seen = new Set(preferredArtists.map((a) => a.toLowerCase()))
  const similar = []

  for (const artist of preferredArtists) {
    const mapped = SIMILAR_ARTISTS[artist.toLowerCase()] || []
    for (const rel of mapped) {
      const lower = rel.toLowerCase()
      if (seen.has(lower)) continue
      seen.add(lower)
      similar.push(rel)
    }
  }

  // Mine co-occurring community artists as fallback similarity expansion
  for (const doc of dbPoolDocs) {
    const artist = String(doc?.artist || '').trim()
    const lower = artist.toLowerCase()
    if (!isUsableArtist(artist) || seen.has(lower)) continue
    seen.add(lower)
    similar.push(artist)
    if (similar.length >= 10) break
  }

  return similar
}

function pickRandomDistinct(items = [], count = 1, offsetSeed = 0) {
  if (items.length <= count) return items
  const copy = [...items]
  let seed = offsetSeed || Math.floor(Math.random() * 1000) + 1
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
  // Ratio across buckets roughly: ~25% preferred, ~25% similar, ~20% genre, ~15% community, ~15% exploration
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

  // Backfill remaining slots cleanly across all buckets if strict cap left slots empty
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

  const excludeYtSet = new Set(
    [excludeYoutubeId, ...(Array.isArray(excludeIds) ? excludeIds : [])].filter(Boolean),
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

  const cachedPool = echoMixPoolCache.get(cacheKey)
  const canReuseCachedPool =
    cachedPool &&
    cachedPool.expiresAt > Date.now() &&
    cachedPool.generationCount < 3

  if (canReuseCachedPool && !refresh) {
    const freshBatch = interleaveDiverseMix({
      pools: cachedPool.pools,
      limit: safeLimit,
      excludeYoutubeIds: excludeYtSet,
      excludeFingerprints: excludeFpSet,
    })
    if (freshBatch.length >= Math.min(4, safeLimit)) {
      return {
        tracks: freshBatch,
        seeds: cachedPool.seeds,
        basedOn: cachedPool.basedOn,
      }
    }
  }

  if (canReuseCachedPool && refresh) {
    const nextGen = cachedPool.generationCount + 1
    // Rotate pool heads so Refresh Mix delivers a genuinely new track ordering while keeping cache hits
    const rotatedPools = Object.fromEntries(
      Object.entries(cachedPool.pools).map(([k, list]) => [
        k,
        pickRandomDistinct(list, list.length, nextGen * 97 + k.length),
      ]),
    )
    const unseenBatch = interleaveDiverseMix({
      pools: rotatedPools,
      limit: safeLimit,
      excludeYoutubeIds: excludeYtSet,
      excludeFingerprints: excludeFpSet,
    })
    if (unseenBatch.length >= Math.min(safeLimit, 6)) {
      cachedPool.generationCount = nextGen
      cachedPool.pools = rotatedPools
      return {
        tracks: unseenBatch,
        seeds: cachedPool.seeds,
        basedOn: cachedPool.basedOn,
      }
    }
  }

  // Gather multi-signal user taste profile from MongoDB in parallel
  const [historyRows, favoriteRows, userDoc, communityTrendingDocs] = await Promise.all([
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
  ])

  const libraryIds = (userDoc?.librarySongs || []).slice(0, 25)
  const libraryDocs =
    libraryIds.length > 0
      ? await Song.find({ _id: { $in: libraryIds } }).select('title artist youtubeId').lean()
      : []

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
    // Extra boost for most recently played (idx < 5)
    bumpArtist(row.song.artist, idx < 5 ? 3.5 : 2)
    if (row.song.title) collectedTitles.push(row.song.title)
    if (row.song.youtubeId && !excludeYoutubeId && idx === 0) {
      excludeFpSet.add(normalizeSongFingerprint(row.song.title, row.song.artist))
    }
  })

  const preferredArtists = Array.from(artistScores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)

  const similarArtists = getSimilarArtistsForList(preferredArtists, communityTrendingDocs)
  const genres = inferGenres({ artists: preferredArtists, titles: collectedTitles })

  const seedNum = (cachedPool?.generationCount || 0) + (refresh ? Date.now() % 997 : 1)
  const pickedPreferred = pickRandomDistinct(preferredArtists.slice(0, 6), 2, seedNum + 3)
  const pickedSimilar = pickRandomDistinct(similarArtists.slice(0, 8), 2, seedNum + 11)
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
    const prefQueries = pickedPreferred.map((a) => `${a} official music video`)
    const simQueries = pickedSimilar.map((a) => `${a} official audio`)
    const queryPlans = [
      ...prefQueries.map((q) => runFilteredQuery(q, 'preferred', 10)),
      ...simQueries.map((q) => runFilteredQuery(q, 'similar', 10)),
      runFilteredQuery(pickedGenreQuery, 'genre', 10),
      runFilteredQuery(pickedExploreQuery, 'explore', 8),
    ]
    const settled = await Promise.all(queryPlans)
    rawBuckets = { preferred: [], similar: [], genre: [], explore: [] }
    for (const batch of settled) {
      for (const item of batch) {
        if (rawBuckets[item._bucket]) rawBuckets[item._bucket].push(item)
      }
    }
  }

  // Bucket D: Global Community Trending YouTube Songs from DB (weighted + clean)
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
      : [...pickedPreferred.slice(0, 2), ...pickedSimilar.slice(0, 1)].filter(Boolean)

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
    generationCount: 0,
    pools,
    seeds,
    basedOn,
  })

  const tracks = interleaveDiverseMix({
    pools,
    limit: safeLimit,
    excludeYoutubeIds: excludeYtSet,
    excludeFingerprints: excludeFpSet,
  })

  return { tracks, seeds, basedOn }
}
