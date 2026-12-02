import { api } from './api.js'

export async function getYoutubeTracks() {
  const response = await api.get('/youtube')
  return response.data.data.tracks
}

function buildYoutubeRequestBody(payload) {
  return {
    url: (payload.url || payload.youtubeUrl || '').trim(),
    ...(payload.mode ? { mode: payload.mode } : {}),
    ...(payload.title ? { title: payload.title } : {}),
    ...(payload.channel ? { channel: payload.channel } : {}),
    ...(payload.duration !== undefined ? { duration: payload.duration } : {}),
    ...(payload.thumbnail ? { thumbnail: payload.thumbnail } : {}),
  }
}

export async function saveYoutubeTrack(payload) {
  const response = await api.post('/youtube', buildYoutubeRequestBody(payload), { timeout: 120000 })
  return response.data.data
}

export async function startYoutubeImport(payload) {
  const response = await api.post('/youtube/import', buildYoutubeRequestBody(payload))
  return response.data.data.job
}

export async function getYoutubeImportStatus(jobId) {
  const response = await api.get(`/youtube/import/${jobId}`)
  return response.data.data.job
}

export async function deleteYoutubeTrack(id) {
  const response = await api.delete(`/youtube/${id}`)
  return response.data.data
}
