import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { validateEnv } from '../src/config/env.js'
import {
  getUserListeningHistory,
  recordListeningEvent,
} from '../src/services/listeningHistoryService.js'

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

describe('Echo Playlists, Favorites, YouTube & History', () => {
  let mongoServer
  let httpServer
  let baseUrl
  let tempUploadsDir
  let ownerId
  let ownerToken
  let otherToken
  let songId
  let playlistId
  let youtubeTrackId

  before(async () => {
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'echo-lib-uploads-'))
    process.env.LOCAL_UPLOADS_DIR = tempUploadsDir

    mongoServer = await MongoMemoryServer.create()
    process.env.MONGODB_URI = mongoServer.getUri()
    process.env.JWT_SECRET = 'test-echo-library-secret'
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
      name: 'Library Owner',
      email: 'lib-owner@echo.app',
      password: 'password123',
    })
    ownerId = owner.user.id
    ownerToken = owner.token

    const other = await registerUser(baseUrl, {
      name: 'Other User',
      email: 'lib-other@echo.app',
      password: 'password123',
    })
    otherToken = other.token

    const wavBuffer = await fs.readFile(FIXTURE_WAV_PATH)
    const form = new FormData()
    form.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), 'night_drive.wav')
    const songRes = await fetch(`${baseUrl}/songs/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: form,
    })
    const songBody = await songRes.json()
    assert.equal(songRes.status, 201)
    songId = songBody.data.song._id
  })

  after(async () => {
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

  it('creates playlist, adds song, enforces ownership, and removes song', async () => {
    const createRes = await fetch(`${baseUrl}/playlists`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ name: 'Late Night Focus', description: 'Ambient mix' }),
    })
    const createBody = await createRes.json()
    assert.equal(createRes.status, 201)
    assert.equal(createBody.data.playlist.name, 'Late Night Focus')
    playlistId = createBody.data.playlist._id

    const addRes = await fetch(`${baseUrl}/playlists/${playlistId}/songs/${songId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const addBody = await addRes.json()
    assert.equal(addRes.status, 200)
    assert.equal(addBody.data.playlist.songs.length, 1)
    assert.equal(addBody.data.playlist.songs[0]._id, songId)

    const otherAdd = await fetch(`${baseUrl}/playlists/${playlistId}/songs/${songId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    assert.equal(otherAdd.status, 403)

    const otherPatch = await fetch(`${baseUrl}/playlists/${playlistId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${otherToken}`,
      },
      body: JSON.stringify({ name: 'Hijacked' }),
    })
    assert.equal(otherPatch.status, 403)

    const otherDel = await fetch(`${baseUrl}/playlists/${playlistId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    assert.equal(otherDel.status, 403)

    const listRes = await fetch(`${baseUrl}/playlists`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const listBody = await listRes.json()
    assert.equal(listRes.status, 200)
    assert.equal(listBody.data.playlists.length, 1)

    const getRes = await fetch(`${baseUrl}/playlists/${playlistId}`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const getBody = await getRes.json()
    assert.equal(getRes.status, 200)
    assert.equal(getBody.data.playlist.songs.length, 1)

    const patchRes = await fetch(`${baseUrl}/playlists/${playlistId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ name: 'Midnight Focus' }),
    })
    const patchBody = await patchRes.json()
    assert.equal(patchRes.status, 200)
    assert.equal(patchBody.data.playlist.name, 'Midnight Focus')

    const removeSongRes = await fetch(`${baseUrl}/playlists/${playlistId}/songs/${songId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const removeSongBody = await removeSongRes.json()
    assert.equal(removeSongRes.status, 200)
    assert.equal(removeSongBody.data.playlist.songs.length, 0)

    const delRes = await fetch(`${baseUrl}/playlists/${playlistId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(delRes.status, 200)
  })

  it('adds, lists, and removes favorites', async () => {
    const addRes = await fetch(`${baseUrl}/favorites/${songId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const addBody = await addRes.json()
    assert.equal(addRes.status, 201)
    assert.equal(addBody.data.favorite.song._id, songId)

    const listRes = await fetch(`${baseUrl}/favorites`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const listBody = await listRes.json()
    assert.equal(listRes.status, 200)
    assert.equal(listBody.data.favorites.length, 1)

    const delRes = await fetch(`${baseUrl}/favorites/${songId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(delRes.status, 200)

    const afterList = await fetch(`${baseUrl}/favorites`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const afterBody = await afterList.json()
    assert.equal(afterBody.data.favorites.length, 0)
  })

  it('saves, validates, lists, and deletes YouTube tracks', async () => {
    const badRes = await fetch(`${baseUrl}/youtube`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ youtubeUrl: 'https://example.com/not-youtube' }),
    })
    assert.equal(badRes.status, 400)

    const saveRes = await fetch(`${baseUrl}/youtube`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        title: 'Synthwave Radio',
        youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        channel: 'Echo Channel',
      }),
    })
    const saveBody = await saveRes.json()
    assert.equal(saveRes.status, 201)
    assert.equal(saveBody.data.track.youtubeId, 'dQw4w9WgXcQ')
    youtubeTrackId = saveBody.data.track._id

    const listRes = await fetch(`${baseUrl}/youtube`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const listBody = await listRes.json()
    assert.equal(listRes.status, 200)
    assert.equal(listBody.data.tracks.length, 1)

    const otherDel = await fetch(`${baseUrl}/youtube/${youtubeTrackId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    assert.equal(otherDel.status, 403)

    const favYtRes = await fetch(`${baseUrl}/favorites/${youtubeTrackId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(favYtRes.status, 201)
    const favYtList = await fetch(`${baseUrl}/favorites`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const favYtListBody = await favYtList.json()
    assert.equal(favYtListBody.data.favorites.length, 1)
    assert.equal(favYtListBody.data.favorites[0].youtubeTrack._id, youtubeTrackId)

    const unfavYtRes = await fetch(`${baseUrl}/favorites/${youtubeTrackId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(unfavYtRes.status, 200)

    const delRes = await fetch(`${baseUrl}/youtube/${youtubeTrackId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(delRes.status, 200)
  })

  it('records and reads listening history via listeningHistoryService', async () => {
    const entry = await recordListeningEvent({
      userId: ownerId,
      songId,
      durationPlayed: 42,
    })
    assert.equal(entry.durationPlayed, 42)

    const history = await getUserListeningHistory(ownerId)
    assert.equal(history.length, 1)
    assert.equal(history[0].song._id.toString(), songId)
  })
})
