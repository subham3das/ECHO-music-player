import assert from 'node:assert/strict'
import https from 'node:https'
import { EventEmitter } from 'node:events'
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
import {
  cleanMediaTitle,
  extractAudioMetadata,
  extractYoutubeMetadata,
  normalizeMetadata,
  parseFilenameMetadata,
} from '../src/services/metadataService.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const FIXTURE_WAV_PATH = path.resolve(__dirname, 'fixtures/sample.wav')

function buildId3v2TextFrame(frameId, text) {
  const payload = Buffer.concat([Buffer.from([0x03]), Buffer.from(text, 'utf8')])
  const header = Buffer.alloc(10)
  header.write(frameId, 0, 4, 'ascii')
  header.writeUInt32BE(payload.length, 4)
  return Buffer.concat([header, payload])
}

function buildId3v2ApicFrame(mimeType, imageBytes) {
  const payload = Buffer.concat([
    Buffer.from([0x00]),
    Buffer.from(mimeType, 'ascii'),
    Buffer.from([0x00, 0x03, 0x00]),
    imageBytes,
  ])
  const header = Buffer.alloc(10)
  header.write('APIC', 0, 4, 'ascii')
  header.writeUInt32BE(payload.length, 4)
  return Buffer.concat([header, payload])
}

function encodeSynchsafe(num) {
  return Buffer.from([
    (num >> 21) & 0x7f,
    (num >> 14) & 0x7f,
    (num >> 7) & 0x7f,
    num & 0x7f,
  ])
}

