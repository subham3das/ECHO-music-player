import { api } from './api.js'

export async function getYoutubeTracks() {
  const response = await api.get('/youtube')
  return response.data.data.tracks
}

export async function browseYoutubePicks(params = {}) {
  const response = await api.get('/youtube/browse', { params })
  return response.data.data.tracks
}

export async function browseYoutubeFeed(params = {}) {
  const response = await api.get('/youtube/browse', { params })
  return response.data.data
}

export async function searchYoutubeVideos(query, limit = 15) {
  const response = await api.get('/youtube/search', {
    params: { q: query, limit },
  })
  return response.data.data.results
}

export async function getEchoMix(params = {}) {
  const response = await api.get('/youtube/echo-mix', { params })
  return response.data.data
}

export async function getDailyMixes() {
  const response = await api.get('/youtube/daily-mixes')
  return response.data.data
}

export async function saveYoutubeTrack(payload) {
  const body = {
    ...(payload.url || payload.youtubeUrl
      ? { url: (payload.url || payload.youtubeUrl).trim() }
      : {}),
    ...(payload.youtubeId ? { youtubeId: payload.youtubeId } : {}),
    ...(payload.mode ? { mode: payload.mode } : {}),
    ...(payload.title ? { title: payload.title } : {}),
    ...(payload.artist ? { artist: payload.artist } : {}),
    ...(payload.channel ? { channel: payload.channel } : {}),
    ...(payload.duration !== undefined ? { duration: payload.duration } : {}),
    ...(payload.thumbnail ? { thumbnail: payload.thumbnail } : {}),
  }

  const response = await api.post('/youtube', body, { timeout: 30000 })
  return response.data.data
}

export async function deleteYoutubeTrack(id) {
  const response = await api.delete(`/youtube/${id}`)
  return response.data.data
}
