// Singleton Web Audio API analyser with strict real-beat onset detection (never fake random beats).
let audioCtx = null
let analyser = null
let freqData = null
let prevFreqData = null
const connectedElements = new WeakSet()
let unlockAttached = false

const state = {
  bass: 0,
  energy: 0,
  beat: 0,
  avgBass: 0.12,
  avgFlux: 0.02,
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
      analyser.smoothingTimeConstant = 0.25
      freqData = new Uint8Array(analyser.frequencyBinCount)
      prevFreqData = new Uint8Array(analyser.frequencyBinCount)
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
 * Pure onset/energy analysis on FFT bins in [0..255].
 */
export function analyzeSpectrumFrame(bins, prevBins, tracker, nowMs) {
  const len = bins.length
  const kickWeight = bins[0] * 0.75 + (bins[1] || 0) * 1.25 + (bins[2] || 0) * 1.0
  const rawBass = kickWeight / (3 * 255)

  let fluxSum = 0
  const beatBins = Math.min(18, len)
  for (let i = 0; i < beatBins; i += 1) {
    const diff = bins[i] - (prevBins[i] || 0)
    if (diff > 0) fluxSum += diff
    prevBins[i] = bins[i]
  }
  const flux = fluxSum / (beatBins * 255)

  let energySum = 0
  const energyBins = Math.min(48, len)
  for (let i = 0; i < energyBins; i += 1) energySum += bins[i]
  const rawEnergy = energySum / (energyBins * 255)

  let triggeredBeat = 0
  if (rawEnergy > 0.002) {
    tracker.hasSignal = true
    const bassDelta = rawBass - tracker.avgBass
    tracker.avgBass = tracker.avgBass * 0.88 + rawBass * 0.12
    tracker.avgFlux = tracker.avgFlux * 0.86 + flux * 0.14

    const kickHit = bassDelta > Math.max(0.02, tracker.avgBass * 0.18) && rawBass > 0.1
    const fluxHit = flux > Math.max(0.03, tracker.avgFlux * 1.45)

    if ((kickHit || fluxHit) && nowMs - tracker.lastBeatAt > 115) {
      tracker.lastBeatAt = nowMs
      const strength = Math.max(
        kickHit ? Math.min(1, bassDelta * 6 + rawBass * 0.65) : 0,
        fluxHit ? Math.min(1, flux * 8) : 0,
      )
      triggeredBeat = Math.max(0.55, strength)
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

  if (isPlaying && isUploadedWebAudio && analyser && freqData && prevFreqData) {
    analyser.getByteFrequencyData(freqData)
    const frame = analyzeSpectrumFrame(freqData, prevFreqData, state, now)
    targetBass = frame.rawBass
    targetEnergy = frame.rawEnergy
    triggeredBeat = frame.triggeredBeat
  } else {
    state.hasSignal = false
  }

  const bassSmoothing = targetBass > state.bass ? 0.55 : 0.22
  const energySmoothing = targetEnergy > state.energy ? 0.45 : 0.18
  state.bass += (targetBass - state.bass) * bassSmoothing
  state.energy += (targetEnergy - state.energy) * energySmoothing
  state.beat = Math.max(triggeredBeat, state.beat * 0.82)

  if (state.bass < 0.001) state.bass = 0
  if (state.energy < 0.001) state.energy = 0
  if (state.beat < 0.001) state.beat = 0

  return state
}
