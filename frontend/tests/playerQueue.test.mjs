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

const { usePlayerStore, normalizePlayerTrack } = await import('../src/store/playerStore.js')

describe('Mixed Echo + YouTube Queue Store', () => {
  it('supports adding, queueing, and switching seamlessly between uploaded and YouTube songs and persists queue state', () => {
    const store = usePlayerStore.getState()
    store.resetPlayer()

    const songA = {
      _id: 'song-a',
      title: 'Kesariya',
      artist: 'Arijit Singh',
      sourceType: 'uploaded',
      audioUrl: 'https://cdn.echo.test/a.mp3',
      duration: 240,
    }
    const songB = {
      _id: 'song-b',
      title: 'Kio?',
      artist: 'Odhikar',
      sourceType: 'external',
      platform: 'youtube',
      youtubeId: 'abc12345678',
      externalUrl: 'https://www.youtube.com/watch?v=abc12345678',
      thumbnail: 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg',
      duration: 210,
    }
    const songC = {
      _id: 'song-c',
      title: 'Midnight Echo',
      artist: 'Indie Artist',
      sourceType: 'uploaded',
      audioUrl: 'https://cdn.echo.test/c.mp3',
      duration: 185,
    }

    // Play Song A, queue Song B (YouTube) and Song C (Echo)
    store.play(songA)
    const addB = usePlayerStore.getState().addToQueue(songB)
    const addC = usePlayerStore.getState().addToQueue(songC)

    assert.equal(addB.added, true)
    assert.equal(addC.added, true)

    let state = usePlayerStore.getState()
    assert.equal(state.currentTrack.id, 'song-a')
    assert.equal(state.currentTrack.sourceType, 'uploaded')
    assert.equal(state.queue.length, 2)
    assert.equal(state.queue[0].id, 'song-b')
    assert.equal(state.queue[0].sourceType, 'youtube')
    assert.equal(state.queue[0].type, 'youtube')
    assert.equal(state.queue[0].youtubeUrl, 'https://www.youtube.com/watch?v=abc12345678')
    assert.equal(state.queue[0].thumbnail, 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg')
    assert.equal(state.queue[1].id, 'song-c')
    assert.equal(state.queue[1].sourceType, 'uploaded')

    // Switch next: Song A (Echo) -> Song B (YouTube)
    state.next()
    state = usePlayerStore.getState()
    assert.equal(state.currentTrack.id, 'song-b')
    assert.equal(state.trackType, 'youtube')
    assert.equal(state.currentTrack.sourceType, 'youtube')
    assert.equal(state.queue.length, 1)
    assert.equal(state.queue[0].id, 'song-c')

    // Switch next: Song B (YouTube) -> Song C (Echo)
    state.next()
    state = usePlayerStore.getState()
    assert.equal(state.currentTrack.id, 'song-c')
    assert.equal(state.trackType, 'audio')
    assert.equal(state.currentTrack.sourceType, 'uploaded')
    assert.equal(state.history.length, 2)
    assert.equal(state.history[1].sourceType, 'youtube')

    // Previous returns cleanly from Song C (Echo) -> Song B (YouTube)
    state.previous()
    state = usePlayerStore.getState()
    assert.equal(state.currentTrack.id, 'song-b')
    assert.equal(state.trackType, 'youtube')
    assert.equal(state.queue[0].id, 'song-c')

    // PlayNext inserts Echo song before YouTube track cleanly even when currently playing YouTube
    const songD = normalizePlayerTrack({
      _id: 'song-d',
      title: 'Up Next Track',
      artist: 'Artist D',
      sourceType: 'uploaded',
    })
    const pn = usePlayerStore.getState().playNext(songD)
    assert.equal(pn.added, true)
    assert.equal(usePlayerStore.getState().queue[0].id, 'song-d')

    // Verify localStorage persistence retains YouTube URL, thumbnail, and sourceType
    const rawPersisted = localStorage.getItem('echo-player-queue')
    assert.ok(rawPersisted)
    const parsed = JSON.parse(rawPersisted)
    assert.equal(parsed.state.currentTrack.sourceType, 'youtube')
    assert.equal(parsed.state.currentTrack.youtubeUrl, 'https://www.youtube.com/watch?v=abc12345678')
    assert.equal(parsed.state.currentTrack.thumbnail, 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg')
    assert.equal(parsed.state.queue[0].id, 'song-d')
    assert.equal(parsed.state.queue[1].id, 'song-c')
    assert.equal(parsed.state.isPlaying, undefined)
  })
})
