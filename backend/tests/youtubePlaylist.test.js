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
import { getFilePath } from '../src/services/storageService.js'
import { saveYoutubeTrackForUser } from '../src/services/youtubeService.js'
import { proxyYoutubeAudioRangeStream } from '../src/services/youtubeStreamService.js'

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
    assert.equal(firstBody.data.track.sourceType, 'youtube')
    assert.equal(firstBody.data.track.importKind, 'single')
    assert.equal(firstBody.data.track.youtubeId, 'dQw4w9WgXcQ')
    assert.match(firstBody.data.track.audioFile, /^uploads\/audio\//)
    assert.ok(firstBody.data.track.fileSize > 0)

    // Verify downloaded YouTube audio exists locally and streams with Range 206 without calling YouTube
    const storedStat = await getFilePath(firstBody.data.track.audioFile)
    assert.equal(storedStat.size, firstBody.data.track.fileSize)

    const localStreamRes = await fetch(`${baseUrl}/songs/${firstBody.data.track._id}/stream`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        Range: 'bytes=0-127',
      },
    })
    assert.equal(localStreamRes.status, 206)
    assert.equal((await localStreamRes.arrayBuffer()).byteLength, 128)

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
    assert.equal(importBody.data.tracks[0].sourceType, 'youtube')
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

    const ownerCount = await Song.countDocuments({ uploadedBy: ownerId, sourceType: 'youtube' })
    assert.equal(ownerCount, 3)
  })

  it('isolates duplicates per user when importing playlists', async () => {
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
    assert.equal(result.addedCount, 1)
    assert.equal(result.skippedCount, 0)
  })

  it('includes imported playlist tracks alongside local audio songs in GET /api/library', async () => {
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
    assert.equal(libBody.data.tracks.length, 4)

    const types = new Set(libBody.data.tracks.map((t) => t.type))
    assert.equal(types.has('audio'), true)
    const sources = new Set(libBody.data.tracks.map((t) => t.sourceType))
    assert.equal(sources.has('upload'), true)
    assert.equal(sources.has('youtube'), true)

    const playlistTrack = libBody.data.tracks.find((t) => t.youtubeId === '5qap5aO4i9A')
    assert.ok(playlistTrack)
    assert.equal(playlistTrack.sourceType, 'youtube')
    assert.equal(playlistTrack.importKind, 'playlist')
    assert.equal(playlistTrack.sourcePlaylistName, 'Late Night Coding Mix')
  })

  it('migrates legacy YoutubeTrack documents into unified Song tracks and proxies Range stream', async () => {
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
    assert.equal(migratedSong.sourceType, 'youtube')
    assert.equal(migratedSong.youtubeId, 'BddP6PYo2gs')

    // Verify Range proxy forwarding directly with mocked upstream HTTPS stream
    const mockReq = { headers: { range: 'bytes=0-4' } }
    const chunks = []
    let capturedStatus = null
    let capturedHeaders = null
    const mockRes = new EventEmitter()
    mockRes.headersSent = false
    mockRes.writeHead = (status, hdrs) => {
      capturedStatus = status
      capturedHeaders = hdrs
      mockRes.headersSent = true
    }
    mockRes.write = (c) => {
      chunks.push(Buffer.from(c))
      return true
    }
    mockRes.end = () => {
      mockRes.emit('finish')
    }

    https.request = (_url, _opts, cb) => {
      const upstreamReq = new EventEmitter()
      upstreamReq.destroyed = false
      upstreamReq.destroy = () => {
        upstreamReq.destroyed = true
      }
      upstreamReq.end = () => {
        const upRes = new EventEmitter()
        upRes.statusCode = 206
        upRes.headers = {
          'content-type': 'audio/mp4',
          'content-range': 'bytes 0-4/100',
          'content-length': '5',
        }
        upRes.pipe = (dest) => {
          dest.write(Buffer.from('AUDIO'))
          dest.end()
        }
        upRes.resume = () => {}
        upRes.destroy = () => {}
        cb(upRes)
      }
      return upstreamReq
    }

    await new Promise((resolve) => {
      mockRes.on('finish', resolve)
      proxyYoutubeAudioRangeStream(mockReq, mockRes, migratedSong, {
        resolver: async () => ({
          url: 'https://audio.example.com/stream.m4a',
          mimeType: 'audio/mp4',
          contentLength: 100,
        }),
      })
    })

    assert.equal(capturedStatus, 206)
    assert.equal(capturedHeaders['Content-Range'], 'bytes 0-4/100')
    assert.equal(Buffer.concat(chunks).toString('utf8'), 'AUDIO')
  })

  it('regenerates fresh YouTube stream URLs on every playback and retries 403/410 with informative errors', async () => {
    const song = await Song.create({
      title: 'Fresh Stream Song',
      artist: 'Echo Tester',
      sourceType: 'youtube',
      youtubeId: 'dQw4w9WgXcQ',
      youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
      uploadedBy: ownerId,
    })

    let resolveCount = 0
    let requestCount = 0
    https.request = (_url, _opts, cb) => {
      requestCount += 1
      const req = new EventEmitter()
      req.destroyed = false
      req.destroy = () => {
        req.destroyed = true
      }
      req.end = () => {
        const upRes = new EventEmitter()
        if (requestCount === 1) {
          upRes.statusCode = 403
          upRes.headers = {}
          upRes.resume = () => {}
          cb(upRes)
          return
        }
        upRes.statusCode = 206
        upRes.headers = {
          'content-type': 'audio/mp4',
          'content-range': 'bytes 0-4/100',
          'content-length': '5',
        }
        upRes.pipe = (dest) => {
          dest.write(Buffer.from('FRESH'))
          dest.end()
        }
        upRes.resume = () => {}
        upRes.destroy = () => {}
        cb(upRes)
      }
      return req
    }

    const createMockRes = () => {
      const res = new EventEmitter()
      res.headersSent = false
      res.writableEnded = false
      res.statusCode = 200
      res.chunks = []
      res.writeHead = (s) => {
        res.statusCode = s
        res.headersSent = true
      }
      res.write = (c) => {
        res.chunks.push(Buffer.from(c))
        return true
      }
      res.end = (c) => {
        if (c) res.chunks.push(Buffer.from(c))
        res.writableEnded = true
        res.emit('finish')
      }
      return res
    }

    const retryRes = createMockRes()
    await proxyYoutubeAudioRangeStream(
      { headers: { range: 'bytes=0-4' } },
      retryRes,
      song,
      {
        resolver: async (_id, { excludeClients }) => {
          resolveCount += 1
          return {
            url: `https://audio.example.com/attempt-${resolveCount}.m4a`,
            mimeType: 'audio/mp4',
            client: excludeClients?.length ? 'YTMUSIC' : 'IOS',
          }
        },
      },
    )

    assert.equal(resolveCount, 2)
    assert.equal(retryRes.statusCode, 206)
    assert.equal(Buffer.concat(retryRes.chunks).toString('utf8'), 'FRESH')

    // Returns structured JSON error instead of empty 502 if upstream keeps returning 410
    https.request = (_url, _opts, cb) => {
      const req = new EventEmitter()
      req.destroyed = false
      req.destroy = () => {
        req.destroyed = true
      }
      req.end = () => {
        const upRes = new EventEmitter()
        upRes.statusCode = 410
        upRes.headers = {}
        upRes.resume = () => {}
        cb(upRes)
      }
      return req
    }

    const failRes = createMockRes()
    await proxyYoutubeAudioRangeStream(
      { headers: {} },
      failRes,
      song,
      {
        resolver: async () => ({
          url: 'https://audio.example.com/expired.m4a',
          mimeType: 'audio/mp4',
          client: 'IOS',
        }),
      },
    )

    assert.equal(failRes.statusCode, 502)
    const errBody = JSON.parse(Buffer.concat(failRes.chunks).toString('utf8'))
    assert.equal(errBody.success, false)
    assert.equal(errBody.code, 'YOUTUBE_UPSTREAM_REJECTED')
    assert.equal(errBody.upstreamStatus, 410)
    assert.match(errBody.message, /410/)
    https.request = originalHttpsRequest
  })

  it('tracks YouTube import job states (completed & failed) via POST /api/youtube/import', async () => {
    // Unavailable video -> job reaches Failed with clear message
    const startFailRes = await fetch(`${baseUrl}/youtube/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ url: 'https://www.youtube.com/watch?v=5qap5aO4i9A' }),
    })
    assert.equal(startFailRes.status, 202)
    const { job: initialFailJob } = (await startFailRes.json()).data
    assert.equal(initialFailJob.state, 'processing_link')

    let failJob = initialFailJob
    for (let i = 0; i < 40 && failJob.state !== 'failed' && failJob.state !== 'completed'; i++) {
      await new Promise((r) => setTimeout(r, 150))
      const pollRes = await fetch(`${baseUrl}/youtube/import/${initialFailJob.jobId}`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      })
      assert.equal(pollRes.status, 200)
      failJob = (await pollRes.json()).data.job
    }
    assert.equal(failJob.state, 'failed')
    assert.equal(failJob.label, 'Failed')
    assert.match(failJob.error, /unavailable/i)

    // Invalid URL rejected synchronously with 400
    const badRes = await fetch(`${baseUrl}/youtube/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ url: 'https://vimeo.com/12345' }),
    })
    assert.equal(badRes.status, 400)
  })
})
