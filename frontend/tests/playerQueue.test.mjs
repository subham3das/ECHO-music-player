import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

const storeMap = new Map()
const memoryStorage = {
  getItem: (key) => (storeMap.has(key) ? storeMap.get(key) : null),
  setItem: (key, val) => storeMap.set(key, String(val)),
  removeItem: (key) => storeMap.delete(key),
  clear: () => storeMap.clear(),
}
globalThis.localStorage = memoryStorage
globalThis.window = { localStorage: memoryStorage }

const { usePlayerStore } = await import('../src/store/playerStore.js')
const { enqueueTrackWithFeedback } = await import('../src/utils/queueFeedback.js')

const echoSongA = {
  _id: 'echo-a',
  title: 'Kesariya',
  artist: 'Arijit Singh',
  sourceType: 'uploaded',
  audioUrl: 'https://cdn.echo.test/a.mp3',
  duration: 240,
}

const echoSongB = {
  _id: 'echo-b',
  title: 'Midnight Echo',
  artist: 'Indie Artist',
  sourceType: 'uploaded',
  audioUrl: 'https://cdn.echo.test/b.mp3',
  duration: 185,
}

const echoSongC = {
  _id: 'echo-c',
  title: 'Sunrise Acoustic',
  artist: 'Echo Studio',
  sourceType: 'uploaded',
  audioUrl: 'https://cdn.echo.test/c.mp3',
  duration: 205,
}

const ytSongA = {
  _id: 'yt-a',
  title: 'Kio?',
  artist: 'Odhikar',
  sourceType: 'external',
  platform: 'youtube',
  youtubeId: 'abc12345678',
  externalUrl: 'https://www.youtube.com/watch?v=abc12345678',
  thumbnail: 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg',
  duration: 210,
}

const ytSongB = {
  _id: 'yt-b',
  title: 'Young And Beautiful',
  artist: 'Lana Del Rey',
  sourceType: 'youtube',
  youtubeId: 'xyz98765432',
  youtubeUrl: 'https://www.youtube.com/watch?v=xyz98765432',
  thumbnail: 'https://i.ytimg.com/vi/xyz98765432/hqdefault.jpg',
  duration: 195,
}

const ytSongC = {
  _id: 'yt-c',
  title: 'Iraada',
  artist: 'Niyam',
  sourceType: 'youtube',
  youtubeId: 'lmn45678901',
  youtubeUrl: 'https://www.youtube.com/watch?v=lmn45678901',
  thumbnail: 'https://i.ytimg.com/vi/lmn45678901/hqdefault.jpg',
  duration: 175,
}

