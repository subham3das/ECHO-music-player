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

describe('Frontend Song Service & Store Integration', () => {
  let mongoServer
  let httpServer
  let tempUploadsDir
  let useAuthStore
  let useSongStore
  let useLibraryStore
  let usePlayerStore
  let useFavoriteStore
  let usePlaylistStore
  let validateAudioFile
  let validateCoverImageFile

  before(async () => {
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'echo-fe-song-'))
    process.env.LOCAL_UPLOADS_DIR = tempUploadsDir

    mongoServer = await MongoMemoryServer.create({
      binary: {
        downloadDir: path.resolve(__dirname, '../../backend/node_modules/.cache/mongodb-memory-server'),
      },
    })
    process.env.MONGODB_URI = mongoServer.getUri()
    process.env.JWT_SECRET = 'echo-fe-song-secret'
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
    ;({ useLibraryStore } = await import('../src/store/libraryStore.js'))
    ;({ usePlayerStore } = await import('../src/store/playerStore.js'))
    ;({ useFavoriteStore } = await import('../src/store/favoriteStore.js'))
    ;({ usePlaylistStore } = await import('../src/store/playlistStore.js'))
    ;({ validateAudioFile, validateCoverImageFile } = await import('../src/utils/format.js'))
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

  it('validates audio formats, cover image formats, and size limits', () => {
    assert.match(validateAudioFile({ name: 'bad.txt', size: 100 }), /Unsupported format/)
    assert.match(
      validateAudioFile({ name: 'huge.mp3', size: 101 * 1024 * 1024 }),
      /100MB/,
    )
    assert.equal(validateAudioFile({ name: 'track.wav', size: 1024 }), null)

    assert.match(validateCoverImageFile({ name: 'anim.gif', size: 512 }), /Unsupported cover format/)
    assert.match(
      validateCoverImageFile({ name: 'huge.png', size: 6 * 1024 * 1024 }),
      /5MB/,
    )
    assert.equal(validateCoverImageFile({ name: 'art.webp', size: 2048 }), null)
  })

  it('logs in, uploads with custom cover, updates metadata/artwork across all stores, and deletes', async () => {
    await useAuthStore.getState().register({
      name: 'Library Tester',
      email: 'song-flow@echo.app',
      password: 'password123',
    })

    const initial = await useSongStore.getState().fetchSongs()
    assert.equal(initial.songs.length, 0)

    const tinyPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const wavBuffer = await fs.readFile(FIXTURE_WAV)
    const formData = new FormData()
    formData.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), 'neon_pulse.wav')
    formData.append('title', 'Neon Pulse')
    formData.append('artist', 'Echo Synth')
    formData.append('coverImage', new Blob([tinyPng], { type: 'image/png' }), 'cover.png')

    const uploaded = await useSongStore.getState().uploadSong(formData)
    assert.equal(uploaded.title, 'Neon Pulse')
    assert.equal(uploaded.artist, 'Echo Synth')
    assert.match(uploaded.audioFile, /^uploads\/audio\/.+\.wav$/)
    assert.match(uploaded.coverImage, /^uploads\/covers\/.+\.png$/)
    assert.equal(useSongStore.getState().songs.length, 1)

    // Populate Library, Player, Queue, Favorites, and Playlist with the uploaded song
    await useLibraryStore.getState().fetchLibrary()
    usePlayerStore.getState().play(uploaded, [uploaded])
    await useFavoriteStore.getState().addFavorite(uploaded._id)
    const playlist = await usePlaylistStore.getState().createPlaylist({ name: 'Artwork Sync' })
    await usePlaylistStore.getState().addSong(playlist._id, uploaded._id)

    // Update song metadata & remove cover -> verify all stores sync immediately without reload
    const patchForm = new FormData()
    patchForm.append('title', 'Neon Pulse Deluxe')
    patchForm.append('artist', 'Echo Reborn')
    patchForm.append('album', 'Visual Edition')
    patchForm.append('genre', 'Synthwave')
    patchForm.append('year', '2026')
    patchForm.append('removeCover', 'true')

    const updated = await useSongStore.getState().updateSong(uploaded._id, patchForm)
    assert.equal(updated.title, 'Neon Pulse Deluxe')
    assert.equal(updated.artist, 'Echo Reborn')
    assert.ok(updated.coverImage.startsWith('data:image/svg+xml;base64,'))

    const libTrack = useLibraryStore.getState().tracks.find((t) => t.id === uploaded._id)
    assert.equal(libTrack.title, 'Neon Pulse Deluxe')
    assert.equal(libTrack.thumbnail, updated.coverImage)

    assert.equal(usePlayerStore.getState().currentTrack.title, 'Neon Pulse Deluxe')
    assert.equal(usePlayerStore.getState().currentTrack.coverImage, updated.coverImage)
    assert.equal(useFavoriteStore.getState().favorites[0].title, 'Neon Pulse Deluxe')
    assert.equal(usePlaylistStore.getState().currentPlaylist.songs[0].title, 'Neon Pulse Deluxe')

    await useSongStore.getState().deleteSong(uploaded._id)
    assert.equal(useSongStore.getState().songs.length, 0)

    const refreshed = await useSongStore.getState().fetchSongs()
    assert.equal(refreshed.songs.length, 0)
  })
})
