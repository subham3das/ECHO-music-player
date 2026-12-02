export const MAX_AUDIO_SIZE_BYTES = 100 * 1024 * 1024
export const MAX_COVER_SIZE_BYTES = 5 * 1024 * 1024
export const SUPPORTED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.flac', '.m4a']
export const SUPPORTED_COVER_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp']

export function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function formatFileSize(bytes) {
  const value = Number(bytes) || 0
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

export function stripFileExtension(filename = '') {
  const lastDot = filename.lastIndexOf('.')
  const base = lastDot > 0 ? filename.slice(0, lastDot) : filename
  return base.replace(/[_-]+/g, ' ').trim() || 'Untitled Track'
}

export function parseFilenamePreview(filename = '') {
  const lastDot = filename.lastIndexOf('.')
  const rawBase = (lastDot > 0 ? filename.slice(0, lastDot) : filename).replace(/_+/g, ' ').trim()
  const parts = rawBase.split(/\s+[-–—]\s+/)
  if (parts.length >= 2 && parts[0].trim() && parts[1].trim()) {
    return {
      artist: parts[0].trim(),
      title: parts.slice(1).join(' - ').trim(),
    }
  }
  return {
    artist: '',
    title: stripFileExtension(filename),
  }
}

export function validateAudioFile(file) {
  if (!file) {
    return 'Please select an audio file.'
  }

  const lowerName = (file.name || '').toLowerCase()
  const hasSupportedExt = SUPPORTED_AUDIO_EXTENSIONS.some((ext) => lowerName.endsWith(ext))
  if (!hasSupportedExt) {
    return 'Unsupported format. Please choose an mp3, wav, flac, or m4a file.'
  }

  if (file.size > MAX_AUDIO_SIZE_BYTES) {
    return 'File exceeds the 100MB maximum upload limit.'
  }

  return null
}

export function validateCoverImageFile(file) {
  if (!file) {
    return 'Please select an image file.'
  }

  const lowerName = (file.name || '').toLowerCase()
  const hasSupportedExt = SUPPORTED_COVER_EXTENSIONS.some((ext) => lowerName.endsWith(ext))
  if (!hasSupportedExt) {
    return 'Unsupported cover format. Please choose a jpg, jpeg, png, or webp image.'
  }

  if (file.size > MAX_COVER_SIZE_BYTES) {
    return 'Cover image exceeds the 5MB maximum size limit.'
  }

  return null
}
