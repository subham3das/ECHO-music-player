export function enqueueTrackWithFeedback(toast, actionFn, track, mode = 'queue') {
  const result = actionFn(track)
  if (result?.rejected) {
    const msg = result.message || 'Switch player to add this song.'
    if (toast?.warning) {
      toast.warning(msg)
    } else {
      toast?.error?.(msg)
    }
    return result
  }
  if (result?.added) {
    toast?.info?.(mode === 'next' ? 'Playing next' : 'Added to queue', track?.title)
  } else {
    toast?.info?.('Already in queue', track?.title)
  }
  return result
}
