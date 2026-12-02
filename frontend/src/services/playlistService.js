import { api } from './api.js'

export async function getPlaylists() {
  const response = await api.get('/playlists')
  return response.data.data.playlists
}

export async function getPlaylist(id) {
  const response = await api.get(`/playlists/${id}`)
  return response.data.data.playlist
}

export async function createPlaylist(payload) {
  const response = await api.post('/playlists', payload)
  return response.data.data.playlist
}

export async function updatePlaylist(id, payload) {
  const response = await api.patch(`/playlists/${id}`, payload)
  return response.data.data.playlist
}

export async function deletePlaylist(id) {
  const response = await api.delete(`/playlists/${id}`)
  return response.data.data
}

export async function addSongToPlaylist(playlistId, songId) {
  const response = await api.post(`/playlists/${playlistId}/songs/${songId}`)
  return response.data.data.playlist
}

export async function removeSongFromPlaylist(playlistId, songId) {
  const response = await api.delete(`/playlists/${playlistId}/songs/${songId}`)
  return response.data.data.playlist
}

export async function addYoutubeTrackToPlaylist(playlistId, trackId) {
  const response = await api.post(`/playlists/${playlistId}/youtube/${trackId}`)
  return response.data.data.playlist
}

export async function removeYoutubeTrackFromPlaylist(playlistId, trackId) {
  const response = await api.delete(`/playlists/${playlistId}/youtube/${trackId}`)
  return response.data.data.playlist
}
