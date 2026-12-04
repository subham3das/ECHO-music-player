import * as youtubeService from '../services/youtubeService.js'
import { usePlayerStore } from '../store/playerStore.js'
import { useSettingsStore } from '../store/settingsStore.js'
import { useSleepTimerStore } from '../store/sleepTimerStore.js'
import { useYoutubeStore } from '../store/youtubeStore.js'
import { getTrackId, isMongoObjectId } from './mongoId.js'

let autoMixInFlight = false

export function toEchoMixPlayerTrack(item) {
  if (!item) return null
  const existing = item.existingSong || (isMongoObjectId(getTrackId(item)) ? item : null)
  const youtubeId = item.youtubeId || existing?.youtubeId || ''
  const id = existing?._id || existing?.id || `yt:${youtubeId || Date.now()}`
  const youtubeUrl =
    existing?.youtubeUrl ||
    existing?.externalUrl ||
    item.youtubeUrl ||
    (youtubeId ? `https://www.youtube.com/watch?v=${youtubeId}` : '')
  const thumbnail = existing?.thumbnail || existing?.coverImage || item.thumbnail || item.coverImage || ''

  return {
    ...(existing || {}),
    id,
    _id: id,
    type: 'youtube',
    sourceType: 'youtube',
    platform: 'youtube',
    youtubeId,
    youtubeUrl,
    externalUrl: youtubeUrl,
    title: existing?.title || item.title || 'Untitled Track',
    artist: existing?.artist || item.artist || item.channel || 'YouTube',
    channel: existing?.channel || item.channel || '',
    thumbnail,
    coverImage: thumbnail,
    duration: existing?.duration || item.duration || 0,
    sharedBy: existing?.sharedBy || item.sharedBy || null,
    isAutoMixRecommendation: !existing,
  }
}

export async function saveEchoMixTrackToEcho(rawTrack) {
  if (!rawTrack) return null
  const existingId = rawTrack.existingSong?._id || rawTrack.existingSong?.id || getTrackId(rawTrack)
  if (isMongoObjectId(existingId)) {
    return rawTrack.existingSong || rawTrack
  }

  const youtubeId = rawTrack.youtubeId
  const youtubeUrl =
    rawTrack.youtubeUrl ||
    rawTrack.externalUrl ||
    (youtubeId ? `https://www.youtube.com/watch?v=${youtubeId}` : '')

  const res = await useYoutubeStore.getState().saveTrack({
    url: youtubeUrl,
    youtubeId,
    title: rawTrack.title,
    artist: rawTrack.artist || rawTrack.channel,
    channel: rawTrack.channel || rawTrack.artist,
    thumbnail: rawTrack.thumbnail || rawTrack.coverImage,
    duration: rawTrack.duration,
  })

  const savedSong = res?.track || res?.tracks?.[0] || null
  if (!savedSong) return null

  const savedId = savedSong._id || savedSong.id
  const tempId = getTrackId(rawTrack)

  // Upgrade currently playing / queued ephemeral yt:<id> track in place without interrupting playback
  usePlayerStore.setState((state) => {
    const patch = (t) => {
      if (!t) return t
      const matches =
        getTrackId(t) === tempId || (youtubeId && t.youtubeId && t.youtubeId === youtubeId && !isMongoObjectId(getTrackId(t)))
      if (!matches) return t
      return {
        ...t,
        ...savedSong,
        id: savedId,
        _id: savedId,
        type: 'youtube',
        sourceType: 'youtube',
        isAutoMixRecommendation: false,
      }
    }

    return {
      currentTrack: patch(state.currentTrack),
      queue: state.queue.map(patch),
    }
  })

  return savedSong
}

export async function handleTrackPlaybackEnded(endedTrack) {
  const sleepTimer = useSleepTimerStore.getState()
  if (sleepTimer.mode === 'end_of_song') {
    sleepTimer.cancelTimer()
    usePlayerStore.getState().pause()
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('echo:sleep-timer-expired'))
    }
    return 'stopped_by_sleep_timer'
  }

  const store = usePlayerStore.getState()
  const { autoplay, autoMix } = useSettingsStore.getState()

  if (!autoplay) {
    store.pause()
    return 'autoplay_off'
  }

  if (store.queue.length > 0 || store.repeatMode === 'all') {
    store.next()
    return 'advanced_queue'
  }

  if (!autoMix || autoMixInFlight) {
    store.pause()
    return 'ended'
  }

  const endedId = getTrackId(endedTrack)
  const endedYoutubeId = endedTrack?.youtubeId || ''
  autoMixInFlight = true

  try {
    const data = await youtubeService.getEchoMix({
      seedTitle: endedTrack?.title || '',
      seedArtist: endedTrack?.artist || '',
      excludeYoutubeId: endedYoutubeId,
      limit: 12,
    })
    const candidates = (data?.tracks || [])
      .map(toEchoMixPlayerTrack)
      .filter(
        (t) =>
          t &&
          t.youtubeId &&
          t.youtubeId !== endedYoutubeId &&
          getTrackId(t) !== endedId,
      )

    const latestStore = usePlayerStore.getState()
    const stillOnEndedTrack = getTrackId(latestStore.currentTrack) === endedId
    if (!stillOnEndedTrack) return 'superseded'

    if (candidates.length > 0) {
      latestStore.play(candidates[0], candidates.slice(1))
      return 'auto_mix_started'
    }

    latestStore.pause()
    return 'no_candidates'
  } catch {
    const latestStore = usePlayerStore.getState()
    if (getTrackId(latestStore.currentTrack) === endedId) {
      latestStore.pause()
    }
    return 'auto_mix_error'
  } finally {
    autoMixInFlight = false
  }
}
