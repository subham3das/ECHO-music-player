import assert from 'node:assert/strict'
import https from 'node:https'
import { EventEmitter } from 'node:events'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createApp } from '../../backend/src/app.js'
import { connectDatabase, disconnectDatabase } from '../../backend/src/config/database.js'
import { validateEnv } from '../../backend/src/config/env.js'

const requireFromBackend = createRequire(new URL('../../backend/package.json', import.meta.url))
const { MongoMemoryServer } = requireFromBackend('mongodb-memory-server')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const FIXTURE_WAV = path.resolve(__dirname, '../../backend/tests/fixtures/sample.wav')

const storeMap = new Map()
globalThis.localStorage = {
  getItem: (key) => (storeMap.has(key) ? storeMap.get(key) : null),
  setItem: (key, value) => storeMap.set(key, String(value)),
  removeItem: (key) => storeMap.delete(key),
  clear: () => storeMap.clear(),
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

describe('Echo Frontend YouTube Playlist Import Integration', () => {
  let mongoServer
  let httpServer
  let tempUploadsDir
  let originalHttpsRequest
  let useAuthStore
  let useSongStore
  let usePlaylistStore
  let useFavoriteStore
  let useYoutubeStore
  let useLibraryStore
  let usePlayerStore
  let detectYoutubeUrlType
  let validateYoutubeUrl

  before(async () => {
    originalHttpsRequest = https.request
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'echo-fe-yt-pl-'))
    process.env.LOCAL_UPLOADS_DIR = tempUploadsDir

    mongoServer = await MongoMemoryServer.create({
      binary: {
        downloadDir: path.resolve(__dirname, '../../backend/node_modules/.cache/mongodb-memory-server'),
      },
    })
    process.env.MONGODB_URI = mongoServer.getUri()
    process.env.JWT_SECRET = 'echo-fe-yt-playlist-secret'
    process.env.JWT_EXPIRE = '1h'
    process.env.NODE_ENV = 'test'

    const env = validateEnv()
    await connectDatabase(env.mongoUri)

    const app = createApp()
    await new Promise((resolve) => {
      httpServer = app.listen(0, () => {
        const { port } = httpServer.address()
        process.env.VITE_API_URL = `http://127.0.0.1:${port}/api`
        resolve()
      })
    })

    ;({ useAuthStore } = await import('../src/store/authStore.js'))
    ;({ useSongStore } = await import('../src/store/songStore.js'))
    ;({ usePlaylistStore } = await import('../src/store/playlistStore.js'))
    ;({ useFavoriteStore } = await import('../src/store/favoriteStore.js'))
    ;({ useYoutubeStore } = await import('../src/store/youtubeStore.js'))
    ;({ useLibraryStore } = await import('../src/store/libraryStore.js'))
    ;({ usePlayerStore } = await import('../src/store/playerStore.js'))
    ;({ detectYoutubeUrlType, validateYoutubeUrl } = await import('../src/utils/youtube.js'))
  })

  after(async () => {
    https.request = originalHttpsRequest
    storeMap.clear()
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve))
    }
    await disconnectDatabase()
    if (mongoServer) {
      await mongoServer.stop()
    }
    if (tempUploadsDir) {
      await fs.rm(tempUploadsDir, { recursive: true, force: true })
    }
    delete process.env.LOCAL_UPLOADS_DIR
  })

  it('detects and validates single vs playlist YouTube URLs cleanly', () => {
    assert.equal(detectYoutubeUrlType('https://youtu.be/dQw4w9WgXcQ'), 'single')
    assert.equal(detectYoutubeUrlType('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'single')
    assert.equal(detectYoutubeUrlType('https://www.youtube.com/playlist?list=PL_ECHO_FRONTEND_1'), 'playlist')
    assert.equal(detectYoutubeUrlType('https://vimeo.com/12345'), null)

    assert.equal(validateYoutubeUrl('https://www.youtube.com/playlist?list=PL_ECHO_FRONTEND_1', 'playlist'), true)
    assert.notEqual(validateYoutubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'playlist'), true)
    assert.notEqual(validateYoutubeUrl('https://example.com/bad', 'single'), true)
  })

  it('imports playlist into youtubeStore, prevents duplicates, shows in unified library, and plays queue', async () => {
    await useAuthStore.getState().register({
      name: 'Frontend Playlist Tester',
      email: 'fe-yt-pl@echo.app',
      password: 'password123',
    })

    const wavBuffer = await fs.readFile(FIXTURE_WAV)
    const form = new FormData()
    form.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), 'intro.wav')
    form.append('title', 'Local Intro')
    await useSongStore.getState().uploadSong(form)

    const singleRes = await useYoutubeStore.getState().saveTrack({
      url: 'https://youtu.be/dQw4w9WgXcQ',
      mode: 'single',
      title: 'Tu Keh De Toh - Anuv Jain (Official Video)',
      channel: 'Amazon miniTV',
    })
    assert.equal(singleRes.type, 'single')
    assert.equal(singleRes.track.title, 'Tu Keh De Toh')
    assert.equal(singleRes.track.artist, 'Anuv Jain')
    assert.equal(useYoutubeStore.getState().tracks.length, 1)

    https.request = createFakeHttpsRequest({
      metadata: {
        playlistMetadataRenderer: { title: 'Focus Synth Playlist' },
      },
      contents: {
        twoColumnBrowseResultsRenderer: {
          items: [
            {
              lockupViewModel: {
                contentId: '5qap5aO4i9A',
                metadata: {
                  lockupMetadataViewModel: {
                    title: { content: 'Playlist Track One' },
                    metadata: {
                      contentMetadataViewModel: {
                        metadataRows: [{ metadataParts: [{ text: { content: 'Lofi Girl' } }] }],
                      },
                    },
                  },
                },
                contentImage: {
                  thumbnailBadgeViewModel: { text: '3:10' },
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
                    title: { content: 'Playlist Track Two' },
                    metadata: {
                      contentMetadataViewModel: {
                        metadataRows: [{ metadataParts: [{ text: { content: 'Chillhop' } }] }],
                      },
                    },
                  },
                },
                contentImage: {
                  thumbnailBadgeViewModel: { text: '2:45' },
                  thumbnailViewModel: {
                    image: { sources: [{ url: 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg' }] },
                  },
                },
              },
            },
          ],
        },
      },
    })

    const playlistRes = await useYoutubeStore.getState().saveTrack({
      url: 'https://www.youtube.com/playlist?list=PL_FE_SYNTH_MIX',
      mode: 'playlist',
    })
    assert.equal(playlistRes.type, 'playlist')
    assert.equal(playlistRes.addedCount, 2)
    assert.equal(playlistRes.totalCount, 2)
    assert.equal(useYoutubeStore.getState().tracks.length, 3)

    // Duplicate re-import must keep store deduplicated and report 0 added
    const dupRes = await useYoutubeStore.getState().saveTrack({
      url: 'https://www.youtube.com/playlist?list=PL_FE_SYNTH_MIX',
      mode: 'playlist',
    })
    assert.equal(dupRes.addedCount, 0)
    assert.equal(dupRes.skippedCount, 2)
    assert.equal(useYoutubeStore.getState().tracks.length, 3)

    // Unified library has local song + single YouTube + 2 imported playlist YouTube tracks
    const unified = await useLibraryStore.getState().fetchLibrary()
    assert.equal(unified.length, 4)
    const singleItem = unified.find((t) => t.youtubeId === 'dQw4w9WgXcQ')
    assert.equal(singleItem.title, 'Tu Keh De Toh')
    assert.equal(singleItem.artist, 'Anuv Jain')
    const playlistItems = unified.filter((t) => t.importKind === 'playlist')
    assert.equal(playlistItems.length, 2)

    // Playlist store + Player preserve parsed artist over channel via unified addSong
    const pl = await usePlaylistStore.getState().createPlaylist({ name: 'Artist Check' })
    const updatedPl = await usePlaylistStore.getState().addSong(pl._id, singleItem.id)
    assert.equal(updatedPl.songs[0].title, 'Tu Keh De Toh')
    assert.equal(updatedPl.songs[0].artist, 'Anuv Jain')

    // Unified player runs all tracks identically
    usePlayerStore.getState().play(singleItem, playlistItems)
    assert.equal(usePlayerStore.getState().trackType, 'audio')
    assert.equal(usePlayerStore.getState().currentTrack.sourceType, 'youtube')
    assert.equal(usePlayerStore.getState().currentTrack.title, 'Tu Keh De Toh')
    assert.equal(usePlayerStore.getState().currentTrack.artist, 'Anuv Jain')
    assert.equal(usePlayerStore.getState().queue.length, 2)

    usePlayerStore.getState().next()
    assert.equal(usePlayerStore.getState().trackType, 'audio')
    assert.equal(usePlayerStore.getState().currentTrack.id, playlistItems[0].id)

    // Favorite heart works uniformly for imported tracks
    const liked = await useFavoriteStore.getState().toggleFavorite(singleItem)
    assert.equal(liked, true)
    assert.equal(useFavoriteStore.getState().isFavorite(singleItem.id), true)
    assert.equal(useFavoriteStore.getState().favorites[0].title, 'Tu Keh De Toh')
    assert.equal(useFavoriteStore.getState().favorites[0].type, 'audio')
    assert.equal(useFavoriteStore.getState().favorites[0].sourceType, 'youtube')

    const unliked = await useFavoriteStore.getState().toggleFavorite(singleItem)
    assert.equal(unliked, false)
    assert.equal(useFavoriteStore.getState().isFavorite(singleItem.id), false)
  })
})
