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
    assert.equal(body.data.song.visibility, 'private')
    assert.equal(body.data.song.metadataQuality, 'needs_metadata')
    assert.equal(body.data.song.duration, 1)
    assert.equal(body.data.song.fileSize, wavBuffer.length)
    assert.match(body.data.song.audioKey, /^songs\/[a-f0-9]+\/[0-9a-f-]+\.wav$/i)
    assert.equal(body.data.song.audioFile, '')

    uploadedSongId = body.data.song._id
  })

  it('keeps legacy local audioFile songs streamable alongside B2 audioKey songs', async () => {
    const legacyDir = path.join(tempUploadsDir, 'audio')
    await fs.mkdir(legacyDir, { recursive: true })
    const legacyFileName = 'legacy-test.wav'
    await fs.writeFile(path.join(legacyDir, legacyFileName), wavBuffer)

    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const meBody = await meRes.json()
    const legacySong = await Song.create({
      title: 'Legacy Local Track',
      artist: 'Legacy Artist',
      audioFile: `uploads/audio/${legacyFileName}`,
      audioKey: '',
      duration: 1,
      fileSize: wavBuffer.length,
      mimeType: 'audio/wav',
      uploadedBy: meBody.data.user.id,
      visibility: 'global',
      sourceType: 'upload',
    })

    const fullRes = await fetch(`${baseUrl}/songs/${legacySong._id}/stream`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(fullRes.status, 200)
    assert.equal((await fullRes.arrayBuffer()).byteLength, wavBuffer.length)

    const rangeRes = await fetch(`${baseUrl}/songs/${legacySong._id}/stream`, {
      headers: { Authorization: `Bearer ${ownerToken}`, Range: 'bytes=0-15' },
    })
    assert.equal(rangeRes.status, 206)
    assert.equal(rangeRes.headers.get('content-range'), `bytes 0-15/${wavBuffer.length}`)

    await legacySong.deleteOne()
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

  it('exposes global uploaded songs for details, browse, library reference, leaderboard, and play tracking while protecting edits', async () => {
    const ownerRes = await fetch(`${baseUrl}/songs/${uploadedSongId}`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const ownerBody = await ownerRes.json()
    assert.equal(ownerRes.status, 200)
    assert.equal(ownerBody.data.song._id, uploadedSongId)
    assert.equal(ownerBody.data.song.uploadedBy.name, 'Song Owner')
    assert.equal(ownerBody.data.song.addedByCount, 1)
    assert.equal(ownerBody.data.song.inLibrary, true)

    // Incomplete metadata ('Unknown Artist') must stay out of Global Library until fixed
    const blockedGlobalRes = await fetch(`${baseUrl}/songs/browse`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    const blockedGlobalBody = await blockedGlobalRes.json()
    assert.equal(blockedGlobalRes.status, 200)
    assert.equal(blockedGlobalBody.data.recentlyUploaded.some((s) => s._id === uploadedSongId), false)

    const blockedDetailRes = await fetch(`${baseUrl}/songs/${uploadedSongId}`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    assert.equal(blockedDetailRes.status, 403)

    // Owner updates artist metadata -> promotes track into Global Library
    const promoteRes = await fetch(`${baseUrl}/songs/${uploadedSongId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ artist: 'Midnight Echo Artist' }),
    })
    const promoteBody = await promoteRes.json()
    assert.equal(promoteRes.status, 200)
    assert.equal(promoteBody.data.song.visibility, 'global')
    assert.equal(promoteBody.data.song.metadataQuality, 'approved')

    // Other authenticated user can view song details, browse globally, add to library, and play
    const otherRes = await fetch(`${baseUrl}/songs/${uploadedSongId}`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    const otherBody = await otherRes.json()
    assert.equal(otherRes.status, 200)
    assert.equal(otherBody.data.song.artist, 'Midnight Echo Artist')
    assert.equal(otherBody.data.song.uploadedBy.name, 'Song Owner')
    assert.equal(otherBody.data.song.inLibrary, false)

    const browseRes = await fetch(`${baseUrl}/songs/browse`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    const browseBody = await browseRes.json()
    assert.equal(browseRes.status, 200)
    assert.ok(browseBody.data.recentlyUploaded.some((s) => s._id === uploadedSongId))

    const addLibRes = await fetch(`${baseUrl}/library/${uploadedSongId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    const addLibBody = await addLibRes.json()
    assert.equal(addLibRes.status, 200)
    assert.equal(addLibBody.data.song.addedByCount, 2)
    assert.equal(addLibBody.data.song.inLibrary, true)

    const otherLibRes = await fetch(`${baseUrl}/library`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    const otherLibBody = await otherLibRes.json()
    assert.equal(otherLibRes.status, 200)
    assert.ok(otherLibBody.data.tracks.some((t) => t._id === uploadedSongId))

    const playRes = await fetch(`${baseUrl}/songs/${uploadedSongId}/play`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    const playBody = await playRes.json()
    assert.equal(playRes.status, 200)
    assert.equal(playBody.data.playCount, 1)

    const homeRes = await fetch(`${baseUrl}/songs/home`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    const homeBody = await homeRes.json()
    assert.equal(homeRes.status, 200)
    assert.ok(homeBody.data.recentlyPlayed.some((s) => s._id === uploadedSongId))
    assert.ok(homeBody.data.trending.some((s) => s._id === uploadedSongId))
    assert.ok(homeBody.data.newUploads.some((s) => s._id === uploadedSongId))
    assert.ok(homeBody.data.earlyContributors.some((c) => c.name === 'Song Owner'))
    assert.ok(homeBody.data.popular.some((s) => s._id === uploadedSongId))

    const lbRes = await fetch(`${baseUrl}/leaderboard`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    const lbBody = await lbRes.json()
    assert.equal(lbRes.status, 200)
    assert.equal(lbBody.data.uploaders[0].name, 'Song Owner')
    assert.equal(lbBody.data.uploaders[0].songsUploaded, 2)
    assert.equal(lbBody.data.uploaders[0].approvedUploads, 2)
    assert.ok(lbBody.data.uploaders[0].contributorScore > 0)
    assert.ok(lbBody.data.uploaders[0].badges.some((b) => b.id === 'founding_contributor'))
    assert.ok(lbBody.data.uploaders[0].badges.some((b) => b.id === 'early_echo_member'))

    const uploaderProfileRes = await fetch(
      `${baseUrl}/songs/uploaders/${lbBody.data.uploaders[0].userId}`,
      { headers: { Authorization: `Bearer ${otherToken}` } },
    )
    const uploaderProfileBody = await uploaderProfileRes.json()
    assert.equal(uploaderProfileRes.status, 200)
    assert.equal(uploaderProfileBody.data.user.name, 'Song Owner')
    assert.equal(uploaderProfileBody.data.stats.songsUploaded, 2)
    assert.equal(uploaderProfileBody.data.stats.approvedUploads, 2)
    assert.ok(uploaderProfileBody.data.stats.totalUploads >= 2)
    assert.ok(uploaderProfileBody.data.stats.contributorScore > 0)
    assert.ok(uploaderProfileBody.data.badges.some((b) => b.id === 'founding_contributor'))
    assert.equal(uploaderProfileBody.data.uploads.length, 2)

    // Removing from library only removes reference, keeping global song intact
    const remLibRes = await fetch(`${baseUrl}/library/${uploadedSongId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    assert.equal(remLibRes.status, 200)

    const afterRemDetails = await fetch(`${baseUrl}/songs/${uploadedSongId}`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    const afterRemBody = await afterRemDetails.json()
    assert.equal(afterRemDetails.status, 200)
    assert.equal(afterRemBody.data.song.inLibrary, false)
    assert.equal(afterRemBody.data.song.addedByCount, 1)
  })

  it('enforces stream authorization and supports HTTP Range requests', async () => {
    const unauthRes = await fetch(`${baseUrl}/songs/${uploadedSongId}/stream`)
    assert.equal(unauthRes.status, 401)

    // Other authenticated listener can stream global uploaded song
    const otherStreamRes = await fetch(`${baseUrl}/songs/${uploadedSongId}/stream`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    assert.equal(otherStreamRes.status, 200)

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

    // Stream token endpoint enforces auth and issues short-lived stream URL
    const unauthTokenRes = await fetch(`${baseUrl}/songs/${uploadedSongId}/stream-token`)
    assert.equal(unauthTokenRes.status, 401)

    const otherTokenRes = await fetch(`${baseUrl}/songs/${uploadedSongId}/stream-token`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    })
    assert.equal(otherTokenRes.status, 200)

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
