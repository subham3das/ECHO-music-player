import crypto from 'node:crypto'
import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { configureCloudinary } from '../config/cloudinary.js'
import { ApiError } from '../utils/ApiError.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_UPLOADS_ROOT = path.resolve(__dirname, '../uploads')

const ALLOWED_EXTENSIONS = new Set(['.mp3', '.wav', '.flac', '.m4a'])
const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp'])
const COVER_MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
}

function getUploadsRoot() {
  return path.resolve(process.env.LOCAL_UPLOADS_DIR || DEFAULT_UPLOADS_ROOT)
}

function resolveSafePath(storedKey) {
  if (!storedKey || typeof storedKey !== 'string') {
    throw new ApiError(400, 'Invalid file reference', 'INVALID_FILE_KEY')
  }

  const safeName = path.basename(storedKey)
  if (safeName !== storedKey || safeName.includes('..')) {
    throw new ApiError(400, 'Invalid file path', 'INVALID_FILE_PATH')
  }

  const root = getUploadsRoot()
  const resolved = path.resolve(root, safeName)
  if (!resolved.startsWith(`${root}${path.sep}`)) {
    throw new ApiError(400, 'Invalid file path', 'INVALID_FILE_PATH')
  }

  return { root, resolved, safeName }
}

export async function uploadFile({ buffer, originalname }) {
  if (!buffer) {
    throw new ApiError(400, 'Audio file buffer is required', 'MISSING_FILE')
  }

  const ext = path.extname(originalname || '').toLowerCase()
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new ApiError(400, 'Unsupported audio format. Allowed: mp3, wav, flac, m4a', 'INVALID_FILE_TYPE')
  }

  const key = `${crypto.randomUUID()}${ext}`
  const { root, resolved } = resolveSafePath(key)

  await fs.mkdir(root, { recursive: true })
  await fs.writeFile(resolved, buffer)

  return {
    key,
    filePath: resolved,
    size: buffer.length,
  }
}

export async function deleteFile(storedKey) {
  const { resolved } = resolveSafePath(storedKey)
  try {
    await fs.unlink(resolved)
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error
    }
  }
}

export async function getFilePath(storedKey) {
  const { resolved } = resolveSafePath(storedKey)
  try {
    const stat = await fs.stat(resolved)
    if (!stat.isFile()) {
      throw new ApiError(404, 'Audio file not found', 'FILE_NOT_FOUND')
    }
    return { filePath: resolved, size: stat.size }
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (error.code === 'ENOENT') {
      throw new ApiError(404, 'Audio file not found', 'FILE_NOT_FOUND')
    }
    throw error
  }
}

export function createFileStream(filePath, options) {
  return createReadStream(filePath, options)
}

export async function uploadCoverArtwork({
  buffer,
  originalname = '',
  mimetype = 'image/jpeg',
  publicBaseUrl = '',
  cloudinaryClient,
}) {
  if (!buffer || buffer.length === 0) {
    throw new ApiError(400, 'Cover image buffer is required', 'MISSING_COVER_FILE')
  }

  const rawExt = path.extname(originalname).toLowerCase()
  const ext = ALLOWED_IMAGE_EXTENSIONS.has(rawExt) ? rawExt : COVER_MIME_EXT[mimetype] || ''
  if (!ext) {
    throw new ApiError(
      400,
      'Unsupported cover format. Allowed formats: jpg, jpeg, png, webp',
      'INVALID_COVER_TYPE',
    )
  }

  const configured = cloudinaryClient
    ? { cloudinary: cloudinaryClient, isConfigured: true }
    : configureCloudinary()

  if (configured.isConfigured) {
    const dataUri = `data:${mimetype || 'image/jpeg'};base64,${buffer.toString('base64')}`
    const uploaded = await configured.cloudinary.uploader.upload(dataUri, {
      folder: 'echo/covers',
      resource_type: 'image',
    })
    return {
      url: uploaded.secure_url || uploaded.url,
      provider: 'cloudinary',
    }
  }

  const key = `cover-${crypto.randomUUID()}${ext}`
  const { root, resolved } = resolveSafePath(key)
  await fs.mkdir(root, { recursive: true })
  await fs.writeFile(resolved, buffer)

  const prefix = publicBaseUrl ? `${publicBaseUrl.replace(/\/$/, '')}` : ''
  return {
    key,
    url: `${prefix}/api/songs/covers/${key}`,
    provider: 'local',
  }
}

export async function deleteCoverArtwork(coverImage, cloudinaryClient) {
  if (!coverImage || typeof coverImage !== 'string') return

  const localMarker = '/api/songs/covers/'
  const markerIndex = coverImage.indexOf(localMarker)
  if (markerIndex !== -1) {
    const key = coverImage.slice(markerIndex + localMarker.length).split('?')[0]
    if (key.startsWith('cover-')) {
      await deleteFile(key)
    }
    return
  }

  if (coverImage.includes('cloudinary.com') && coverImage.includes('/echo/covers/')) {
    const configured = cloudinaryClient
      ? { cloudinary: cloudinaryClient, isConfigured: true }
      : configureCloudinary()
    if (!configured.isConfigured) return
    const match = /\/(echo\/covers\/[^./?]+)/.exec(coverImage)
    if (match?.[1]) {
      await configured.cloudinary.uploader.destroy(match[1]).catch(() => {})
    }
  }
}

export async function getCoverFilePath(key) {
  if (!key || !key.startsWith('cover-')) {
    throw new ApiError(404, 'Cover artwork not found', 'COVER_NOT_FOUND')
  }
  return getFilePath(key)
}
