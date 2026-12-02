import crypto from 'node:crypto'
import path from 'node:path'
import { Readable } from 'node:stream'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { ApiError } from '../utils/ApiError.js'

const ALLOWED_AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.flac', '.m4a'])

let cachedClient = null
let cachedSignature = ''
let customClientForTest = null
const memoryStoreForTest = new Map()

function useInMemoryTestStore() {
  return (
    process.env.NODE_ENV === 'test' &&
    process.env.B2_ENABLE_IN_TEST !== 'true' &&
    !customClientForTest
  )
}

export function setB2ClientForTest(client) {
  customClientForTest = client || null
}

export function clearB2MemoryStoreForTest() {
  memoryStoreForTest.clear()
}

export function extractB2Region(endpoint = '') {
  if (process.env.B2_REGION?.trim()) {
    return process.env.B2_REGION.trim()
  }
  const match = /https?:\/\/s3\.([a-z0-9-]+)\.backblazeb2\.com/i.exec(String(endpoint || '').trim())
  return match?.[1] || 'us-east-005'
}

export function getB2Config() {
  const endpoint = process.env.B2_ENDPOINT?.trim() || ''
  const bucket = process.env.B2_BUCKET_NAME?.trim() || ''
  const keyId = process.env.B2_KEY_ID?.trim() || ''
  const applicationKey = process.env.B2_APPLICATION_KEY?.trim() || ''

  if (!endpoint || !bucket || !keyId || !applicationKey) {
    throw new ApiError(
      500,
      'Backblaze B2 storage is not configured (missing B2_ENDPOINT, B2_BUCKET_NAME, B2_KEY_ID, or B2_APPLICATION_KEY)',
      'B2_NOT_CONFIGURED',
    )
  }

  return {
    endpoint,
    bucket,
    region: extractB2Region(endpoint),
    keyId,
    applicationKey,
  }
}

export function getS3Client() {
  if (customClientForTest) {
    return customClientForTest
  }
  const { endpoint, region, keyId, applicationKey } = getB2Config()
  const sig = `${endpoint}|${region}|${keyId}|${applicationKey}`
  if (!cachedClient || cachedSignature !== sig) {
    cachedClient = new S3Client({
      endpoint,
      region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: keyId,
        secretAccessKey: applicationKey,
      },
    })
    cachedSignature = sig
  }
  return cachedClient
}

export function buildAudioKey(userId, originalname = '') {
  const rawExt = path.extname(originalname || '').toLowerCase()
  const ext = ALLOWED_AUDIO_EXTENSIONS.has(rawExt) ? rawExt : '.mp3'
  return `songs/${String(userId)}/${crypto.randomUUID()}${ext}`
}

function parseByteRangeForMemory(rangeHeader, totalSize) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader || '').trim())
  if (!match) return null

  const [, rawStart, rawEnd] = match
  let start = rawStart ? Number.parseInt(rawStart, 10) : 0
  let end = rawEnd ? Number.parseInt(rawEnd, 10) : totalSize - 1

  if (!rawStart && rawEnd) {
    const suffixLength = Number.parseInt(rawEnd, 10)
    start = Math.max(0, totalSize - suffixLength)
    end = totalSize - 1
  }

  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start < 0 || end >= totalSize) {
    return null
  }

  return { start, end }
}

export async function uploadFile(buffer, key, mimeType = 'audio/mpeg') {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new ApiError(400, 'Audio file buffer is required', 'MISSING_FILE')
  }
  if (!key || typeof key !== 'string') {
    throw new ApiError(400, 'Storage object key is required', 'INVALID_FILE_KEY')
  }

  if (useInMemoryTestStore()) {
    memoryStoreForTest.set(key, {
      buffer: Buffer.from(buffer),
      mimeType: mimeType || 'audio/mpeg',
    })
    return {
      key,
      size: buffer.length,
      mimeType: mimeType || 'audio/mpeg',
    }
  }

  const { bucket } = getB2Config()
  const client = getS3Client()

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: buffer,
        ContentType: mimeType || 'audio/mpeg',
        ContentLength: buffer.length,
      }),
    )

    return {
      key,
      size: buffer.length,
      mimeType: mimeType || 'audio/mpeg',
    }
  } catch (error) {
    throw new ApiError(
      502,
      `Failed to upload audio to Backblaze B2: ${error?.message || 'B2 error'}`,
      'B2_UPLOAD_FAILED',
    )
  }
}

export async function deleteFile(key) {
  if (!key || typeof key !== 'string') return

  if (useInMemoryTestStore()) {
    memoryStoreForTest.delete(key)
    return
  }

  const { bucket } = getB2Config()
  const client = getS3Client()

  try {
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    )
  } catch (error) {
    const status = error?.$metadata?.httpStatusCode
    if (status === 404 || error?.name === 'NoSuchKey' || error?.name === 'NotFound') {
      return
    }
    throw new ApiError(
      502,
      `Failed to delete audio from Backblaze B2: ${error?.message || 'B2 error'}`,
      'B2_DELETE_FAILED',
    )
  }
}

export async function getFileStream(key, range) {
  if (!key || typeof key !== 'string') {
    throw new ApiError(400, 'Invalid audio storage key', 'INVALID_FILE_KEY')
  }

  if (useInMemoryTestStore()) {
    const entry = memoryStoreForTest.get(key)
    if (!entry) {
      throw new ApiError(404, 'Audio file not found in Backblaze B2', 'FILE_NOT_FOUND')
    }
    const totalSize = entry.buffer.length
    if (range) {
      const parsed = parseByteRangeForMemory(range, totalSize)
      if (!parsed) {
        const err = new ApiError(416, 'Requested range not satisfiable', 'INVALID_RANGE')
        err.totalSize = totalSize
        throw err
      }
      const { start, end } = parsed
      const slice = entry.buffer.subarray(start, end + 1)
      return {
        stream: Readable.from(slice),
        statusCode: 206,
        contentLength: slice.length,
        contentRange: `bytes ${start}-${end}/${totalSize}`,
        contentType: entry.mimeType || 'audio/mpeg',
      }
    }
    return {
      stream: Readable.from(entry.buffer),
      statusCode: 200,
      contentLength: totalSize,
      contentRange: null,
      contentType: entry.mimeType || 'audio/mpeg',
    }
  }

  const { bucket } = getB2Config()
  const client = getS3Client()

  try {
    const response = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ...(range ? { Range: range } : {}),
      }),
    )

    const isPartial = Boolean(
      range && (response.ContentRange || response.$metadata?.httpStatusCode === 206),
    )

    return {
      stream: response.Body,
      statusCode: isPartial ? 206 : 200,
      contentLength:
        typeof response.ContentLength === 'number' ? response.ContentLength : undefined,
      contentRange: response.ContentRange || null,
      contentType: response.ContentType || 'audio/mpeg',
    }
  } catch (error) {
    const status = error?.$metadata?.httpStatusCode
    if (status === 404 || error?.name === 'NoSuchKey' || error?.name === 'NotFound') {
      throw new ApiError(404, 'Audio file not found in Backblaze B2', 'FILE_NOT_FOUND')
    }
    if (status === 416 || error?.name === 'InvalidRange') {
      throw new ApiError(416, 'Requested range not satisfiable', 'INVALID_RANGE')
    }
    throw new ApiError(
      502,
      `Failed to stream audio from Backblaze B2: ${error?.message || 'B2 error'}`,
      'B2_STREAM_FAILED',
    )
  }
}
