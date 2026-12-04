import { useEffect, useState } from 'react'
import { resolveArtworkUrl } from './artwork.js'
import { buildSeededPalette, getCachedPalette, sampleArtworkPalette } from './artworkPalette.js'

export { buildSeededPalette, sampleArtworkPalette }

export function useDynamicArtworkColor(track) {
  const artwork = resolveArtworkUrl(track)
  const seed = `${track?.title || ''}:${track?.artist || ''}:${artwork}`
  const [sampled, setSampled] = useState({ url: '', palette: null })

  useEffect(() => {
    if (!artwork || getCachedPalette(artwork)) return undefined
    let active = true
    sampleArtworkPalette(artwork, seed).then((nextPalette) => {
      if (active) setSampled({ url: artwork, palette: nextPalette })
    })
    return () => {
      active = false
    }
  }, [artwork, seed])

  if (!artwork) return buildSeededPalette(seed)
  const cached = getCachedPalette(artwork)
  if (cached) return cached
  if (sampled.url === artwork && sampled.palette) return sampled.palette
  return buildSeededPalette(seed)
}
