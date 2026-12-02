import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import multer from 'multer'
import { getAudioDir, getCoversDir } from '../services/storageService.js'
import { ApiError } from '../utils/ApiError.js'

const MAX_AUDIO_SIZE_BYTES = 100 * 1024 * 1024
const MAX_COVER_SIZE_BYTES = 5 * 1024 * 1024

const ALLOWED_AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.flac', '.m4a'])
const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/vnd.wave',
  'audio/flac',
  'audio/x-flac',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
])

const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp'])
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
])
const COVER_MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
}

function mediaFileFilter(_req, file, callback) {
  const ext = path.extname(file.originalname || '').toLowerCase()
  const mime = (file.mimetype || '').toLowerCase()

  if (file.fieldname === 'coverImage') {
    if (!ALLOWED_IMAGE_EXTENSIONS.has(ext) || !ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
      callback(
        new ApiError(
          400,
          'Unsupported cover image. Allowed formats: jpg, jpeg, png, webp',
          'INVALID_COVER_TYPE',
        ),
      )
      return
    }
    callback(null, true)
    return
  }

  if (!ALLOWED_AUDIO_EXTENSIONS.has(ext) || !ALLOWED_AUDIO_MIME_TYPES.has(mime)) {
    callback(
      new ApiError(
        400,
        'Unsupported audio file. Allowed formats: mp3, wav, flac, m4a',
        'INVALID_FILE_TYPE',
      ),
    )
    return
  }

  callback(null, true)
}

const localDiskStorage = multer.diskStorage({
  destination(_req, file, callback) {
    const targetDir = file.fieldname === 'coverImage' ? getCoversDir() : getAudioDir()
    fs.mkdirSync(targetDir, { recursive: true })
    callback(null, targetDir)
  },
  filename(_req, file, callback) {
    const rawExt = path.extname(file.originalname || '').toLowerCase()
    const ext =
      file.fieldname === 'coverImage'
        ? ALLOWED_IMAGE_EXTENSIONS.has(rawExt)
          ? rawExt
          : COVER_MIME_EXT[(file.mimetype || '').toLowerCase()] || '.jpg'
        : ALLOWED_AUDIO_EXTENSIONS.has(rawExt)
          ? rawExt
          : '.mp3'
    callback(null, `${crypto.randomUUID()}${ext}`)
  },
})

export function validateCoverSize(coverFile) {
  if (coverFile && coverFile.size > MAX_COVER_SIZE_BYTES) {
    throw new ApiError(400, 'Cover image exceeds the 5MB maximum size limit', 'COVER_TOO_LARGE')
  }
}

const memoryStorage = multer.memoryStorage()

export const uploadAudio = multer({
  storage: memoryStorage,
  limits: {
    fileSize: MAX_AUDIO_SIZE_BYTES,
    files: 2,
  },
  fileFilter: mediaFileFilter,
}).fields([
  { name: 'audio', maxCount: 1 },
  { name: 'coverImage', maxCount: 1 },
])

export const uploadCoverOnly = multer({
  storage: localDiskStorage,
  limits: {
    fileSize: MAX_COVER_SIZE_BYTES,
    files: 1,
  },
  fileFilter: mediaFileFilter,
}).single('coverImage')
