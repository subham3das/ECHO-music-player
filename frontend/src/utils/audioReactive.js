// Singleton Web Audio API analyser with breathing fallback for YouTube / native Android audio.
let audioCtx = null
let analyser = null
let freqData = null
const connectedElements = new WeakSet()

const state = {
  bass: 0,
  energy: 0,
  beat: 0,
  avgBass: 0.15,
  lastBeatAt: 0,
  hasSignal: false,
}

export function connectAudioAnalyser(audioEl) {
  if (typeof window === 'undefined' || !audioEl || connectedElements.has(audioEl)) return
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return

  try {
    if (!audioCtx) {
      audioCtx = new AudioCtx()
    }
    if (!analyser) {
      analyser = audioCtx.createAnalyser()
      analyser.fftSize = 128
      analyser.smoothingTimeConstant = 0.82
      freqData = new Uint8Array(analyser.frequencyBinCount)
    }
    const source = audioCtx.createMediaElementSource(audioEl)
    source.connect(analyser)
    analyser.connect(audioCtx.destination)
    connectedElements.add(audioEl)
  } catch {
    // ponytail: CORS or multi-source edge case falls back cleanly to breathing envelope
  }
}

export function resumeAudioContext() {
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {})
  }
}

/**
 * Samples smoothed { bass, energy, beat } in [0..1] without triggering React re-renders.
 */
export function sampleAudioReactive({ isUploadedWebAudio, isPlaying, elapsedSec }) {
  const now = performance.now()
  let targetBass = 0
  let targetEnergy = 0
  let triggeredBeat = 0

  if (isPlaying && isUploadedWebAudio && analyser && freqData) {
    analyser.getByteFrequencyData(freqData)
    let bassSum = 0
    const bassBins = 6
    for (let i = 0; i < bassBins; i += 1) bassSum += freqData[i]
    const rawBass = bassSum / (bassBins * 255)

    let energySum = 0
    const energyBins = Math.min(32, freqData.length)
    for (let i = 0; i < energyBins; i += 1) energySum += freqData[i]
    const rawEnergy = energySum / (energyBins * 255)

    if (rawEnergy > 0.008) {
      state.hasSignal = true
      targetBass = rawBass
      targetEnergy = rawEnergy
      state.avgBass = state.avgBass * 0.94 + rawBass * 0.06
      if (rawBass > state.avgBass * 1.28 && rawBass > 0.22 && now - state.lastBeatAt > 260) {
        state.lastBeatAt = now
        triggeredBeat = 1
      }
    }
  }

  // Subtle breathing modulation for YouTube / native Android / idle fallback while playing
  if (isPlaying && (!isUploadedWebAudio || !state.hasSignal || targetEnergy <= 0.008)) {
    const waveA = 0.5 + 0.5 * Math.sin(elapsedSec * 1.85)
    const waveB = 0.5 + 0.5 * Math.sin(elapsedSec * 0.9 + 1.1)
    targetBass = 0.14 + 0.16 * waveA
    targetEnergy = 0.12 + 0.14 * waveB
    if (now - state.lastBeatAt > 1950) {
      state.lastBeatAt = now
      triggeredBeat = 0.55
    }
  }

  const smoothing = isPlaying ? 0.18 : 0.08
  state.bass += (targetBass - state.bass) * smoothing
  state.energy += (targetEnergy - state.energy) * smoothing
  state.beat = Math.max(triggeredBeat, state.beat * 0.88)

  return state
}
