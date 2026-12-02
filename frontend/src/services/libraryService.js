import { api } from './api.js'

export async function getLibrary(params = {}) {
  const response = await api.get('/library', { params })
  return response.data.data.tracks
}

export async function addToLibrary(songId) {
  const response = await api.post(`/library/${songId}`)
  return response.data.data
}

export async function removeFromLibrary(songId) {
  const response = await api.delete(`/library/${songId}`)
  return response.data.data
}
