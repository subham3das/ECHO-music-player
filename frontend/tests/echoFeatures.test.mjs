import assert from 'node:assert/strict'
import { describe, it, beforeEach } from 'node:test'
import { MOBILE_PRIMARY_NAV_ITEMS, ROUTES, isAppSubdomain } from '../src/constants/routes.js'
import { usePlayerStore } from '../src/store/playerStore.js'
import { useSleepTimerStore, computeFadeMultiplier, formatSleepCountdown } from '../src/store/sleepTimerStore.js'
import { MOOD_MIX_CARDS } from '../src/constants/moods.js'
import { buildSeededPalette } from '../src/utils/artworkPalette.js'
import { analyzeSpectrumFrame, sampleAudioReactive } from '../src/utils/audioReactive.js'
import { isMongoObjectId } from '../src/utils/mongoId.js'
import {
  filterTracks,
  shuffleTracksForPlayback,
  sortTracks,
  splitTracksBySource,
} from '../src/utils/trackCollections.js'

describe('Echo v2 Features Unit Suite', () => {
  beforeEach(() => {
    useSleepTimerStore.getState().cancelTimer()
  })

  it('tracks Sleep Timer duration, fade multiplier in last 5s, end_of_song, and expiry', () => {
    const store = useSleepTimerStore.getState()
    store.startTimer(15)

    let snap = useSleepTimerStore.getState()
    assert.equal(snap.mode, 'duration')
    assert.equal(snap.durationMinutes, 15)
    assert.equal(snap.fadeMultiplier, 1)
    assert.ok(snap.endsAt > Date.now())

    // 2.5s before expiry -> fadeMultiplier drops halfway cleanly
    const fadeCheck = useSleepTimerStore.getState().evaluateTimer(snap.endsAt - 2500)
    assert.equal(fadeCheck.expired, false)
    assert.equal(useSleepTimerStore.getState().fadeMultiplier, 0.5)

    // At or past expiry -> expires and resets
    const expiredCheck = useSleepTimerStore.getState().evaluateTimer(snap.endsAt + 10)
    assert.equal(expiredCheck.expired, true)
    snap = useSleepTimerStore.getState()
    assert.equal(snap.mode, null)
    assert.equal(snap.fadeMultiplier, 1)

    assert.equal(formatSleepCountdown(65_000), '1:05')
    assert.equal(formatSleepCountdown(3_600_000), '1:00:00')
    assert.equal(computeFadeMultiplier(10_000), 1)
    assert.ok(computeFadeMultiplier(1000) < 0.5)

    store.setEndOfSong()
    assert.equal(useSleepTimerStore.getState().mode, 'end_of_song')
    store.cancelTimer()
    assert.equal(useSleepTimerStore.getState().mode, null)
  })

  it('splits, searches, sorts, and shuffles Echo uploaded vs YouTube library tracks without mixing', () => {
    const sample = [
      { _id: '1', title: 'Alpha Echo', artist: 'Zed', sourceType: 'uploaded', playCount: 4, createdAt: '2026-01-01T00:00:00Z' },
      { _id: '2', title: 'Beta YT', artist: 'Amy', sourceType: 'external', youtubeId: 'yt123', playCount: 15, createdAt: '2026-01-03T00:00:00Z' },
      { _id: '3', title: 'Gamma Echo', artist: 'Bob', sourceType: 'uploaded', playCount: 9, createdAt: '2026-01-02T00:00:00Z' },
    ]

    const { uploaded, youtube } = splitTracksBySource(sample)
    assert.equal(uploaded.length, 2)
    assert.equal(youtube.length, 1)
    assert.equal(youtube[0]._id, '2')

    const byArtist = sortTracks(uploaded, 'artist')
    assert.deepEqual(byArtist.map((t) => t.artist), ['Bob', 'Zed'])

    const byPlays = sortTracks(uploaded, 'plays')
    assert.deepEqual(byPlays.map((t) => t._id), ['3', '1'])

    const searched = filterTracks(uploaded, { search: 'gamma' })
    assert.equal(searched.length, 1)
    assert.equal(searched[0]._id, '3')

    const { first, upcoming } = shuffleTracksForPlayback(uploaded)
    assert.ok(first)
    assert.equal(upcoming.length, 1)
    assert.notEqual(first._id, upcoming[0]._id)
  })

  it('configures 5 mobile bottom nav primary items and identifies ObjectIds vs ephemeral yt: IDs', () => {
    assert.equal(ROUTES.PUBLIC, '/')
    assert.equal(ROUTES.HOME, '/app')
    assert.equal(isAppSubdomain('app.echo.app'), true)
    assert.equal(isAppSubdomain('echo.app'), false)
    assert.equal(isAppSubdomain('echo-music-player-five.vercel.app'), false)
    assert.deepEqual(
      MOBILE_PRIMARY_NAV_ITEMS.map((item) => item.id),
      ['home', 'favorites', 'library', 'browse', 'playlists'],
    )
    assert.equal(isMongoObjectId('65f1a2b3c4d5e6f7a8b9c0d1'), true)
    assert.equal(isMongoObjectId('yt:7wtfhZwyrcc'), false)
    assert.equal(isMongoObjectId(''), false)
  })

  it('defines all 7 Mood Mix cards and generates deterministic artwork fallback palettes', () => {
    assert.deepEqual(
      MOOD_MIX_CARDS.map((m) => m.id),
      ['late-night', 'chill', 'workout', 'study', 'drive', 'sad', 'happy'],
    )
    const paletteA = buildSeededPalette('Arijit Singh:Tum Hi Ho')
    const paletteB = buildSeededPalette('Arijit Singh:Tum Hi Ho')
    assert.deepEqual(paletteA, paletteB)
    assert.ok(paletteA.accentHex.startsWith('#'))

    const nonWebAudio = sampleAudioReactive({ isUploadedWebAudio: false, isPlaying: true })
    assert.equal(nonWebAudio.bass, 0)
    assert.equal(nonWebAudio.energy, 0)
    assert.equal(nonWebAudio.beat, 0)

    const tracker = { avgBass: 0.08, prevBass: 0.06, lastBeatAt: 0, hasSignal: false }
    const vocalHiHatBins = new Uint8Array(64)
    vocalHiHatBins.fill(200, 6, 28)
    const noBeat = analyzeSpectrumFrame(vocalHiHatBins, tracker, 500)
    assert.equal(noBeat.triggeredBeat, 0)

    const kickBins = new Uint8Array(64)
    kickBins[0] = 140
    kickBins[1] = 165
    kickBins[2] = 135
    kickBins[3] = 90
    const hit = analyzeSpectrumFrame(kickBins, tracker, 1000)
    assert.ok(hit.triggeredBeat >= 0.65)
    assert.equal(tracker.hasSignal, true)
  })

  it('reorders and jumps within desktop queue while preserving source isolation', () => {
    const store = usePlayerStore.getState()
    store.resetPlayer()
    const t1 = { _id: 'e1', title: 'One', artist: 'A', sourceType: 'uploaded' }
    const t2 = { _id: 'e2', title: 'Two', artist: 'B', sourceType: 'uploaded' }
    const t3 = { _id: 'e3', title: 'Three', artist: 'C', sourceType: 'uploaded' }
    const yt = { _id: 'y1', title: 'YT', artist: 'D', sourceType: 'youtube', youtubeId: 'abc' }

    store.play(t1, [t2, t3, yt])
    assert.deepEqual(
      usePlayerStore.getState().queue.map((t) => t._id),
      ['e2', 'e3'],
    )

    store.reorderQueue([t3, t2, yt])
    assert.deepEqual(
      usePlayerStore.getState().queue.map((t) => t._id),
      ['e3', 'e2'],
    )

    store.jumpToQueueIndex(1)
    assert.equal(usePlayerStore.getState().currentTrack._id, 'e2')
    assert.equal(usePlayerStore.getState().queue.length, 0)
    assert.equal(usePlayerStore.getState().isPlaying, true)
  })
})
