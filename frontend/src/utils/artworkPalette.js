const DEFAULT_PALETTE = {
  primaryRgba: 'rgba(124, 58, 237, 0.24)',
  secondaryRgba: 'rgba(6, 182, 212, 0.16)',
  accentHex: '#7C3AED',
}

const CURATED_HUES = [262, 192, 328, 222, 158, 28, 286, 174]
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
  const h2 = (h + 42) % 360
  return {
    primaryRgba: `hsla(${h}, 76%, 56%, 0.26)`,
    secondaryRgba: `hsla(${h2}, 82%, 54%, 0.18)`,
    accentHex: hslToHex(h, 74, 62),
  }
}

export function getCachedPalette(url) {
  return url && paletteCache.has(url) ? paletteCache.get(url) : null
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
        canvas.width = 8
        canvas.height = 8
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, 8, 8)
        const data = ctx.getImageData(0, 0, 8, 8).data
        let r = 0
        let g = 0
        let b = 0
        let count = 0
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue
          r += data[i]
          g += data[i + 1]
          b += data[i + 2]
          count += 1
        }
        if (count === 0) throw new Error('Empty image')
        r = Math.round(r / count)
        g = Math.round(g / count)
        b = Math.round(b / count)
        const max = Math.max(r, g, b, 1)
        const boost = max < 110 ? 130 / max : 1
        const br = Math.min(255, Math.round(r * boost))
        const bg = Math.min(255, Math.round(g * boost))
        const bb = Math.min(255, Math.round(b * boost))
        const palette = {
          primaryRgba: `rgba(${br}, ${bg}, ${bb}, 0.28)`,
          secondaryRgba: `rgba(${Math.min(255, bg + 20)}, ${Math.min(255, bb + 30)}, ${br}, 0.16)`,
          accentHex: `#${br.toString(16).padStart(2, '0')}${bg.toString(16).padStart(2, '0')}${bb.toString(16).padStart(2, '0')}`,
        }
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
