import assert from 'node:assert/strict'
import { describe, it, beforeEach } from 'node:test'
import {
  clearEchoMixPoolCache,
  getMultiHopSimilarArtists,
  isJunkRecommendation,
  normalizeSongFingerprint,
  scoreCandidate,
} from '../src/services/echoMixEngine.js'

describe('Echo Mix Recommendation Engine Rules', () => {
  beforeEach(() => {
    clearEchoMixPoolCache()
  })

  it('rejects lyric videos, slowed+reverb, nightcore, 8D, karaoke, covers, reactions, playlists, collections, and long compilations', () => {
    const blocked = [
      { youtubeId: 'aaaaaaaaaaa', rawTitle: 'Kesariya (Lyrics) - Arijit Singh', channel: 'LyricChannel', duration: 220 },
      { youtubeId: 'bbbbbbbbbbb', rawTitle: 'Blinding Lights (Slowed + Reverb)', channel: 'MoodVibes', duration: 240 },
      { youtubeId: 'ccccccccccc', rawTitle: 'Starboy - Nightcore', channel: 'NightcoreNation', duration: 190 },
      { youtubeId: 'ddddddddddd', rawTitle: 'Believer 8D Audio Use Headphones', channel: '8DTunes', duration: 210 },
      { youtubeId: 'eeeeeeeeeee', rawTitle: 'Perfect - Ed Sheeran Karaoke Version', channel: 'SingAlong', duration: 250 },
      { youtubeId: 'fffffffffff', rawTitle: 'Tum Hi Ho Guitar Cover by John', channel: 'JohnAcoustic', duration: 200 },
      { youtubeId: 'ggggggggggg', rawTitle: 'Vocal Coach Reaction to Arijit Singh', channel: 'ReactPro', duration: 480 },
      { youtubeId: 'hhhhhhhhhhh', rawTitle: 'Best of Arijit Singh Full Album Jukebox', channel: 'T-Series', duration: 3600 },
      { youtubeId: 'jjjjjjjjjjj', rawTitle: 'Anuv Jain Playlist 2026', channel: 'Mixes', duration: 240 },
      { youtubeId: 'kkkkkkkkkkk', rawTitle: 'Anuv Jain Collection Audio', channel: 'Mixes', duration: 240 },
      { youtubeId: 'iiiiiiiiiii', rawTitle: 'Short Clip', channel: 'VEVO', duration: 35 },
    ]

    for (const item of blocked) {
      assert.equal(isJunkRecommendation(item), true, `Expected blocked: ${item.rawTitle}`)
    }

    assert.equal(
      isJunkRecommendation({
        youtubeId: '7wtfhZwyrcc',
        rawTitle: 'Imagine Dragons - Believer (Official Music Video)',
        channel: 'ImagineDragonsVEVO',
        duration: 217,
      }),
      false,
    )
  })

  it('performs multi-hop Smart Discovery from Anuv Jain through similar indie artists', () => {
    const similar = getMultiHopSimilarArtists(['Anuv Jain'])
    for (const expected of [
      'Prateek Kuhad',
      'The Local Train',
      'When Chai Met Toast',
      'Ritviz',
      'Easy Wanderlings',
    ]) {
      assert.ok(similar.includes(expected), `Expected ${expected} in ${similar.join(', ')}`)
    }
  })

  it('scores official channels higher and normalizes duplicate song fingerprints cleanly', () => {
    const officialScore = scoreCandidate(
      {
        youtubeId: '11111111111',
        rawTitle: 'The Weeknd - Blinding Lights (Official Audio)',
        title: 'Blinding Lights',
        artist: 'The Weeknd',
        channel: 'The Weeknd - Topic',
        duration: 200,
      },
      { similarArtistsLower: new Set(['the weeknd']) },
    )

    const unofficialScore = scoreCandidate(
      {
        youtubeId: '22222222222',
        rawTitle: 'Blinding Lights audio upload',
        title: 'Blinding Lights',
        artist: 'The Weeknd',
        channel: 'RandomUploader99',
        duration: 200,
      },
      { similarArtistsLower: new Set(['the weeknd']) },
    )

    assert.ok(officialScore > unofficialScore)

    assert.equal(
      normalizeSongFingerprint('Blinding Lights (Official Video)', 'The Weeknd - Topic'),
      normalizeSongFingerprint('Blinding Lights (Official Audio) [HD]', 'The Weeknd'),
    )
  })
})
