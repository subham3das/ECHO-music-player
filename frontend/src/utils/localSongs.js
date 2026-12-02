import { getEchoMediaPlugin, isNativeAndroid } from './nativeBridge.js'

const localPathById = new Map()
const localPathByYoutubeId = new Map()

function indexLocalSongs(songs = []) {
  localPathById.clear()
  localPathByYoutubeId.clear()
  for (const song of songs) {
    if (!song?.localFilePath) continue
    if (song.id) localPathById.set(song.id, song.localFilePath)
    if (song.remoteSongId) localPathById.set(song.remoteSongId, song.localFilePath)
    if (song.youtubeId) localPathByYoutubeId.set(song.youtubeId, song.localFilePath)
  }
}

export function findLocalSongPath(trackOrId, youtubeId) {
  if (!trackOrId && !youtubeId) return ''
  if (typeof trackOrId === 'string') {
    return (
      localPathById.get(trackOrId) ||
      (youtubeId ? localPathByYoutubeId.get(youtubeId) : '') ||
      ''
    )
  }
  if (trackOrId.localFilePath) return trackOrId.localFilePath
  const id = trackOrId.id || trackOrId._id
  const ytId = youtubeId || trackOrId.youtubeId
  return (
    (id ? localPathById.get(id) : '') ||
    (ytId ? localPathByYoutubeId.get(ytId) : '') ||
    ''
  )
}

export async function fetchNativeLocalSongs() {
  const plugin = getEchoMediaPlugin()
  if (!plugin || typeof plugin.getLocalSongs !== 'function') return []
  try {
    const res = await plugin.getLocalSongs()
    const songs = Array.isArray(res?.songs) ? res.songs : []
    indexLocalSongs(songs)
    return songs
  } catch {
    return []
  }
}

export function mergeLibraryWithLocalSongs(remoteTracks = [], localSongs = []) {
  indexLocalSongs(localSongs)
  if (!Array.isArray(localSongs) || localSongs.length === 0) {
    return remoteTracks
  }

  const byRemoteId = new Map()
  const byYoutubeId = new Map()
  for (const local of localSongs) {
    if (local.remoteSongId) byRemoteId.set(local.remoteSongId, local)
    if (local.youtubeId) byYoutubeId.set(local.youtubeId, local)
  }

  const matchedYoutubeIds = new Set()
  const merged = (remoteTracks || []).map((track) => {
    const id = track.id || track._id
    const local =
      (id && byRemoteId.get(id)) ||
      (track.youtubeId && byYoutubeId.get(track.youtubeId))
    if (!local) return track
    if (local.youtubeId) matchedYoutubeIds.add(local.youtubeId)
    return {
      ...track,
      localFilePath: local.localFilePath,
      downloadedAt: local.downloadedAt,
    }
  })

  const localOnly = localSongs
    .filter((local) => local.youtubeId && !matchedYoutubeIds.has(local.youtubeId))
    .map((local) => ({
      id: local.remoteSongId || local.id,
      _id: local.remoteSongId || local.id,
      type: 'audio',
      sourceType: 'youtube',
      youtubeId: local.youtubeId,
      youtubeUrl: local.youtubeUrl,
      title: local.title || 'YouTube Track',
      artist: local.artist || 'YouTube',
      album: 'YouTube',
      thumbnail: local.thumbnail || '',
      coverImage: local.thumbnail || '',
      duration: local.duration || 0,
      localFilePath: local.localFilePath,
      downloadedAt: local.downloadedAt,
    }))

  return [...localOnly, ...merged]
}

export async function deleteNativeLocalSong(trackOrId, youtubeId) {
  if (!isNativeAndroid()) return
  const plugin = getEchoMediaPlugin()
  if (!plugin || typeof plugin.deleteLocalSong !== 'function') return
  const id =
    typeof trackOrId === 'string'
      ? trackOrId
      : trackOrId?.id || trackOrId?._id || ''
  const ytId =
    youtubeId || (typeof trackOrId === 'object' ? trackOrId?.youtubeId || '' : '')
  try {
    await plugin.deleteLocalSong({ id, youtubeId: ytId })
    if (id) localPathById.delete(id)
    if (ytId) localPathByYoutubeId.delete(ytId)
  } catch {
    // Ignore local delete errors
  }
}
