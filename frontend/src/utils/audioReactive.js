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
  avgBass: 0.08,
  prevBass: 0,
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
      analyser.smoothingTimeConstant = 0.22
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
 * Reacts strictly to rising bass kick transients (~0-260 Hz), ignoring vocals/hi-hats.
 */
export function analyzeSpectrumFrame(bins, tracker, nowMs) {
  const len = bins.length
  const kickWeight =
    (bins[0] || 0) * 0.95 +
    (bins[1] || 0) * 1.35 +
    (bins[2] || 0) * 1.15 +
    (bins[3] || 0) * 0.55
  const rawBass = kickWeight / (4 * 255)

  let energySum = 0
  const energyBins = Math.min(32, len)
  for (let i = 0; i < energyBins; i += 1) energySum += bins[i]
  const rawEnergy = energySum / (energyBins * 255)

  let triggeredBeat = 0
  if (rawEnergy > 0.002) {
    tracker.hasSignal = true
    const prevBass = tracker.prevBass ?? 0
    const bassRise = rawBass - prevBass
    const aboveAvg = rawBass - tracker.avgBass
    tracker.avgBass = tracker.avgBass * 0.93 + rawBass * 0.07
    tracker.prevBass = rawBass

    const isBassPeak =
      rawBass > 0.045 &&
      rawBass > tracker.avgBass * 1.16 &&
      aboveAvg > 0.015 &&
      bassRise >= -0.004

    if (isBassPeak && nowMs - tracker.lastBeatAt > 180) {
      tracker.lastBeatAt = nowMs
      const punch = Math.min(1, Math.max(0.65, aboveAvg * 10 + bassRise * 6))
      triggeredBeat = punch
    }
  } else {
    tracker.hasSignal = false
    tracker.prevBass = 0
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

  const bassSmoothing = targetBass > state.bass ? 0.52 : 0.2
  const energySmoothing = targetEnergy > state.energy ? 0.4 : 0.16
  state.bass += (targetBass - state.bass) * bassSmoothing
  state.energy += (targetEnergy - state.energy) * energySmoothing
  state.beat = Math.max(triggeredBeat, state.beat * 0.85)

  if (state.bass < 0.001) state.bass = 0
  if (state.energy < 0.001) state.energy = 0
  if (state.beat < 0.001) state.beat = 0

  return state
}
