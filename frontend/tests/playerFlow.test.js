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

describe('Echo Audio Player Store & Stream Integration', () => {
  let mongoServer
  let httpServer
  let tempUploadsDir
  let useAuthStore
  let useSongStore
  let usePlayerStore
  let getStreamUrl
  let getAuthenticatedStreamUrl

  before(async () => {
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'echo-player-test-'))
    process.env.LOCAL_UPLOADS_DIR = tempUploadsDir

    mongoServer = await MongoMemoryServer.create({
      binary: {
        downloadDir: path.resolve(__dirname, '../../backend/node_modules/.cache/mongodb-memory-server'),
      },
    })
    process.env.MONGODB_URI = mongoServer.getUri()
    process.env.JWT_SECRET = 'echo-player-secret'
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
    ;({ usePlayerStore } = await import('../src/store/playerStore.js'))
    ;({ getStreamUrl, getAuthenticatedStreamUrl } = await import('../src/services/songService.js'))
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

  it('plays uploaded tracks, manages queue, seeks, adjusts volume, and streams with Range', async () => {
    await useAuthStore.getState().register({
      name: 'Player Tester',
      email: 'player@echo.app',
      password: 'password123',
    })

    const wavBuffer = await fs.readFile(FIXTURE_WAV)

    const upload = async (title) => {
      const form = new FormData()
      form.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), `${title}.wav`)
      form.append('title', title)
      return useSongStore.getState().uploadSong(form)
    }

    const song1 = await upload('Track One')
    const song2 = await upload('Track Two')
    const song3 = await upload('Track Three')

    const player = usePlayerStore.getState()
    player.play(song1, [song1, song2, song3])

    assert.equal(usePlayerStore.getState().currentTrack._id, song1._id)
    assert.equal(usePlayerStore.getState().isPlaying, true)
    assert.equal(usePlayerStore.getState().queue.length, 2)

    // Verify stream URL returns real audio and Range seek works
    const token = useAuthStore.getState().token
    const streamRes = await fetch(getStreamUrl(song1._id), {
      headers: {
        Authorization: `Bearer ${token}`,
        Range: 'bytes=0-31',
      },
    })
    assert.equal(streamRes.status, 206)
    assert.equal((await streamRes.arrayBuffer()).byteLength, 32)

    // Verify short-lived signed stream URL works without Authorization header (Android MediaPlayer flow)
    const signedUrl = await getAuthenticatedStreamUrl(song1._id)
    assert.ok(signedUrl.includes(`/api/songs/${song1._id}/stream?token=`))
    const signedRes = await fetch(signedUrl, {
      headers: { Range: 'bytes=0-31' },
    })
    assert.equal(signedRes.status, 206)
    assert.equal((await signedRes.arrayBuffer()).byteLength, 32)

    // Pause / resume
    usePlayerStore.getState().togglePlay()
    assert.equal(usePlayerStore.getState().isPlaying, false)
    usePlayerStore.getState().togglePlay()
    assert.equal(usePlayerStore.getState().isPlaying, true)

    // Seek & volume/mute
    usePlayerStore.getState().setProgress({ duration: 60 })
    usePlayerStore.getState().seek(25)
    assert.equal(usePlayerStore.getState().currentTime, 25)
    assert.equal(usePlayerStore.getState().seekTarget, 25)

    usePlayerStore.getState().setVolume(0.4)
    assert.equal(usePlayerStore.getState().volume, 0.4)
    usePlayerStore.getState().toggleMute()
    assert.equal(usePlayerStore.getState().isMuted, true)
    assert.equal(usePlayerStore.getState().volume, 0)
    usePlayerStore.getState().toggleMute()
    assert.equal(usePlayerStore.getState().isMuted, false)
    assert.equal(usePlayerStore.getState().volume, 0.4)

    // Next / Previous
    usePlayerStore.getState().next()
    assert.equal(usePlayerStore.getState().currentTrack._id, song2._id)
    assert.equal(usePlayerStore.getState().queue.length, 1)

    usePlayerStore.getState().previous()
    assert.equal(usePlayerStore.getState().currentTrack._id, song1._id)
    assert.equal(usePlayerStore.getState().queue[0]._id, song2._id)

    // Queue management: remove, playNext, clear
    usePlayerStore.getState().removeFromQueue(song2._id)
    assert.equal(usePlayerStore.getState().queue.length, 1)

    usePlayerStore.getState().playNext(song2)
    assert.equal(usePlayerStore.getState().queue[0]._id, song2._id)

    usePlayerStore.getState().toggleRepeat()
    assert.equal(usePlayerStore.getState().repeatMode, 'all')
    usePlayerStore.getState().toggleShuffle()
    assert.equal(usePlayerStore.getState().shuffleMode, true)

    usePlayerStore.getState().clearQueue()
    assert.equal(usePlayerStore.getState().queue.length, 0)
  })
})
