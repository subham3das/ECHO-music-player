// Lightweight cross-platform tactile feedback (Android WebView + supported browsers).
export function triggerHaptic(intensity = 'light') {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  try {
    navigator.vibrate(intensity === 'medium' ? 14 : 8)
  } catch {
    // Ignore restricted/unsupported vibration contexts
  }
}