describe('Source-Isolated Echo & YouTube Queue Store', () => {
  it('Test 1: YouTube playback isolates queue, Add to Queue, Play Next, and autoplay next to youtube songs only', () => {
    const store = usePlayerStore.getState()
    store.resetPlayer()

    // Passing a mixed list must filter out uploaded songs immediately
    store.play(ytSongA, [echoSongA, ytSongB, echoSongB])

    let state = usePlayerStore.getState()
    assert.equal(state.currentTrack.id, 'yt-a')
    assert.equal(state.currentSourceType, 'youtube')
    assert.equal(state.trackType, 'youtube')
    assert.deepEqual(
      state.queue.map((t) => t.id),
      ['yt-b'],
    )
    assert.equal(state.queue[0].sourceType, 'youtube')

    // Reject uploaded song on Add to Queue and Play Next
    const warnings = []
    const infos = []
    const mockToast = {
      warning: (msg) => warnings.push(msg),
      info: (title, desc) => infos.push({ title, desc }),
    }

    const rejectedAdd = enqueueTrackWithFeedback(mockToast, state.addToQueue, echoSongA, 'queue')
    assert.equal(rejectedAdd.added, false)
    assert.equal(rejectedAdd.rejected, true)
    assert.equal(rejectedAdd.reason, 'SOURCE_MISMATCH')
    assert.equal(rejectedAdd.message, 'Switch player to add this song.')
    assert.deepEqual(warnings, ['Switch player to add this song.'])

    const rejectedNext = enqueueTrackWithFeedback(mockToast, state.playNext, echoSongB, 'next')
    assert.equal(rejectedNext.rejected, true)
    assert.equal(warnings.length, 2)

    // Accept YouTube song for Play Next
    const acceptedNext = enqueueTrackWithFeedback(mockToast, state.playNext, ytSongC, 'next')
    assert.equal(acceptedNext.added, true)
    state = usePlayerStore.getState()
    assert.deepEqual(
      state.queue.map((t) => t.id),
      ['yt-c', 'yt-b'],
    )

    // Autoplay next advances only through YouTube songs
    state.next()
    state = usePlayerStore.getState()
    assert.equal(state.currentTrack.id, 'yt-c')
    assert.equal(state.currentSourceType, 'youtube')
    assert.deepEqual(
      state.queue.map((t) => t.id),
      ['yt-b'],
    )
  })

  it('Test 2: Uploaded Echo playback isolates queue, Add to Queue, Play Next, and autoplay next to uploaded songs only', () => {
    const store = usePlayerStore.getState()
    store.resetPlayer()

    store.play(echoSongA, [ytSongA, echoSongB, ytSongB])

    let state = usePlayerStore.getState()
    assert.equal(state.currentTrack.id, 'echo-a')
    assert.equal(state.currentSourceType, 'uploaded')
    assert.equal(state.trackType, 'audio')
    assert.deepEqual(
      state.queue.map((t) => t.id),
      ['echo-b'],
    )

    // Reject YouTube song on Add to Queue and Play Next
    const addYt = state.addToQueue(ytSongA)
    assert.equal(addYt.added, false)
    assert.equal(addYt.rejected, true)
    assert.equal(addYt.message, 'Switch player to add this song.')

    const playNextYt = state.playNext(ytSongB)
    assert.equal(playNextYt.rejected, true)

    // Accept Echo song for Play Next and verify queue stays strictly uploaded
    const playNextEcho = state.playNext(echoSongC)
    assert.equal(playNextEcho.added, true)
    state = usePlayerStore.getState()
    assert.deepEqual(
      state.queue.map((t) => t.id),
      ['echo-c', 'echo-b'],
    )
    assert.ok(state.queue.every((t) => t.sourceType === 'uploaded'))
  })

  it('Test 3: Switching YouTube -> Uploaded and Uploaded -> YouTube clears old queue and history cleanly', () => {
    const store = usePlayerStore.getState()
    store.resetPlayer()

    // Start in YouTube with queued YouTube songs
    store.play(ytSongA, [ytSongB, ytSongC])
    assert.equal(usePlayerStore.getState().queue.length, 2)

    // Switch YouTube -> Uploaded with NO queue list passed: old YouTube queue must clear
    store.play(echoSongA)
    let state = usePlayerStore.getState()
    assert.equal(state.currentTrack.id, 'echo-a')
    assert.equal(state.currentSourceType, 'uploaded')
    assert.equal(state.trackType, 'audio')
    assert.deepEqual(state.queue, [])
    assert.deepEqual(state.history, [])

    // Add an uploaded queue item
    store.addToQueue(echoSongB)
    assert.deepEqual(
      usePlayerStore.getState().queue.map((t) => t.id),
      ['echo-b'],
    )

    // Switch Uploaded -> YouTube with a mixed list: old Echo queue clears, only YouTube loads
    usePlayerStore.getState().play(ytSongA, [echoSongC, ytSongB, ytSongC])
    state = usePlayerStore.getState()
    assert.equal(state.currentTrack.id, 'yt-a')
    assert.equal(state.currentSourceType, 'youtube')
    assert.equal(state.trackType, 'youtube')
    assert.deepEqual(
      state.queue.map((t) => t.id),
      ['yt-b', 'yt-c'],
    )
    assert.deepEqual(state.history, [])

    // Persisted localStorage stays strictly YouTube without mixed tracks
    const parsed = JSON.parse(localStorage.getItem('echo-player-queue'))
    assert.equal(parsed.state.currentSourceType, 'youtube')
    assert.equal(parsed.state.currentTrack.youtubeUrl, 'https://www.youtube.com/watch?v=abc12345678')
    assert.deepEqual(
      parsed.state.queue.map((t) => t.id),
      ['yt-b', 'yt-c'],
    )
  })
})
