import assert from 'node:assert/strict'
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

describe('Echo Unified Library & Mixed Queue Integration', () => {
  let mongoServer
  let httpServer
  let tempUploadsDir
  let useAuthStore
  let useSongStore
  let useYoutubeStore
  let useLibraryStore
  let usePlayerStore

  before(async () => {
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'echo-unified-lib-'))
    process.env.LOCAL_UPLOADS_DIR = tempUploadsDir

    mongoServer = await MongoMemoryServer.create({
      binary: {
        downloadDir: path.resolve(__dirname, '../../backend/node_modules/.cache/mongodb-memory-server'),
      },
    })
    process.env.MONGODB_URI = mongoServer.getUri()
    process.env.JWT_SECRET = 'echo-unified-lib-secret'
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
    ;({ useYoutubeStore } = await import('../src/store/youtubeStore.js'))
    ;({ useLibraryStore } = await import('../src/store/libraryStore.js'))
    ;({ usePlayerStore } = await import('../src/store/playerStore.js'))
  })

  after(async () => {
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

  it('combines local songs + YouTube tracks in GET /api/library and plays Local -> YouTube -> Local queue', async () => {
    await useAuthStore.getState().register({
      name: 'Unified Tester',
      email: 'unified@echo.app',
      password: 'password123',
    })

    const wavBuffer = await fs.readFile(FIXTURE_WAV)
    const uploadLocal = async (title, artist) => {
      const form = new FormData()
      form.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), `${title}.wav`)
      form.append('title', title)
      form.append('artist', artist)
      return useSongStore.getState().uploadSong(form)
    }

    const songA = await uploadLocal('Local Sunrise', 'Echo Band')
    const { track: ytB } = await useYoutubeStore.getState().saveTrack({
      youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
      title: 'YouTube Midnight',
      channel: 'YT Channel',
    })
    const songC = await uploadLocal('Local Finale', 'Echo Band')

    const libraryTracks = await useLibraryStore.getState().fetchLibrary()
    assert.equal(libraryTracks.length, 3)

    const sources = new Set(libraryTracks.map((t) => t.sourceType))
    assert.equal(sources.has('upload'), true)
    assert.equal(sources.has('youtube'), true)

    // Verify search & artist filter work across unified library
    const ytFiltered = await useLibraryStore.getState().fetchLibrary({ search: 'Midnight' })
    assert.equal(ytFiltered.length, 1)
    assert.equal(ytFiltered[0].type, 'audio')
    assert.equal(ytFiltered[0].sourceType, 'youtube')

    const artistFiltered = await useLibraryStore.getState().fetchLibrary({ artist: 'Echo Band' })
    assert.equal(artistFiltered.length, 2)
    assert.equal(artistFiltered.every((t) => t.type === 'audio'), true)

    // Verify unified queue playback order: Upload (songA) -> YouTube (ytB) -> Upload (songC)
    const allUnified = await useLibraryStore.getState().fetchLibrary()
    const itemA = allUnified.find((t) => t.id === songA._id)
    const itemB = allUnified.find((t) => t.id === ytB._id)
    const itemC = allUnified.find((t) => t.id === songC._id)

    usePlayerStore.getState().play(itemA, [itemA, itemB, itemC])
    assert.equal(usePlayerStore.getState().trackType, 'audio')
    assert.equal(usePlayerStore.getState().currentTrack.id, songA._id)
    assert.equal(usePlayerStore.getState().queue.length, 2)

    usePlayerStore.getState().next()
    assert.equal(usePlayerStore.getState().trackType, 'audio')
    assert.equal(usePlayerStore.getState().currentTrack.sourceType, 'youtube')
    assert.equal(usePlayerStore.getState().currentTrack.id, ytB._id)

    usePlayerStore.getState().next()
    assert.equal(usePlayerStore.getState().trackType, 'audio')
    assert.equal(usePlayerStore.getState().currentTrack.id, songC._id)
  })
})
