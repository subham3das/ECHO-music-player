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

describe('Echo YouTube Library, Mixed Queue, Playlists & Settings Integration', () => {
  let mongoServer
  let httpServer
  let tempUploadsDir
  let useAuthStore
  let useSongStore
  let usePlaylistStore
  let useYoutubeStore
  let usePlayerStore
  let useSettingsStore
  let validateYoutubeUrl

  before(async () => {
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'echo-yt-settings-'))
    process.env.LOCAL_UPLOADS_DIR = tempUploadsDir

    mongoServer = await MongoMemoryServer.create({
      binary: {
        downloadDir: path.resolve(__dirname, '../../backend/node_modules/.cache/mongodb-memory-server'),
      },
    })
    process.env.MONGODB_URI = mongoServer.getUri()
    process.env.JWT_SECRET = 'echo-yt-settings-secret'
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
    ;({ useYoutubeStore } = await import('../src/store/youtubeStore.js'))
    ;({ usePlayerStore } = await import('../src/store/playerStore.js'))
    ;({ useSettingsStore } = await import('../src/store/settingsStore.js'))
    ;({ validateYoutubeUrl } = await import('../src/utils/youtube.js'))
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

  it('validates YouTube URLs strictly for youtube.com and youtu.be', () => {
    assert.equal(validateYoutubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), true)
    assert.equal(validateYoutubeUrl('https://youtu.be/dQw4w9WgXcQ'), true)
    assert.notEqual(validateYoutubeUrl('https://vimeo.com/123456'), true)
    assert.notEqual(validateYoutubeUrl(''), true)
  })

  it('saves YouTube tracks, plays mixed audio+YouTube queue, adds to playlist, updates settings, and deletes', async () => {
    await useAuthStore.getState().register({
      name: 'YouTube Tester',
      email: 'yt@echo.app',
      password: 'password123',
    })

    const wavBuffer = await fs.readFile(FIXTURE_WAV)
    const form = new FormData()
    form.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), 'local_beat.wav')
    form.append('title', 'Local Beat')
    const audioSong = await useSongStore.getState().uploadSong(form)

    const progressEvents = []
    const savedResult = await useYoutubeStore.getState().downloadAndSyncTrack(
      {
        youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
        title: 'Synth Live Set',
        channel: 'Echo Live',
      },
      (job) => progressEvents.push(job),
    )
    assert.equal(savedResult.type, 'single')
    assert.ok(progressEvents.length >= 2)
    assert.equal(progressEvents[progressEvents.length - 1].label, 'Added to Library')
    const ytTrack = savedResult.track
    assert.equal(ytTrack.youtubeId, 'dQw4w9WgXcQ')

    const { mergeLibraryWithLocalSongs } = await import('../src/utils/localSongs.js')
    const merged = mergeLibraryWithLocalSongs([ytTrack], [
      {
        id: 'local-uuid-1',
        remoteSongId: ytTrack._id,
        youtubeId: 'dQw4w9WgXcQ',
        youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
        title: ytTrack.title,
        artist: ytTrack.artist,
        thumbnail: ytTrack.thumbnail,
        duration: 213,
        localFilePath: '/data/user/0/com.echo.musicplayer/files/echo_downloads/dQw4w9WgXcQ.m4a',
        downloadedAt: new Date().toISOString(),
      },
    ])
    assert.equal(
      merged[0].localFilePath,
      '/data/user/0/com.echo.musicplayer/files/echo_downloads/dQw4w9WgXcQ.m4a',
    )

    await useYoutubeStore.getState().fetchTracks()
    assert.equal(useYoutubeStore.getState().tracks.length, 1)

    // Mixed queue: Audio song + YouTube track
    usePlayerStore.getState().play(audioSong, [audioSong])
    assert.equal(usePlayerStore.getState().trackType, 'audio')
    assert.equal(usePlayerStore.getState().currentTrack.type, 'audio')
    assert.equal(usePlayerStore.getState().currentTrack.id, audioSong._id)

    usePlayerStore.getState().addToQueue(ytTrack)
    assert.equal(usePlayerStore.getState().queue.length, 1)
    assert.equal(usePlayerStore.getState().queue[0].type, 'audio')
    assert.equal(usePlayerStore.getState().queue[0].sourceType, 'youtube')

    usePlayerStore.getState().next()
    const activeYt = usePlayerStore.getState().currentTrack
    assert.equal(usePlayerStore.getState().trackType, 'audio')
    assert.equal(activeYt.type, 'audio')
    assert.equal(activeYt.sourceType, 'youtube')
    assert.equal(activeYt.id, ytTrack._id)
    assert.equal(activeYt.artist, 'Echo Live')
    assert.ok(activeYt.thumbnail.includes('dQw4w9WgXcQ'))

    // Unified playlist support for both uploaded song & YouTube imported track
    const playlist = await usePlaylistStore.getState().createPlaylist({ name: 'Hybrid Mix' })
    await usePlaylistStore.getState().addSong(playlist._id, audioSong._id)
    const withBoth = await usePlaylistStore.getState().addSong(playlist._id, ytTrack._id)
    assert.equal(withBoth.songs.length, 2)

    const afterYtRemove = await usePlaylistStore.getState().removeSong(playlist._id, ytTrack._id)
    assert.equal(afterYtRemove.songs.length, 1)

    // Settings preferences
    useSettingsStore.getState().setDefaultVolume(0.55)
    useSettingsStore.getState().setAutoplay(false)
    assert.equal(useSettingsStore.getState().defaultVolume, 0.55)
    assert.equal(useSettingsStore.getState().autoplay, false)

    // Delete YouTube track
    await useYoutubeStore.getState().deleteTrack(ytTrack._id)
    assert.equal(useYoutubeStore.getState().tracks.length, 0)
  })
})
