import { API_URL, api } from './api.js'

export function getStreamUrl(songId) {
  return `${API_URL}/songs/${songId}/stream`
}

export async function getSongs(params = {}) {
  const response = await api.get('/songs', { params })
  return response.data.data
}

export async function getSong(id) {
  const response = await api.get(`/songs/${id}`)
  return response.data.data.song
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

export async function updateSong(id, payload) {
  const response = await api.patch(`/songs/${id}`, payload)
  return response.data.data.song
}

export async function deleteSong(id) {
  const response = await api.delete(`/songs/${id}`)
  return response.data.data
}
