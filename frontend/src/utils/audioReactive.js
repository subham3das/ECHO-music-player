// Singleton Web Audio API analyser tracking deep bass kicks only (never mid/vocal noise or fake beats).
let audioCtx = null
let analyser = null
let freqData = null
const connectedElements = new WeakSet()
let unlockAttached = false

const state = {
  bass: 0,
  energy: 0,
  beat: 0,
  avgBass: 0.16,
  lastBeatAt: 0,
  hasSignal: false,
}

export function resumeAudioContext() {
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {})
  }
}

function attachGestureUnlock() {
  if (unlockAttached || typeof window === 'undefined') return
  unlockAttached = true
  const unlock = () => resumeAudioContext()
  window.addEventListener('pointerdown', unlock, { passive: true })
  window.addEventListener('keydown', unlock, { passive: true })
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
      analyser.fftSize = 512
      analyser.smoothingTimeConstant = 0.42
      freqData = new Uint8Array(analyser.frequencyBinCount)
    }
    const source = audioCtx.createMediaElementSource(audioEl)
    source.connect(analyser)
    analyser.connect(audioCtx.destination)
    connectedElements.add(audioEl)
    attachGestureUnlock()
  } catch {
    // ponytail: unsupported CORS or browser edge case stays cleanly non-reactive instead of faking beats
  }
}

/**
 * Pure sub-bass onset/energy analysis on FFT bins in [0..255].
 * Reacts strictly to deep bass kicks (~0-160 Hz), ignoring vocals/hi-hats.
 */
export function analyzeSpectrumFrame(bins, tracker, nowMs) {
  const len = bins.length
  const subWeight = (bins[0] || 0) * 1.15 + (bins[1] || 0) * 1.35 + (bins[2] || 0) * 0.5
  const rawBass = subWeight / (3 * 255)

  let energySum = 0
  const energyBins = Math.min(32, len)
  for (let i = 0; i < energyBins; i += 1) energySum += bins[i]
  const rawEnergy = energySum / (energyBins * 255)

  let triggeredBeat = 0
  if (rawEnergy > 0.002) {
    tracker.hasSignal = true
    const bassDelta = rawBass - tracker.avgBass
    tracker.avgBass = tracker.avgBass * 0.92 + rawBass * 0.08

    const heavyBassHit =
      bassDelta > Math.max(0.038, tracker.avgBass * 0.28) &&
      rawBass > 0.24

    if (heavyBassHit && nowMs - tracker.lastBeatAt > 210) {
      tracker.lastBeatAt = nowMs
      triggeredBeat = Math.max(0.5, Math.min(1, bassDelta * 5.2 + rawBass * 0.4))
    }
  } else {
    tracker.hasSignal = false
  }

  return { rawBass, rawEnergy, triggeredBeat }
}

/**
 * Samples real { bass, energy, beat } in [0..1] from Web Audio without triggering React re-renders.
 * Never fabricates random beats when no real audio stream is analysable.
 */
export function sampleAudioReactive({ isUploadedWebAudio, isPlaying }) {
  const now = performance.now()
  let targetBass = 0
  let targetEnergy = 0
  let triggeredBeat = 0

  if (isPlaying && isUploadedWebAudio && analyser && freqData) {
    analyser.getByteFrequencyData(freqData)
    const frame = analyzeSpectrumFrame(freqData, state, now)
    targetBass = frame.rawBass
    targetEnergy = frame.rawEnergy
    triggeredBeat = frame.triggeredBeat
  } else {
    state.hasSignal = false
  }

  const bassSmoothing = targetBass > state.bass ? 0.42 : 0.16
  const energySmoothing = targetEnergy > state.energy ? 0.35 : 0.15
  state.bass += (targetBass - state.bass) * bassSmoothing
  state.energy += (targetEnergy - state.energy) * energySmoothing
  state.beat = Math.max(triggeredBeat, state.beat * 0.84)

  if (state.bass < 0.001) state.bass = 0
  if (state.energy < 0.001) state.energy = 0
  if (state.beat < 0.001) state.beat = 0

  return state
}
