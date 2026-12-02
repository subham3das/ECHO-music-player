import { api } from './api.js'

export async function getFavorites() {
  const response = await api.get('/favorites')
  return response.data.data.favorites
}

export async function addFavorite(songId) {
  const response = await api.post(`/favorites/${songId}`)
  return response.data.data.favorite
}

export async function removeFavorite(songId) {
  const response = await api.delete(`/favorites/${songId}`)
  return response.data.data
}
