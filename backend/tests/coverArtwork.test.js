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

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const FIXTURE_WAV_PATH = path.resolve(__dirname, 'fixtures/sample.wav')

const TINY_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41,
  0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d,
  0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
])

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

describe('Echo Cover Artwork Upload, Edit & Local Disk Storage', () => {
  let mongoServer
  let httpServer
  let baseUrl
  let serverOrigin
  let tempUploadsDir
  let ownerToken
  let otherToken
  let wavBuffer

  before(async () => {
    wavBuffer = await fs.readFile(FIXTURE_WAV_PATH)
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'echo-cover-uploads-'))
    process.env.LOCAL_UPLOADS_DIR = tempUploadsDir

    mongoServer = await MongoMemoryServer.create()
    process.env.MONGODB_URI = mongoServer.getUri()
    process.env.JWT_SECRET = 'test-echo-cover-secret'
    process.env.JWT_EXPIRE = '1h'
    process.env.NODE_ENV = 'test'

    const env = validateEnv()
    await connectDatabase(env.mongoUri)

    const app = createApp()
    await new Promise((resolve) => {
      httpServer = app.listen(0, () => {
        const { port } = httpServer.address()
        serverOrigin = `http://127.0.0.1:${port}`
        baseUrl = `${serverOrigin}/api`
        resolve()
      })
    })

    const owner = await registerUser(baseUrl, {
      name: 'Cover Owner',
      email: 'cover-owner@echo.app',
      password: 'password123',
    })
    ownerToken = owner.token

    const other = await registerUser(baseUrl, {
      name: 'Cover Other',
      email: 'cover-other@echo.app',
      password: 'password123',
    })
    otherToken = other.token
  })

  after(async () => {
    await new Promise((resolve) => httpServer.close(resolve))
    await disconnectDatabase()
    await mongoServer.stop()
    await fs.rm(tempUploadsDir, { recursive: true, force: true })
  })

  it('uploads song without cover (default artwork), rejects bad covers, and uploads custom cover locally', async () => {
    const defaultForm = new FormData()
    defaultForm.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), 'skyline_dream.wav')
    const defaultRes = await fetch(`${baseUrl}/songs/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: defaultForm,
    })
    const defaultBody = await defaultRes.json()
    assert.equal(defaultRes.status, 201)
    assert.match(defaultBody.data.song.audioKey, /^songs\/[a-f0-9]+\/[0-9a-f-]+\.wav$/i)
    assert.equal(defaultBody.data.song.audioFile, '')
    assert.ok(defaultBody.data.song.coverImage.startsWith('data:image/svg+xml;base64,'))

    // Reject invalid cover format
    const badCoverForm = new FormData()
    badCoverForm.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), 'bad_cover_song.wav')
    badCoverForm.append('coverImage', new Blob(['not-an-image'], { type: 'image/gif' }), 'anim.gif')
    const badRes = await fetch(`${baseUrl}/songs/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: badCoverForm,
    })
    assert.equal(badRes.status, 400)

    // Upload song WITH custom PNG cover image
    const customForm = new FormData()
    customForm.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), 'ocean_breeze.wav')
    customForm.append('title', 'Ocean Breeze')
    customForm.append('artist', 'Echo Wave')
    customForm.append('coverImage', new Blob([TINY_PNG], { type: 'image/png' }), 'cover.png')

    const customRes = await fetch(`${baseUrl}/songs/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: customForm,
    })
    const customBody = await customRes.json()
    assert.equal(customRes.status, 201)
    const coverPath = customBody.data.song.coverImage
    assert.match(coverPath, /^uploads\/covers\/.+\.png$/)

    // Verify cover file is served over Express static middleware with proper image Content-Type
    const imgRes = await fetch(`${serverOrigin}/${coverPath}`)
    assert.equal(imgRes.status, 200)
    assert.equal(imgRes.headers.get('content-type'), 'image/png')
    const servedBytes = Buffer.from(await imgRes.arrayBuffer())
    assert.equal(servedBytes.equals(TINY_PNG), true)
  })

  it('edits metadata, replaces cover, removes cover back to default artwork, and enforces ownership on PATCH /api/songs/:id', async () => {
    const uploadForm = new FormData()
    uploadForm.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), 'editable_song.wav')
    uploadForm.append('title', 'Editable Song')
    const upRes = await fetch(`${baseUrl}/songs/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: uploadForm,
    })
    const songId = (await upRes.json()).data.song._id

    // Non-owner blocked from editing
    const forbiddenForm = new FormData()
    forbiddenForm.append('title', 'Hijacked')
    const forbiddenRes = await fetch(`${baseUrl}/songs/${songId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${otherToken}` },
      body: forbiddenForm,
    })
    assert.equal(forbiddenRes.status, 403)

    // Owner updates metadata + uploads custom WEBP cover
    const editForm = new FormData()
    editForm.append('title', 'Midnight Echoes')
    editForm.append('artist', 'Anuv Studio')
    editForm.append('album', 'Acoustic Nights')
    editForm.append('genre', 'Indie')
    editForm.append('year', '2025')
    editForm.append('coverImage', new Blob([TINY_PNG], { type: 'image/webp' }), 'cover.webp')

    const editRes = await fetch(`${baseUrl}/songs/${songId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: editForm,
    })
    const editBody = await editRes.json()
    assert.equal(editRes.status, 200)
    assert.equal(editBody.data.song.title, 'Midnight Echoes')
    assert.equal(editBody.data.song.artist, 'Anuv Studio')
    assert.equal(editBody.data.song.album, 'Acoustic Nights')
    assert.equal(editBody.data.song.genre, 'Indie')
    assert.equal(editBody.data.song.year, 2025)
    const firstCoverPath = editBody.data.song.coverImage
    assert.match(firstCoverPath, /^uploads\/covers\/.+\.webp$/)

    // Replace cover cleanly -> old file deleted from disk
    const replaceForm = new FormData()
    replaceForm.append('coverImage', new Blob([TINY_PNG], { type: 'image/jpeg' }), 'next-cover.jpg')
    const replaceRes = await fetch(`${baseUrl}/songs/${songId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: replaceForm,
    })
    const replaceBody = await replaceRes.json()
    assert.equal(replaceRes.status, 200)
    const secondCoverPath = replaceBody.data.song.coverImage
    assert.match(secondCoverPath, /^uploads\/covers\/.+\.jpg$/)
    assert.notEqual(secondCoverPath, firstCoverPath)
    const oldCoverRes = await fetch(`${serverOrigin}/${firstCoverPath}`)
    assert.equal(oldCoverRes.status, 404)

    // Remove cover -> deletes custom cover file and restores fallback Echo artwork
    const removeForm = new FormData()
    removeForm.append('removeCover', 'true')
    const removeRes = await fetch(`${baseUrl}/songs/${songId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: removeForm,
    })
    const removeBody = await removeRes.json()
    assert.equal(removeRes.status, 200)
    assert.ok(removeBody.data.song.coverImage.startsWith('data:image/svg+xml;base64,'))
    const deletedSecondRes = await fetch(`${serverOrigin}/${secondCoverPath}`)
    assert.equal(deletedSecondRes.status, 404)
  })
})
