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
import { Song } from '../src/models/Song.js'
import { getFilePath } from '../src/services/storageService.js'
import { generateStreamToken } from '../src/utils/generateToken.js'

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

describe('Echo Song & Audio Management System', () => {
  let mongoServer
  let httpServer
  let baseUrl
  let tempUploadsDir
  let ownerToken
  let otherToken
  let uploadedSongId
  let wavBuffer

  before(async () => {
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'echo-uploads-'))
    process.env.LOCAL_UPLOADS_DIR = tempUploadsDir

    wavBuffer = await fs.readFile(FIXTURE_WAV_PATH)

    mongoServer = await MongoMemoryServer.create()
    process.env.MONGODB_URI = mongoServer.getUri()
    process.env.JWT_SECRET = 'test-echo-song-secret'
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
      name: 'Song Owner',
      email: 'owner@echo.app',
      password: 'password123',
    })
    ownerToken = owner.token

    const other = await registerUser(baseUrl, {
      name: 'Other Listener',
      email: 'other@echo.app',
      password: 'password123',
    })
    otherToken = other.token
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

  it('rejects unsupported file types on upload', async () => {
    const form = new FormData()
    form.append('audio', new Blob(['plain text'], { type: 'text/plain' }), 'notes.txt')

    const res = await fetch(`${baseUrl}/songs/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: form,
    })
    const body = await res.json()
    assert.equal(res.status, 400)
    assert.equal(body.success, false)
  })

  it('prevents directory traversal in storageService', async () => {
    await assert.rejects(
      () => getFilePath('../outside.wav'),
      (err) => err.statusCode === 400,
    )
  })

  it('uploads audio file, extracts metadata, and saves Song document', async () => {
    const form = new FormData()
    form.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), 'midnight_echo_demo.wav')

    const res = await fetch(`${baseUrl}/songs/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: form,
    })
    const body = await res.json()

    assert.equal(res.status, 201)
    assert.equal(body.success, true)
    assert.equal(body.data.song.title, 'Midnight Echo Demo')
    assert.equal(body.data.song.artist, 'Unknown Artist')
    assert.equal(body.data.song.album, 'Unknown Album')
    assert.equal(body.data.song.duration, 1)
    assert.equal(body.data.song.fileSize, wavBuffer.length)
    assert.ok(body.data.song.audioFile.endsWith('.wav'))

    uploadedSongId = body.data.song._id
  })

  it('lists owner songs with search, artist filter, and pagination', async () => {
    const form = new FormData()
    form.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), 'solar_wave.wav')
    form.append('title', 'Solar Wave')
    form.append('artist', 'Echo Artist')

    const uploadRes = await fetch(`${baseUrl}/songs/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: form,
    })
    assert.equal(uploadRes.status, 201)

    const listRes = await fetch(`${baseUrl}/songs?search=Solar&artist=Echo&page=1&limit=5`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const listBody = await listRes.json()
    assert.equal(listRes.status, 200)
    assert.equal(listBody.data.songs.length, 1)
    assert.equal(listBody.data.songs[0].title, 'Solar Wave')
    assert.equal(listBody.data.pagination.total, 1)

    const otherListRes = await fetch(`${baseUrl}/songs`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    const otherListBody = await otherListRes.json()
    assert.equal(otherListRes.status, 200)
    assert.equal(otherListBody.data.songs.length, 0)
  })

  it('gets a single song for owner and blocks non-owner', async () => {
    const ownerRes = await fetch(`${baseUrl}/songs/${uploadedSongId}`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const ownerBody = await ownerRes.json()
    assert.equal(ownerRes.status, 200)
    assert.equal(ownerBody.data.song._id, uploadedSongId)

    const otherRes = await fetch(`${baseUrl}/songs/${uploadedSongId}`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    assert.equal(otherRes.status, 403)
  })

  it('enforces stream authorization and supports HTTP Range requests', async () => {
    const unauthRes = await fetch(`${baseUrl}/songs/${uploadedSongId}/stream`)
    assert.equal(unauthRes.status, 401)

    const forbiddenRes = await fetch(`${baseUrl}/songs/${uploadedSongId}/stream`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    assert.equal(forbiddenRes.status, 403)

    const fullRes = await fetch(`${baseUrl}/songs/${uploadedSongId}/stream`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(fullRes.status, 200)
    assert.equal(fullRes.headers.get('accept-ranges'), 'bytes')
    const fullBytes = Buffer.from(await fullRes.arrayBuffer())
    assert.equal(fullBytes.length, wavBuffer.length)

    const rangeRes = await fetch(`${baseUrl}/songs/${uploadedSongId}/stream`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        Range: 'bytes=0-15',
      },
    })
    assert.equal(rangeRes.status, 206)
    assert.equal(rangeRes.headers.get('content-range'), `bytes 0-15/${wavBuffer.length}`)
    assert.equal(rangeRes.headers.get('accept-ranges'), 'bytes')
    const partialBytes = Buffer.from(await rangeRes.arrayBuffer())
    assert.equal(partialBytes.length, 16)
    assert.equal(partialBytes.subarray(0, 4).toString('ascii'), 'RIFF')

    // Stream token endpoint enforces auth + ownership and issues short-lived stream URL
    const unauthTokenRes = await fetch(`${baseUrl}/songs/${uploadedSongId}/stream-token`)
    assert.equal(unauthTokenRes.status, 401)

    const forbiddenTokenRes = await fetch(`${baseUrl}/songs/${uploadedSongId}/stream-token`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    assert.equal(forbiddenTokenRes.status, 403)

    const tokenRes = await fetch(`${baseUrl}/songs/${uploadedSongId}/stream-token`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(tokenRes.status, 200)
    const tokenBody = await tokenRes.json()
    const signedStreamUrl = tokenBody.data.streamUrl
    assert.ok(signedStreamUrl.includes(`/api/songs/${uploadedSongId}/stream?token=`))

    // Valid temporary stream token streams full and 206 Partial Content without Authorization header
    const signedFullRes = await fetch(signedStreamUrl)
    assert.equal(signedFullRes.status, 200)
    assert.equal((await signedFullRes.arrayBuffer()).byteLength, wavBuffer.length)

    const signedRangeRes = await fetch(signedStreamUrl, {
      headers: { Range: 'bytes=0-15' },
    })
    assert.equal(signedRangeRes.status, 206)
    assert.equal(signedRangeRes.headers.get('content-range'), `bytes 0-15/${wavBuffer.length}`)
    assert.equal(Buffer.from(await signedRangeRes.arrayBuffer()).subarray(0, 4).toString('ascii'), 'RIFF')

    // Expired temporary stream token returns 401
    const ownerSong = await Song.findById(uploadedSongId)
    const expiredToken = generateStreamToken(
      { userId: ownerSong.uploadedBy.toString(), songId: uploadedSongId },
      { expiresIn: '-1s' },
    )
    const expiredRes = await fetch(
      `${baseUrl}/songs/${uploadedSongId}/stream?token=${encodeURIComponent(expiredToken)}`,
    )
    assert.equal(expiredRes.status, 401)

    // Stream token scoped to another song returns 401
    const mismatchedToken = generateStreamToken({
      userId: ownerSong.uploadedBy.toString(),
      songId: '000000000000000000000000',
    })
    const mismatchRes = await fetch(
      `${baseUrl}/songs/${uploadedSongId}/stream?token=${encodeURIComponent(mismatchedToken)}`,
    )
    assert.equal(mismatchRes.status, 401)
  })

  it('deletes DB record and audio file only for owner', async () => {
    const forbiddenDel = await fetch(`${baseUrl}/songs/${uploadedSongId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    assert.equal(forbiddenDel.status, 403)

    const delRes = await fetch(`${baseUrl}/songs/${uploadedSongId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const delBody = await delRes.json()
    assert.equal(delRes.status, 200)
    assert.equal(delBody.success, true)

    const afterGet = await fetch(`${baseUrl}/songs/${uploadedSongId}`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(afterGet.status, 404)

    const afterStream = await fetch(`${baseUrl}/songs/${uploadedSongId}/stream`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(afterStream.status, 404)
  })
})