function createSyntheticTaggedMp3Buffer({
  title,
  artist,
  album,
  genre,
  year,
  imageBytes,
}) {
  const frames = [
    buildId3v2TextFrame('TIT2', title),
    buildId3v2TextFrame('TPE1', artist),
    buildId3v2TextFrame('TALB', album),
    buildId3v2TextFrame('TCON', genre),
    buildId3v2TextFrame('TYER', String(year)),
    buildId3v2ApicFrame('image/jpeg', imageBytes),
  ]
  const framesBuf = Buffer.concat(frames)
  const tagHeader = Buffer.concat([
    Buffer.from('ID3', 'ascii'),
    Buffer.from([0x03, 0x00, 0x00]),
    encodeSynchsafe(framesBuf.length),
  ])
  // Minimal MPEG1 Layer3 silent frame padding so parseBuffer recognizes audio/mpeg
  const dummyMp3Frame = Buffer.from([0xff, 0xfb, 0x90, 0x00, ...new Array(413).fill(0)])
  return Buffer.concat([tagHeader, framesBuf, dummyMp3Frame])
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

describe('Echo Unified Metadata System & Duplicate Protection', () => {
  let mongoServer
  let httpServer
  let baseUrl
  let tempUploadsDir
  let ownerToken
  let otherToken
  let wavBuffer
  let originalHttpsRequest

  before(async () => {
    originalHttpsRequest = https.request
    wavBuffer = await fs.readFile(FIXTURE_WAV_PATH)
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'echo-meta-uploads-'))
    process.env.LOCAL_UPLOADS_DIR = tempUploadsDir

    mongoServer = await MongoMemoryServer.create()
    process.env.MONGODB_URI = mongoServer.getUri()
    process.env.JWT_SECRET = 'test-echo-metadata-secret'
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
      name: 'Metadata Owner',
      email: 'meta-owner@echo.app',
      password: 'password123',
    })
    ownerToken = owner.token

    const other = await registerUser(baseUrl, {
      name: 'Metadata Other',
      email: 'meta-other@echo.app',
      password: 'password123',
    })
    otherToken = other.token
  })

  after(async () => {
    https.request = originalHttpsRequest
    await new Promise((resolve) => httpServer.close(resolve))
    await disconnectDatabase()
    await mongoServer.stop()
    await fs.rm(tempUploadsDir, { recursive: true, force: true })
  })

  it('cleans noisy media titles and parses filename intelligence accurately', () => {
    const cleaned = cleanMediaTitle('Arijit Singh - Kesariya (Official Video) | Brahmastra')
    assert.equal(cleaned.title, 'Kesariya')
    assert.equal(cleaned.artist, 'Arijit Singh')
    assert.equal(cleaned.album, 'Brahmastra')

    const splitCleaned = cleanMediaTitle('Arijit Singh - Chaleya (Official Audio) [4K] HD')
    assert.equal(splitCleaned.artist, 'Arijit Singh')
    assert.equal(splitCleaned.title, 'Chaleya')

    const ytSongDashArtist = cleanMediaTitle('Tu Keh De Toh - Anuv Jain (Official Video)', {
      channelHint: 'Anuv Jain',
      sourceType: 'youtube',
    })
    assert.equal(ytSongDashArtist.title, 'Tu Keh De Toh')
    assert.equal(ytSongDashArtist.artist, 'Anuv Jain')

    const ytArtistDashSong = cleanMediaTitle('Anuv Jain - Tu Keh De Toh (Official Visualizer) [4K]', {
      channelHint: 'Anuv Jain',
      sourceType: 'youtube',
    })
    assert.equal(ytArtistDashSong.title, 'Tu Keh De Toh')
    assert.equal(ytArtistDashSong.artist, 'Anuv Jain')

    const ytPipe = cleanMediaTitle('Tu Keh De Toh | Anuv Jain (Lyrics)', {
      sourceType: 'youtube',
    })
    assert.equal(ytPipe.title, 'Tu Keh De Toh')
    assert.equal(ytPipe.artist, 'Anuv Jain')

    const ytBy = cleanMediaTitle('Tu Keh De Toh by Anuv Jain (Audio)', {
      sourceType: 'youtube',
    })
    assert.equal(ytBy.title, 'Tu Keh De Toh')
    assert.equal(ytBy.artist, 'Anuv Jain')

    const artistDashFile = parseFilenameMetadata('Arijit Singh - Tum Hi Ho.mp3')
    assert.equal(artistDashFile.artist, 'Arijit Singh')
    assert.equal(artistDashFile.title, 'Tum Hi Ho')

    const snakeFile = parseFilenameMetadata('tum_hi_ho.mp3')
    assert.equal(snakeFile.title, 'Tum Hi Ho')
    assert.equal(snakeFile.artist, 'Unknown Artist')

    const randomFile = parseFilenameMetadata('random_filename.mp3')
    assert.equal(randomFile.title, 'Random Filename')
    assert.equal(randomFile.artist, 'Unknown Artist')

    const normalized = normalizeMetadata({ title: '', artist: '', album: '', duration: -5 })
    assert.equal(normalized.title, 'Untitled Track')
    assert.equal(normalized.artist, 'Unknown Artist')
    assert.equal(normalized.album, 'Unknown Album')
    assert.equal(normalized.duration, 0)
    assert.ok(normalized.coverImage.startsWith('data:image/svg+xml;base64,'))
  })

  it('extracts embedded ID3 tags and artwork when uploading song_with_metadata.mp3', async () => {
    const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
    const mp3Buffer = createSyntheticTaggedMp3Buffer({
      title: 'Midnight Sky (Official Audio)',
      artist: 'Neha Kakkar',
      album: 'Echo Acoustic',
      genre: 'Indie Pop',
      year: 2025,
      imageBytes: fakeJpeg,
    })

    const unitMeta = await extractAudioMetadata(mp3Buffer, {
      originalname: 'song_with_metadata.mp3',
      mimetype: 'audio/mpeg',
    })
    assert.equal(unitMeta.title, 'Midnight Sky')
    assert.equal(unitMeta.artist, 'Neha Kakkar')
    assert.equal(unitMeta.album, 'Echo Acoustic')
    assert.equal(unitMeta.year, 2025)
    assert.ok(unitMeta.coverImage.startsWith('data:image/jpeg;base64,'))

    const form = new FormData()
    form.append('audio', new Blob([mp3Buffer], { type: 'audio/mpeg' }), 'song_with_metadata.mp3')

    const uploadRes = await fetch(`${baseUrl}/songs/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: form,
    })
    const uploadBody = await uploadRes.json()
    assert.equal(uploadRes.status, 201)
    assert.equal(uploadBody.data.song.title, 'Midnight Sky')
    assert.equal(uploadBody.data.song.artist, 'Neha Kakkar')
    assert.equal(uploadBody.data.song.album, 'Echo Acoustic')
    assert.equal(uploadBody.data.song.genre, 'Indie Pop')
    assert.equal(uploadBody.data.song.year, 2025)
    assert.ok(uploadBody.data.song.coverImage.startsWith('data:image/jpeg;base64,'))
  })

  it('uses filename intelligence and SVG fallback artwork for untagged uploads and blocks duplicates per user', async () => {
    const form = new FormData()
    form.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), 'random_filename.mp3')

    const res = await fetch(`${baseUrl}/songs/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: form,
    })
    const body = await res.json()
    assert.equal(res.status, 201)
    assert.equal(body.data.song.title, 'Random Filename')
    assert.equal(body.data.song.artist, 'Unknown Artist')
    assert.ok(body.data.song.coverImage.startsWith('data:image/svg+xml;base64,'))

    // Uploading duplicate (same user + title + artist) must be rejected cleanly with 409
    const dupForm = new FormData()
    dupForm.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), 'random_filename.mp3')
    const dupRes = await fetch(`${baseUrl}/songs/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: dupForm,
    })
    assert.equal(dupRes.status, 409)

    const countBeforeOther = await Song.countDocuments({ title: 'Random Filename' })
    assert.equal(countBeforeOther, 1)

    // Different user CAN upload the same song
    const otherForm = new FormData()
    otherForm.append('audio', new Blob([wavBuffer], { type: 'audio/wav' }), 'random_filename.mp3')
    const otherRes = await fetch(`${baseUrl}/songs/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${otherToken}` },
      body: otherForm,
    })
    assert.equal(otherRes.status, 201)
  })

  it('normalizes YouTube single, YouTube playlist, and unified /api/library metadata', async () => {
    const ytDirect = extractYoutubeMetadata({
      youtubeId: 'abc12345678',
      title: 'Tu Keh De Toh - Anuv Jain (Official Video)',
      channel: 'Anuv Jain',
      duration: 268,
    })
    assert.equal(ytDirect.title, 'Tu Keh De Toh')
    assert.equal(ytDirect.artist, 'Anuv Jain')
    assert.ok(ytDirect.coverImage.includes('abc12345678'))

    // Do not overwrite already-correct explicit metadata
    const ytExplicit = extractYoutubeMetadata({
      youtubeId: 'xyz12345678',
      title: 'Tu Keh De Toh',
      artist: 'Anuv Jain',
      channel: 'Amazon miniTV',
      album: 'Echo Singles',
      duration: 172,
    })
    assert.equal(ytExplicit.title, 'Tu Keh De Toh')
    assert.equal(ytExplicit.artist, 'Anuv Jain')
    assert.equal(ytExplicit.album, 'Echo Singles')

    const ytRes = await fetch(`${baseUrl}/youtube`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        url: 'https://youtu.be/dQw4w9WgXcQ',
        title: 'Tu Keh De Toh | Anuv Jain (Lyrics)',
        channel: 'Anuv Jain',
        duration: 172,
      }),
    })
    const ytBody = await ytRes.json()
    assert.equal(ytRes.status, 201)
    assert.equal(ytBody.data.track.title, 'Tu Keh De Toh')
    assert.equal(ytBody.data.track.artist, 'Anuv Jain')
    assert.ok(ytBody.data.track.coverImage.includes('dQw4w9WgXcQ'))

    https.request = createFakeHttpsRequest({
      metadata: {
        playlistMetadataRenderer: { title: 'Bollywood Gold' },
      },
      contents: {
        twoColumnBrowseResultsRenderer: {
          items: [
            {
              lockupViewModel: {
                contentId: '5qap5aO4i9A',
                metadata: {
                  lockupMetadataViewModel: {
                    title: { content: 'Arijit Singh - Tum Hi Ho (Official Video) [HD]' },
                    metadata: {
                      contentMetadataViewModel: {
                        metadataRows: [{ metadataParts: [{ text: { content: 'Arijit Singh' } }] }],
                      },
                    },
                  },
                },
                contentImage: {
                  thumbnailBadgeViewModel: { text: '4:22' },
                  thumbnailViewModel: {
                    image: { sources: [{ url: 'https://i.ytimg.com/vi/5qap5aO4i9A/hqdefault.jpg' }] },
                  },
                },
              },
            },
          ],
        },
      },
    })

    const plRes = await fetch(`${baseUrl}/youtube`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        url: 'https://www.youtube.com/playlist?list=PL_META_TEST_1',
      }),
    })
    const plBody = await plRes.json()
    assert.equal(plRes.status, 201)
    assert.equal(plBody.data.addedCount, 1)
    assert.equal(plBody.data.tracks[0].title, 'Tum Hi Ho')
    assert.equal(plBody.data.tracks[0].artist, 'Arijit Singh')
    assert.equal(plBody.data.tracks[0].album, 'Bollywood Gold')
    assert.ok(plBody.data.tracks[0].coverImage.includes('5qap5aO4i9A'))

    const libRes = await fetch(`${baseUrl}/library`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const libBody = await libRes.json()
    assert.equal(libRes.status, 200)
    assert.ok(libBody.data.tracks.length >= 2)

    for (const item of libBody.data.tracks) {
      assert.ok(item.id)
      assert.equal(item.type, 'audio')
      assert.equal(item.sourceType, 'uploaded')
      assert.ok(item.title)
      assert.ok(item.artist)
      assert.ok(item.album)
      assert.ok(item.thumbnail)
      assert.equal(typeof item.duration, 'number')
    }

    const ytListRes = await fetch(`${baseUrl}/youtube`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    })
    const ytListBody = await ytListRes.json()
    assert.equal(ytListRes.status, 200)
    assert.equal(ytListBody.data.tracks.length, 2)

    for (const item of ytListBody.data.tracks) {
      assert.ok(item.id)
      assert.equal(item.type, 'youtube')
      assert.equal(item.sourceType, 'external')
      assert.equal(item.platform, 'youtube')
      assert.ok(item.sharedBy?.name)
      assert.equal(item.uploadedBy, null)
      assert.ok(item.title)
      assert.ok(item.artist)
      assert.ok(item.thumbnail)
      assert.equal(typeof item.duration, 'number')
    }
  })
})
