let pendingShare = null
const listeners = new Set()

export function pushShareIntent(payload) {
  if (!payload || !payload.type) return
  pendingShare = payload
  listeners.forEach((listener) => {
    try {
      listener(payload)
    } catch {
      // Ignore individual subscriber errors
    }
  })
}

export function peekShareIntent(expectedType) {
  if (!pendingShare) return null
  if (expectedType && pendingShare.type !== expectedType) return null
  return pendingShare
}

export function consumeShareIntent(expectedType) {
  const match = peekShareIntent(expectedType)
  if (!match) return null
  pendingShare = null
  return match
}

export function subscribeShareIntents(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
