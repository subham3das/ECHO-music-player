import crypto from 'node:crypto'
import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ApiError } from '../utils/ApiError.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_UPLOADS_ROOT = path.resolve(__dirname, '../../uploads')

const ALLOWED_EXTENSIONS = new Set(['.mp3', '.wav', '.flac', '.m4a'])
const AUDIO_MIME_EXT = {
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/m4a': '.m4a',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/flac': '.flac',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
}
const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp'])
const COVER_MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
}

export function getUploadsRoot() {
  return path.resolve(process.env.LOCAL_UPLOADS_DIR || DEFAULT_UPLOADS_ROOT)
}

export function getAudioDir() {
  return path.join(getUploadsRoot(), 'audio')
}

export function getCoversDir() {
  return path.join(getUploadsRoot(), 'covers')
}

function resolveSafePath(storedKey) {
  if (!storedKey || typeof storedKey !== 'string') {
    throw new ApiError(400, 'Invalid file reference', 'INVALID_FILE_KEY')
  }

  const normalized = storedKey.replace(/^\/+/, '')
  if (normalized.includes('..') || normalized.includes('\\')) {
    throw new ApiError(400, 'Invalid file path', 'INVALID_FILE_PATH')
  }

  const match = /^uploads\/(audio|covers)\/([^/]+)$/.exec(normalized)
  if (!match) {
    throw new ApiError(400, 'Invalid file path', 'INVALID_FILE_PATH')
  }

  const [, subdir, filename] = match
  if (path.basename(filename) !== filename) {
    throw new ApiError(400, 'Invalid file path', 'INVALID_FILE_PATH')
  }

  const root = getUploadsRoot()
  const resolved = path.resolve(root, subdir, filename)
  if (!resolved.startsWith(`${root}${path.sep}`)) {
    throw new ApiError(400, 'Invalid file path', 'INVALID_FILE_PATH')
  }

  return { root, resolved, relativeKey: `uploads/${subdir}/${filename}` }
}

export async function uploadFile({ buffer, filePath: diskPath, filename, originalname }) {
  if (diskPath) {
    const stat = await fs.stat(diskPath)
    const name = filename || path.basename(diskPath)
    return {
      key: `uploads/audio/${name}`,
      filePath: diskPath,
      size: stat.size,
    }
  }

  if (!buffer) {
    throw new ApiError(400, 'Audio file buffer is required', 'MISSING_FILE')
  }

  const ext = path.extname(originalname || '').toLowerCase()
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new ApiError(400, 'Unsupported audio format. Allowed: mp3, wav, flac, m4a', 'INVALID_FILE_TYPE')
  }

  const name = `${crypto.randomUUID()}${ext}`
  const key = `uploads/audio/${name}`
  const { resolved } = resolveSafePath(key)

  await fs.mkdir(path.dirname(resolved), { recursive: true })
  await fs.writeFile(resolved, buffer)

  return {
    key,
    filePath: resolved,
    size: buffer.length,
  }
}

export async function saveAudioFromStreamWriter({ writeToFile, mimeType = 'audio/mp4' }) {
  const normalizedMime = String(mimeType || '').split(';')[0].trim().toLowerCase()
  const ext = AUDIO_MIME_EXT[normalizedMime] || '.m4a'
  const name = `${crypto.randomUUID()}${ext}`
  const key = `uploads/audio/${name}`
  const { resolved } = resolveSafePath(key)
  const tempPath = `${resolved}.part`

  try {
    await fs.mkdir(path.dirname(resolved), { recursive: true })
    await writeToFile(tempPath)
    await fs.rename(tempPath, resolved)
    const stat = await fs.stat(resolved)
    if (!stat.size) {
      throw new ApiError(502, 'Downloaded YouTube audio file was empty', 'YOUTUBE_DOWNLOAD_EMPTY')
    }
    return {
      key,
      filePath: resolved,
      size: stat.size,
    }
  } catch (error) {
    await fs.unlink(tempPath).catch(() => {})
    await fs.unlink(resolved).catch(() => {})
    if (error instanceof ApiError) throw error
    throw new ApiError(
      500,
      `Failed to store downloaded audio: ${error?.message || 'storage error'}`,
      'STORAGE_ERROR',
    )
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
  filePath: diskPath,
  filename,
  originalname = '',
  mimetype = 'image/jpeg',
}) {
  if (diskPath) {
    const name = filename || path.basename(diskPath)
    const key = `uploads/covers/${name}`
    return { key, url: key, filePath: diskPath }
  }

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

  const name = `${crypto.randomUUID()}${ext}`
  const key = `uploads/covers/${name}`
  const { resolved } = resolveSafePath(key)
  await fs.mkdir(path.dirname(resolved), { recursive: true })
  await fs.writeFile(resolved, buffer)

  return {
    key,
    url: key,
    filePath: resolved,
  }
}

export async function deleteCoverArtwork(coverImage) {
  if (!coverImage || typeof coverImage !== 'string') return
  if (coverImage.startsWith('data:') || /^https?:\/\//i.test(coverImage)) {
    const marker = '/uploads/covers/'
    const idx = coverImage.indexOf(marker)
    if (idx === -1) return
    const file = coverImage.slice(idx + marker.length).split('?')[0]
    await deleteFile(`uploads/covers/${file}`)
    return
  }

  const normalized = coverImage.replace(/^\/+/, '').split('?')[0]
  if (normalized.startsWith('uploads/covers/')) {
    await deleteFile(normalized)
  }
}

export async function getCoverFilePath(key) {
  const safeName = path.basename(String(key || ''))
  if (!safeName || String(key).includes('..')) {
    throw new ApiError(404, 'Cover artwork not found', 'COVER_NOT_FOUND')
  }
  return getFilePath(`uploads/covers/${safeName}`)
}
