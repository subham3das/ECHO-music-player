const DEFAULT_PALETTE = {
  primaryRgba: 'rgba(139, 92, 246, 0.22)',
  secondaryRgba: 'rgba(99, 102, 241, 0.14)',
  accentHex: '#a78bfa',
}

const CURATED_HUES = [258, 285, 326, 218, 168, 24, 240, 198]
const paletteCache = new Map()

function hashString(input = '') {
  let hash = 0
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0
  }
  return hash
}

function hslToHex(h, s, l) {
  const sn = s / 100
  const ln = l / 100
  const k = (n) => (n + h / 30) % 12
  const a = sn * Math.min(ln, 1 - ln)
  const f = (n) => ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  const toHex = (x) => Math.round(255 * x).toString(16).padStart(2, '0')
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`
}

export function buildSeededPalette(seed = '') {
  if (!seed) return DEFAULT_PALETTE
  const h = CURATED_HUES[hashString(seed) % CURATED_HUES.length]
  const h2 = (h + 36) % 360
  return {
    primaryRgba: `hsla(${h}, 58%, 48%, 0.24)`,
    secondaryRgba: `hsla(${h2}, 62%, 44%, 0.16)`,
    accentHex: hslToHex(h, 62, 60),
  }
}

export function getCachedPalette(url) {
  return url && paletteCache.has(url) ? paletteCache.get(url) : null
}

function rgbToPalette(r, g, b, secondaryRgb = null) {
  const max = Math.max(r, g, b, 1)
  const boost = max < 115 ? 132 / max : max > 225 ? 215 / max : 1
  const br = Math.min(255, Math.round(r * boost))
  const bg = Math.min(255, Math.round(g * boost))
  const bb = Math.min(255, Math.round(b * boost))
  const [sr, sg, sb] = secondaryRgb || [
    Math.min(255, Math.round(br * 0.8 + 26)),
    Math.min(255, Math.round(bg * 0.8 + 18)),
    Math.min(255, Math.round(bb * 0.8 + 30)),
  ]
  const accentHex = `#${br.toString(16).padStart(2, '0')}${bg.toString(16).padStart(2, '0')}${bb.toString(16).padStart(2, '0')}`
  return {
    primaryRgba: `rgba(${br}, ${bg}, ${bb}, 0.30)`,
    secondaryRgba: `rgba(${sr}, ${sg}, ${sb}, 0.18)`,
    accentHex,
  }
}

export function sampleArtworkPalette(url, seed = '') {
  if (!url) return Promise.resolve(buildSeededPalette(seed))
  if (paletteCache.has(url)) return Promise.resolve(paletteCache.get(url))
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(buildSeededPalette(seed || url))
  }

  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.referrerPolicy = 'no-referrer'
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 10
        canvas.height = 10
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, 10, 10)
        const data = ctx.getImageData(0, 0, 10, 10).data

        let weightSum = 0
        let rWeighted = 0
        let gWeighted = 0
        let bWeighted = 0
        let topSample = null
        let topScore = -1

        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue
          const pr = data[i]
          const pg = data[i + 1]
          const pb = data[i + 2]
          const maxC = Math.max(pr, pg, pb)
          const minC = Math.min(pr, pg, pb)
          const chroma = maxC - minC
          const luma = 0.299 * pr + 0.587 * pg + 0.114 * pb
          // Prefer rich colorful tones without extreme dark/white clipping
          const lumaGate = luma > 22 && luma < 232 ? 1 : 0.25
          const weight = (1 + chroma / 36) * lumaGate
          rWeighted += pr * weight
          gWeighted += pg * weight
          bWeighted += pb * weight
          weightSum += weight

          const score = chroma * lumaGate
          if (score > topScore) {
            topScore = score
            topSample = [pr, pg, pb]
          }
        }

        if (weightSum === 0) throw new Error('Empty image')
        const avgR = Math.round(rWeighted / weightSum)
        const avgG = Math.round(gWeighted / weightSum)
        const avgB = Math.round(bWeighted / weightSum)
        const palette = rgbToPalette(avgR, avgG, avgB, topSample)
        paletteCache.set(url, palette)
        resolve(palette)
      } catch {
        const fallback = buildSeededPalette(seed || url)
        paletteCache.set(url, fallback)
        resolve(fallback)
      }
    }
    img.onerror = () => {
      const fallback = buildSeededPalette(seed || url)
      paletteCache.set(url, fallback)
      resolve(fallback)
    }
    img.src = url
  })
}
