import API_URL, { ensureHttpsMediaUrl } from '../config/api.js'
import { getEchoMediaPlugin } from '../utils/nativeBridge.js'
import { api, getStoredToken } from './api.js'

export function getStreamUrl(songId) {
  if (!API_URL) return ''
  return ensureHttpsMediaUrl(`${API_URL}/songs/${songId}/stream`)
}

export async function getAuthenticatedStreamUrl(songId) {
  const response = await api.get(`/songs/${songId}/stream-token`)
  return ensureHttpsMediaUrl(response.data?.data?.streamUrl || response.data?.streamUrl || '')
}

export async function getSongs(params = {}) {
  const response = await api.get('/songs', { params })
  return response.data.data
}

export async function getSong(id) {
  const response = await api.get(`/songs/${id}`)
  return response.data.data.song
}

export async function browseSongs(params = {}) {
  const response = await api.get('/songs/browse', { params })
  return response.data.data
}

export async function getHomeFeed() {
  const response = await api.get('/songs/home')
  return response.data.data
}

export async function recordSongPlay(id, durationPlayed = 0) {
  const response = await api.post(`/songs/${id}/play`, { durationPlayed })
  return response.data.data
}

export async function updateSongProgress(id, progressSec = 0) {
  const response = await api.patch(`/songs/${id}/progress`, { progressSec })
  return response.data.data
}

export async function getTopUploaders(limit = 50) {
  const response = await api.get('/leaderboard', { params: { limit } })
  return response.data.data.uploaders
}

export async function getUploaderProfile(userId) {
  const response = await api.get(`/songs/uploaders/${userId}`)
  return response.data.data
}

export async function uploadSong(formData, onUploadProgress) {
  const response = await api.post('/songs/upload', formData, {
    timeout: 120000,
    onUploadProgress: (event) => {
      if (!onUploadProgress || !event.total) return
      const percent = Math.round((event.loaded * 100) / event.total)
      onUploadProgress(percent)
    },
  })
  return response.data.data.song
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const str = String(reader.result || '')
      const comma = str.indexOf(',')
      resolve(comma >= 0 ? str.slice(comma + 1) : str)
    }
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

export async function uploadSongNative(payload, onUploadProgress) {
  const plugin = getEchoMediaPlugin()
  if (!plugin) {
    throw new Error('Native Android upload plugin unavailable.')
  }

  let coverBase64 = ''
  let coverFileName = ''
  let coverMimeType = ''
  if (payload.coverFile) {
    coverBase64 = await fileToBase64(payload.coverFile)
    coverFileName = payload.coverFile.name || 'cover.jpg'
    coverMimeType = payload.coverFile.type || 'image/jpeg'
  }

  let sub = null
  if (onUploadProgress) {
    sub = await plugin.addListener('nativeUploadProgress', (evt) => {
      if (typeof evt?.percent === 'number') {
        onUploadProgress(evt.percent)
      }
    })
  }

  try {
    const result = await plugin.uploadAudioNative({
      fileUri: payload.fileUri,
      uploadUrl: ensureHttpsMediaUrl(`${API_URL}/songs/upload`),
      authToken: getStoredToken() || '',
      fileName: payload.fileName || 'track.mp3',
      mimeType: payload.mimeType || 'audio/mpeg',
      fileSize: Number(payload.fileSize) || 0,
      title: payload.title || '',
      artist: payload.artist || '',
      album: payload.album || '',
      coverBase64,
      coverFileName,
      coverMimeType,
    })
    return result?.data?.song || result?.song
  } finally {
    await sub?.remove?.().catch(() => {})
  }
}

export async function updateSong(id, payload) {
  const response = await api.patch(`/songs/${id}`, payload)
  return response.data.data.song
}

export async function deleteSong(id) {
  const response = await api.delete(`/songs/${id}`)
  return response.data.data
}
