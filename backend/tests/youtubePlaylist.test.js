import assert from 'node:assert/strict'
import https from 'node:https'
import { EventEmitter } from 'node:events'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { validateEnv } from '../src/config/env.js'
import { Song } from '../src/models/Song.js'
import { YoutubeTrack } from '../src/models/YoutubeTrack.js'
import { migrateLegacyYoutubeTracksToSongs } from '../src/services/migrationService.js'
import { clearYoutubeSearchCache, saveYoutubeTrackForUser } from '../src/services/youtubeService.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const FIXTURE_WAV_PATH = path.resolve(__dirname, 'fixtures/sample.wav')

async function registerUser(baseUrl, { name, email, password }) {
  const res = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password }),
  })
  const body = await res.json()
  assert.equal(res.status, 201)
  return body.data
}

function createFakeHttpsRequest(payload) {
  return (_url, _options, callback) => {
    const req = new EventEmitter()
    req.write = () => {}
    req.destroy = () => {}
    req.end = () => {
      const res = new EventEmitter()
      res.statusCode = 200
      callback(res)
      queueMicrotask(() => {
        res.emit('data', JSON.stringify(payload))
        res.emit('end')
      })
    }
    return req
  }
}

describe('Echo YouTube Playlist Import & Unified Library', () => {
  let mongoServer
  let httpServer
  let baseUrl
  let tempUploadsDir
  let ownerId
  let ownerToken
  let otherId
  let originalHttpsRequest

  before(async () => {
    originalHttpsRequest = https.request
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'echo-yt-pl-uploads-'))
    process.env.LOCAL_UPLOADS_DIR = tempUploadsDir

    mongoServer = await MongoMemoryServer.create()
    process.env.MONGODB_URI = mongoServer.getUri()
    process.env.JWT_SECRET = 'test-echo-yt-playlist-secret'
    process.env.JWT_EXPIRE = '1h'
    process.env.NODE_ENV = 'test'

    const env = validateEnv()
    await connectDatabase(env.mongoUri)

    const app = createApp()
    await new Promise((resolve) => {
      httpServer = app.listen(0, () => {
        const { port } = httpServer.address()
        baseUrl = `http://127.0.0.1:${port}/api`
        resolve()
      })
    })

    const owner = await registerUser(baseUrl, {
      name: 'Playlist Importer',
      email: 'yt-owner@echo.app',
      password: 'password123',
    })
    ownerId = owner.user.id
    ownerToken = owner.token

    const other = await registerUser(baseUrl, {
      name: 'Second User',
      email: 'yt-other@echo.app',
      password: 'password123',
    })
    otherId = other.user.id
  })

  after(async () => {
    https.request = originalHttpsRequest
    await new Promise((resolve) => httpServer.close(resolve))
    await disconnectDatabase()
    await mongoServer.stop()
    await fs.rm(tempUploadsDir, { recursive: true, force: true })
  })

  it('rejects invalid YouTube URLs on POST /api/youtube', async () => {
    const res = await fetch(`${baseUrl}/youtube`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ url: 'https://vimeo.com/123456' }),
    })
    assert.equal(res.status, 400)

    const missingListRes = await fetch(`${baseUrl}/youtube`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ url: 'https://www.youtube.com/playlist', mode: 'playlist' }),
    })
    assert.equal(missingListRes.status, 400)
  })

  it('saves single YouTube track via { url } and prevents duplicate single saves', async () => {
    const firstRes = await fetch(`${baseUrl}/youtube`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        url: 'https://youtu.be/dQw4w9WgXcQ',
        title: 'Never Gonna Give You Up',
        channel: 'Rick Astley',
        duration: 213,
      }),
    })
    const firstBody = await firstRes.json()
    assert.equal(firstRes.status, 201)
    assert.equal(firstBody.data.type, 'single')
    assert.equal(firstBody.data.duplicate, false)
    assert.equal(firstBody.data.track.sourceType, 'external')
    assert.equal(firstBody.data.track.platform, 'youtube')
    assert.equal(firstBody.data.track.importKind, 'single')
    assert.equal(firstBody.data.track.youtubeId, 'dQw4w9WgXcQ')
    assert.equal(firstBody.data.track.audioFile, '')

    // Backend must not stream or proxy YouTube tracks (in-app YouTube player only)
    const noProxyRes = await fetch(`${baseUrl}/songs/${firstBody.data.track._id}/stream`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(noProxyRes.status, 400)

    // Metadata sync payload from Android after local download ({ title, artist, youtubeId, duration, thumbnail })
    const androidSyncRes = await fetch(`${baseUrl}/youtube`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        youtubeId: 'fJ9rUzIMcZQ',
        title: 'Bohemian Rhapsody Official Video',
        artist: 'Queen',
        duration: 355,
        thumbnail: 'https://i.ytimg.com/vi/fJ9rUzIMcZQ/hqdefault.jpg',
      }),
    })
    const androidSyncBody = await androidSyncRes.json()
    assert.equal(androidSyncRes.status, 201)
    assert.equal(androidSyncBody.data.track.youtubeId, 'fJ9rUzIMcZQ')
    assert.equal(androidSyncBody.data.track.title, 'Bohemian Rhapsody')
    assert.equal(androidSyncBody.data.track.artist, 'Queen')

    const dupRes = await fetch(`${baseUrl}/youtube`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        title: 'Never Gonna Give You Up',
      }),
    })
    const dupBody = await dupRes.json()
    assert.equal(dupRes.status, 200)
    assert.equal(dupBody.data.type, 'single')
    assert.equal(dupBody.data.duplicate, true)
    assert.equal(dupBody.data.track._id, firstBody.data.track._id)
  })

  it('imports YouTube playlist via POST /api/youtube and skips duplicates on re-import', async () => {
    const innertubeFixture = {
      metadata: {
        playlistMetadataRenderer: {
          title: 'Late Night Coding Mix',
        },
      },
      contents: {
        twoColumnBrowseResultsRenderer: {
          items: [
            {
              lockupViewModel: {
                contentId: 'dQw4w9WgXcQ', // already saved as single above -> must be skipped
                metadata: {
                  lockupMetadataViewModel: {
                    title: { content: 'Never Gonna Give You Up' },
                    metadata: {
                      contentMetadataViewModel: {
                        metadataRows: [{ metadataParts: [{ text: { content: 'Rick Astley' } }] }],
                      },
                    },
                  },
                },
                contentImage: {
                  thumbnailBadgeViewModel: { text: '3:33' },
                  thumbnailViewModel: {
                    image: { sources: [{ url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' }] },
                  },
                },
              },
            },
            {
              lockupViewModel: {
                contentId: '5qap5aO4i9A',
                metadata: {
                  lockupMetadataViewModel: {
                    title: { content: 'Lofi Hip Hop Radio' },
                    metadata: {
                      contentMetadataViewModel: {
                        metadataRows: [{ metadataParts: [{ text: { content: 'Lofi Girl' } }] }],
                      },
                    },
                  },
                },
                contentImage: {
                  thumbnailBadgeViewModel: { text: '4:15' },
                  thumbnailViewModel: {
                    image: { sources: [{ url: 'https://i.ytimg.com/vi/5qap5aO4i9A/hqdefault.jpg' }] },
                  },
                },
              },
            },
            {
              lockupViewModel: {
                contentId: 'jfKfPfyJRdk',
                metadata: {
                  lockupMetadataViewModel: {
                    title: { content: 'Beats to Relax To' },
                    metadata: {
                      contentMetadataViewModel: {
                        metadataRows: [{ metadataParts: [{ text: { content: 'Lofi Girl' } }] }],
                      },
                    },
                  },
                },
                contentImage: {
                  thumbnailBadgeViewModel: { text: '1:02:05' },
                  thumbnailViewModel: {
                    image: { sources: [{ url: 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg' }] },
                  },
                },
              },
            },
          ],
        },
      },
    }

    https.request = createFakeHttpsRequest(innertubeFixture)

    const importRes = await fetch(`${baseUrl}/youtube`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        url: 'https://www.youtube.com/playlist?list=PL_ECHO_TEST_123',
      }),
    })
    const importBody = await importRes.json()
    assert.equal(importRes.status, 201)
    assert.equal(importBody.data.type, 'playlist')
    assert.equal(importBody.data.playlistId, 'PL_ECHO_TEST_123')
    assert.equal(importBody.data.playlistName, 'Late Night Coding Mix')
    assert.equal(importBody.data.totalCount, 3)
    assert.equal(importBody.data.addedCount, 2)
    assert.equal(importBody.data.skippedCount, 1)
    assert.equal(importBody.data.tracks.length, 2)
    assert.equal(importBody.data.tracks[0].sourceType, 'external')
    assert.equal(importBody.data.tracks[0].platform, 'youtube')
    assert.equal(importBody.data.tracks[0].importKind, 'playlist')
    assert.equal(importBody.data.tracks[0].youtubePlaylistId, 'PL_ECHO_TEST_123')
    assert.equal(importBody.data.tracks[0].sourcePlaylistName, 'Late Night Coding Mix')
    assert.equal(importBody.data.tracks[0].duration, 255)
    assert.equal(importBody.data.tracks[1].duration, 3725)

    // Re-importing the exact same playlist should add 0 new tracks
    const reimportRes = await fetch(`${baseUrl}/youtube`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        url: 'https://www.youtube.com/watch?v=5qap5aO4i9A&list=PL_ECHO_TEST_123',
        mode: 'playlist',
      }),
    })
    const reimportBody = await reimportRes.json()
    assert.equal(reimportRes.status, 201)
    assert.equal(reimportBody.data.type, 'playlist')
    assert.equal(reimportBody.data.addedCount, 0)
    assert.equal(reimportBody.data.skippedCount, 3)
    assert.equal(reimportBody.data.tracks.length, 0)

    const ownerCount = await Song.countDocuments({ uploadedBy: ownerId, sourceType: 'external' })
    assert.equal(ownerCount, 4)
  })

  it('deduplicates globally when another user imports the same playlist video and preserves original sharedBy', async () => {
    const result = await saveYoutubeTrackForUser({
      userId: otherId,
      url: 'https://www.youtube.com/playlist?list=PL_OTHER_USER',
      playlistFetcher: async (playlistId) => ({
        playlistId,
        playlistName: 'Other User Mix',
        videos: [
          {
            youtubeId: '5qap5aO4i9A',
            youtubeUrl: 'https://www.youtube.com/watch?v=5qap5aO4i9A',
            title: 'Lofi Hip Hop Radio',
            channel: 'Lofi Girl',
            duration: 240,
            thumbnail: 'https://i.ytimg.com/vi/5qap5aO4i9A/hqdefault.jpg',
          },
        ],
      }),
    })

    assert.equal(result.type, 'playlist')
    assert.equal(result.addedCount, 0)
    assert.equal(result.skippedCount, 1)
  })

  it('keeps imported YouTube playlist tracks separate from Echo uploaded songs in GET /api/library', async () => {
    const audioBuffer = await fs.readFile(FIXTURE_WAV_PATH)
    const form = new FormData()
    form.append('title', 'Local Ambient Track')
    form.append('artist', 'Echo Studio')
    form.append('audio', new Blob([audioBuffer], { type: 'audio/wav' }), 'ambient.wav')

    const uploadRes = await fetch(`${baseUrl}/songs/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: form,
    })
    assert.equal(uploadRes.status, 201)

    const libRes = await fetch(`${baseUrl}/library`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const libBody = await libRes.json()
    assert.equal(libRes.status, 200)
    assert.equal(libBody.data.tracks.length, 1)
    assert.equal(libBody.data.tracks[0].type, 'audio')
    assert.equal(libBody.data.tracks[0].sourceType, 'uploaded')

    const ytRes = await fetch(`${baseUrl}/youtube`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const ytBody = await ytRes.json()
    assert.equal(ytRes.status, 200)
    assert.equal(ytBody.data.tracks.length, 4)

    const playlistTrack = ytBody.data.tracks.find((t) => t.youtubeId === '5qap5aO4i9A')
    assert.ok(playlistTrack)
    assert.equal(playlistTrack.type, 'youtube')
    assert.equal(playlistTrack.sourceType, 'external')
    assert.equal(playlistTrack.platform, 'youtube')
    assert.ok(playlistTrack.externalUrl.includes('5qap5aO4i9A'))
    assert.equal(playlistTrack.importKind, 'playlist')
    assert.equal(playlistTrack.sourcePlaylistName, 'Late Night Coding Mix')
    assert.ok(playlistTrack.sharedBy?.name)
    assert.equal(playlistTrack.uploadedBy, null)

    const browseRes = await fetch(`${baseUrl}/youtube/browse`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const browseBody = await browseRes.json()
    assert.equal(browseRes.status, 200)
    assert.ok(browseBody.data.tracks.length >= 4)

    const addLibRes = await fetch(`${baseUrl}/library/${playlistTrack.id}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const addLibBody = await addLibRes.json()
    assert.equal(addLibRes.status, 200)
    assert.equal(addLibBody.success, true)
    assert.equal(addLibBody.data.added, true)
    assert.equal(addLibBody.data.song.inLibrary, true)

    const libListRes = await fetch(`${baseUrl}/library?sourceType=youtube`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const libListBody = await libListRes.json()
    assert.equal(libListRes.status, 200)
    assert.ok(libListBody.data.tracks.some((t) => t.id === playlistTrack.id && t.type === 'youtube'))

    const delLibRes = await fetch(`${baseUrl}/library/${playlistTrack.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(delLibRes.status, 200)
    const afterDelRes = await fetch(`${baseUrl}/library?sourceType=youtube`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const afterDelBody = await afterDelRes.json()
    assert.equal(afterDelBody.data.tracks.some((t) => t.id === playlistTrack.id), false)

    // Another user CAN favorite and inspect a community-shared link even if legacy visibility was private
    await Song.updateOne({ _id: playlistTrack.id }, { $set: { visibility: 'private' } })
    const otherUserRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'yt-other@echo.app', password: 'password123' }),
    })
    const otherUserBody = await otherUserRes.json()
    const otherUserToken = otherUserBody.data.token

    const favOtherRes = await fetch(`${baseUrl}/favorites/${playlistTrack.id}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${otherUserToken}` },
    })
    assert.equal(favOtherRes.status, 201)

    const detailOtherRes = await fetch(`${baseUrl}/songs/${playlistTrack.id}`, {
      headers: { Authorization: `Bearer ${otherUserToken}` },
    })
    assert.equal(detailOtherRes.status, 200)

    // Community visibility & ownership test: User B & User C see User A's link, favorite, playlist, queue; only sharedBy or admin can edit/delete
    const otherYtRes = await fetch(`${baseUrl}/youtube`, {
      headers: { Authorization: `Bearer ${otherUserToken}` },
    })
    const otherYtBody = await otherYtRes.json()
    assert.equal(otherYtRes.status, 200)
    const visibleToB = otherYtBody.data.tracks.find((t) => t.youtubeId === '5qap5aO4i9A')
    assert.ok(visibleToB)
    assert.equal(visibleToB.sharedBy?.id, ownerId)

    const browseOtherRes = await fetch(`${baseUrl}/youtube/browse`, {
      headers: { Authorization: `Bearer ${otherUserToken}` },
    })
    const browseOtherBody = await browseOtherRes.json()
    assert.equal(browseOtherRes.status, 200)
    assert.ok(browseOtherBody.data.recentlyShared.some((t) => t.youtubeId === '5qap5aO4i9A'))
    assert.ok(browseOtherBody.data.trending.some((t) => t.youtubeId === '5qap5aO4i9A'))

    // User B adds User A's YouTube link to User B's own playlist
    const createPlRes = await fetch(`${baseUrl}/playlists`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${otherUserToken}`,
      },
      body: JSON.stringify({ name: 'User B Community Picks' }),
    })
    const createPlBody = await createPlRes.json()
    assert.equal(createPlRes.status, 201)

    const addPlRes = await fetch(
      `${baseUrl}/playlists/${createPlBody.data.playlist._id}/songs/${visibleToB.id}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${otherUserToken}` },
      },
    )
    const addPlBody = await addPlRes.json()
    assert.equal(addPlRes.status, 200)
    assert.ok(addPlBody.data.playlist.songs.some((s) => s._id === visibleToB.id))

    // User C sees the exact same community link with sharedBy intact
    const userC = await registerUser(baseUrl, {
      name: 'User C Listener',
      email: 'yt-userc@echo.app',
      password: 'password123',
    })
    const userCYtRes = await fetch(`${baseUrl}/youtube`, {
      headers: { Authorization: `Bearer ${userC.token}` },
    })
    const userCYtBody = await userCYtRes.json()
    assert.equal(userCYtRes.status, 200)
    const visibleToC = userCYtBody.data.tracks.find((t) => t.youtubeId === '5qap5aO4i9A')
    assert.ok(visibleToC)
    assert.equal(visibleToC.sharedBy?.id, ownerId)

    // Non-owner User B cannot edit metadata or delete User A's shared link
    const forbiddenEdit = await fetch(`${baseUrl}/songs/${visibleToB.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${otherUserToken}`,
      },
      body: JSON.stringify({ title: 'Hijacked Title' }),
    })
    assert.equal(forbiddenEdit.status, 403)

    const forbiddenDelete = await fetch(`${baseUrl}/youtube/${visibleToB.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${otherUserToken}` },
    })
    assert.equal(forbiddenDelete.status, 403)

    // Admin CAN edit shared link metadata while preserving sharedBy = User A
    const { User } = await import('../src/models/User.js')
    await User.updateOne({ _id: userC.user.id }, { $set: { role: 'admin' } })
    const adminEdit = await fetch(`${baseUrl}/songs/${visibleToB.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userC.token}`,
      },
      body: JSON.stringify({ artist: 'Lofi Girl Official' }),
    })
    const adminEditBody = await adminEdit.json()
    assert.equal(adminEdit.status, 200)
    assert.equal(adminEditBody.data.song.artist, 'Lofi Girl Official')
    assert.equal(adminEditBody.data.song.sharedBy?.id, ownerId)
  })

  it('migrates legacy YoutubeTrack documents into unified Song metadata records', async () => {
    const legacy = await YoutubeTrack.create({
      title: 'Kesariya Official Video',
      artist: 'Arijit Singh',
      album: 'Brahmastra',
      youtubeUrl: 'https://www.youtube.com/watch?v=BddP6PYo2gs',
      youtubeId: 'BddP6PYo2gs',
      thumbnail: 'https://i.ytimg.com/vi/BddP6PYo2gs/hqdefault.jpg',
      sourceType: 'single',
      addedBy: ownerId,
    })

    const migRes = await migrateLegacyYoutubeTracksToSongs()
    assert.equal(migRes.migratedCount, 1)
    assert.equal(await YoutubeTrack.countDocuments(), 0)

    const migratedSong = await Song.findById(legacy._id)
    assert.ok(migratedSong)
    assert.equal(migratedSong.sourceType, 'external')
    assert.equal(migratedSong.platform, 'youtube')
    assert.equal(migratedSong.youtubeId, 'BddP6PYo2gs')
  })

  it('searches YouTube via GET /api/youtube/search, adds metadata to Community Links, and marks cached duplicates as Already in Echo', async () => {
    clearYoutubeSearchCache()
    const searchFixture = {
      contents: {
        twoColumnSearchResultsRenderer: {
          primaryContents: {
            sectionListRenderer: {
              contents: [
                {
                  itemSectionRenderer: {
                    contents: [
                      {
                        videoRenderer: {
                          videoId: '7wtfhZwyrcc',
                          title: { runs: [{ text: 'Imagine Dragons - Believer (Official Music Video)' }] },
                          ownerText: { runs: [{ text: 'ImagineDragons' }] },
                          lengthText: { simpleText: '3:37' },
                          thumbnail: {
                            thumbnails: [
                              { url: 'https://i.ytimg.com/vi/7wtfhZwyrcc/hqdefault.jpg' },
                            ],
                          },
                        },
                      },
                      {
                        videoRenderer: {
                          videoId: 'dQw4w9WgXcQ', // already shared in an earlier test!
                          title: { runs: [{ text: 'Rick Astley - Never Gonna Give You Up' }] },
                          ownerText: { runs: [{ text: 'Rick Astley' }] },
                          lengthText: { simpleText: '3:33' },
                          thumbnail: {
                            thumbnails: [
                              { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' },
                            ],
                          },
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        },
      },
    }

    https.request = createFakeHttpsRequest(searchFixture)

    // 1) Initial search returns Believer (new) and Never Gonna Give You Up (already in Echo)
    const searchRes1 = await fetch(`${baseUrl}/youtube/search?q=Believer`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const searchBody1 = await searchRes1.json()
    assert.equal(searchRes1.status, 200)
    assert.equal(searchBody1.data.results.length, 2)

    const believer = searchBody1.data.results[0]
    assert.equal(believer.youtubeId, '7wtfhZwyrcc')
    assert.equal(believer.sourceType, 'youtube')
    assert.equal(believer.channel, 'ImagineDragons')
    assert.equal(believer.duration, 217)
    assert.equal(believer.alreadyExists, false)
    assert.equal(believer.existingSong, null)

    const existingOne = searchBody1.data.results[1]
    assert.equal(existingOne.youtubeId, 'dQw4w9WgXcQ')
    assert.equal(existingOne.alreadyExists, true)
    assert.equal(existingOne.existingSong.sharedBy.name, 'Playlist Importer')

    // 2) User taps "+ Add to Echo" -> saves metadata-only link into Community Links (no audioFile/audioKey)
    const addRes = await fetch(`${baseUrl}/youtube`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        url: believer.youtubeUrl,
        youtubeId: believer.youtubeId,
        title: believer.title,
        artist: believer.artist,
        channel: believer.channel,
        thumbnail: believer.thumbnail,
        duration: believer.duration,
      }),
    })
    const addBody = await addRes.json()
    assert.equal(addRes.status, 201)
    assert.equal(addBody.data.duplicate, false)
    assert.equal(addBody.data.track.youtubeId, '7wtfhZwyrcc')
    assert.equal(addBody.data.track.audioFile, '')
    assert.equal(addBody.data.track.audioKey, '')
    assert.equal(addBody.data.track.sharedBy.id, ownerId)

    // 3) Re-searching Believer (even with mocked network throwing / cached results) marks alreadyExists: true freshly
    https.request = () => {
      throw new Error('Should use cached search results')
    }
    const otherLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'yt-other@echo.app', password: 'password123' }),
    })
    const otherLoginBody = await otherLogin.json()

    const searchRes2 = await fetch(`${baseUrl}/youtube/search?q=Believer`, {
      headers: { Authorization: `Bearer ${otherLoginBody.data.token}` },
    })
    const searchBody2 = await searchRes2.json()
    assert.equal(searchRes2.status, 200)
    assert.equal(searchBody2.data.results[0].alreadyExists, true)
    assert.equal(searchBody2.data.results[0].existingSong.sharedBy.id, ownerId)

    // Empty query returns empty results without error
    const emptySearchRes = await fetch(`${baseUrl}/youtube/search?q=`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const emptySearchBody = await emptySearchRes.json()
    assert.equal(emptySearchRes.status, 200)
    assert.deepEqual(emptySearchBody.data.results, [])

    // Echo Mix endpoint returns YouTube recommendations without downloading audio & excludes currently playing song
    https.request = createFakeHttpsRequest(searchFixture)
    const echoMixRes = await fetch(`${baseUrl}/youtube/echo-mix?limit=5`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const echoMixBody = await echoMixRes.json()
    assert.equal(echoMixRes.status, 200)
    assert.equal(echoMixBody.success, true)
    assert.ok(Array.isArray(echoMixBody.data.tracks))
    assert.ok(echoMixBody.data.tracks.length >= 1)
    assert.equal(echoMixBody.data.tracks[0].sourceType, 'youtube')

    const exclRes = await fetch(`${baseUrl}/youtube/echo-mix?excludeYoutubeId=7wtfhZwyrcc&limit=5`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const exclBody = await exclRes.json()
    assert.equal(exclRes.status, 200)
    assert.equal(exclBody.data.tracks.some((t) => t.youtubeId === '7wtfhZwyrcc'), false)

    // Daily Mixes endpoint generates themed daily mixes
    const dailyRes = await fetch(`${baseUrl}/youtube/daily-mixes`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const dailyBody = await dailyRes.json()
    assert.equal(dailyRes.status, 200)
    assert.ok(Array.isArray(dailyBody.data.mixes))
    assert.ok(dailyBody.data.mixes.length >= 1)
    assert.ok(dailyBody.data.mixes[0].theme)

    // Mood Mix & Surprise mode also resolve dynamic YouTube recommendations cleanly
    const moodRes = await fetch(`${baseUrl}/youtube/echo-mix?mood=chill&limit=4`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const moodBody = await moodRes.json()
    assert.equal(moodRes.status, 200)
    assert.match(moodBody.data.basedOn, /Chill/i)

    const surpriseRes = await fetch(`${baseUrl}/youtube/echo-mix?mode=surprise&limit=4`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(surpriseRes.status, 200)

    // Recording play + updating playback progress persists resumePositionSec in Home feed
    const savedSongId = addBody.data.track._id
    await fetch(`${baseUrl}/songs/${savedSongId}/play`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ durationPlayed: 12 }),
    })
    const progRes = await fetch(`${baseUrl}/songs/${savedSongId}/progress`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ progressSec: 74 }),
    })
    const progBody = await progRes.json()
    assert.equal(progRes.status, 200)
    assert.equal(progBody.data.progressSec, 74)

    const homeRes = await fetch(`${baseUrl}/songs/home`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const homeBody = await homeRes.json()
    assert.equal(homeRes.status, 200)
    const resumed = homeBody.data.recentlyPlayed.find((s) => s._id === savedSongId)
    assert.equal(resumed?.resumePositionSec, 74)
    assert.ok(Array.isArray(homeBody.data.recentlyAdded))
  })
})
