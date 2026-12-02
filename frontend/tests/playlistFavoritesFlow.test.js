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

describe('Echo Playlists & Favorites Frontend Integration', () => {
  let mongoServer
  let httpServer
  let tempUploadsDir
  let useAuthStore
  let useSongStore
  let usePlaylistStore
  let useFavoriteStore
  let usePlayerStore

  before(async () => {
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'echo-pl-fav-'))
    process.env.LOCAL_UPLOADS_DIR = tempUploadsDir

    mongoServer = await MongoMemoryServer.create({
      binary: {
        downloadDir: path.resolve(__dirname, '../../backend/node_modules/.cache/mongodb-memory-server'),
      },
    })
    process.env.MONGODB_URI = mongoServer.getUri()
    process.env.JWT_SECRET = 'echo-pl-fav-secret'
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

  it('creates playlist, adds/removes songs, plays playlist, toggles favorites, and deletes playlist', async () => {
    await useAuthStore.getState().register({
      name: 'Playlist Tester',
      email: 'playlist@echo.app',
      password: 'password123',
    })

    const wavBuffer = await fs.readFile(FIXTURE_WAV)
    const upload = async (title) => {
      const form = new FormData()
      form.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), `${title}.wav`)
      form.append('title', title)
      return useSongStore.getState().uploadSong(form)
    }

    const song1 = await upload('Echo Intro')
    const song2 = await upload('Echo Outro')

    // Create playlist & fetch
    const created = await usePlaylistStore.getState().createPlaylist({
      name: 'Night Drive',
      description: 'Synth essentials',
    })
    assert.equal(created.name, 'Night Drive')

    await usePlaylistStore.getState().fetchPlaylists()
    assert.equal(usePlaylistStore.getState().playlists.length, 1)

    // Add songs
    await usePlaylistStore.getState().addSong(created._id, song1._id)
    await usePlaylistStore.getState().addSong(created._id, song2._id)

    const fetched = await usePlaylistStore.getState().fetchPlaylist(created._id)
    assert.equal(fetched.songs.length, 2)

    // Play playlist via existing playerStore
    usePlayerStore.getState().play(fetched.songs[0], fetched.songs)
    assert.equal(usePlayerStore.getState().currentTrack._id, song1._id)
    assert.equal(usePlayerStore.getState().queue.length, 1)
    assert.equal(usePlayerStore.getState().isPlaying, true)

    // Remove song
    const afterRemove = await usePlaylistStore.getState().removeSong(created._id, song2._id)
    assert.equal(afterRemove.songs.length, 1)

    // Update playlist
    const updated = await usePlaylistStore.getState().updatePlaylist(created._id, {
      name: 'Midnight Drive',
    })
    assert.equal(updated.name, 'Midnight Drive')

    // Favorite & unfavorite song
    const addedFav = await useFavoriteStore.getState().toggleFavorite(song1)
    assert.equal(addedFav, true)
    await useFavoriteStore.getState().fetchFavorites()
    assert.equal(useFavoriteStore.getState().favorites.length, 1)
    assert.equal(useFavoriteStore.getState().isFavorite(song1._id), true)

    const removedFav = await useFavoriteStore.getState().toggleFavorite(song1)
    assert.equal(removedFav, false)
    assert.equal(useFavoriteStore.getState().favorites.length, 0)

    // Delete playlist
    await usePlaylistStore.getState().deletePlaylist(created._id)
    assert.equal(usePlaylistStore.getState().playlists.length, 0)
  })
})
