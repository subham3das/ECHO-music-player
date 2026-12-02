import { api } from './api.js'

export async function getLibrary(params = {}) {
  const response = await api.get('/library', { params })
  return response.data.data.tracks
}
