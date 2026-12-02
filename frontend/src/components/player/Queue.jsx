import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowUpToLine, ListMusic, Loader2, Play, Plus, Search, Trash2, X } from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { useLibraryStore } from '../../store/libraryStore.js'
import { usePlayerStore } from '../../store/playerStore.js'
import { useYoutubeStore } from '../../store/youtubeStore.js'
import { formatDuration } from '../../utils/format'
import { isExternalTrack } from '../../utils/trackSource.js'
import { Button } from '../ui'
import { PlayerArtwork } from './PlayerArtwork'

export function Queue() {
  const isQueueOpen = usePlayerStore((state) => state.isQueueOpen)
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const queue = usePlayerStore((state) => state.queue)
  const setQueueOpen = usePlayerStore((state) => state.setQueueOpen)
  const play = usePlayerStore((state) => state.play)
  const addToQueue = usePlayerStore((state) => state.addToQueue)
  const playNext = usePlayerStore((state) => state.playNext)
  const removeFromQueue = usePlayerStore((state) => state.removeFromQueue)
  const clearQueue = usePlayerStore((state) => state.clearQueue)

  const libraryTracks = useLibraryStore((state) => state.tracks)
  const isLibraryLoading = useLibraryStore((state) => state.isLoading)
  const hasLoadedLibrary = useLibraryStore((state) => state.hasLoaded)
  const fetchLibrary = useLibraryStore((state) => state.fetchLibrary)
  const youtubeTracks = useYoutubeStore((state) => state.tracks)
  const isYoutubeLoading = useYoutubeStore((state) => state.isLoading)
  const hasLoadedYoutube = useYoutubeStore((state) => state.hasLoaded)
  const fetchYoutubeTracks = useYoutubeStore((state) => state.fetchTracks)
  const toast = useToast()

  const [pickerOpen, setPickerOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const fetchedOnceRef = useRef(false)

  useEffect(() => {
    if (!isQueueOpen) {
      fetchedOnceRef.current = false
      return
    }
    if (pickerOpen && !fetchedOnceRef.current) {
      fetchedOnceRef.current = true
      if (!hasLoadedLibrary) {
        fetchLibrary().catch(() => {})
      }
      if (!hasLoadedYoutube) {
        fetchYoutubeTracks().catch(() => {})
      }
    }
  }, [
    isQueueOpen,
    pickerOpen,
    hasLoadedLibrary,
    hasLoadedYoutube,
    fetchLibrary,
    fetchYoutubeTracks,
  ])

  const excludedIds = useMemo(() => {
    const ids = new Set()
    const currentId = currentTrack?.id || currentTrack?._id
    if (currentId) ids.add(currentId)
    for (const item of queue) {
      const id = item.id || item._id
      if (id) ids.add(id)
    }
    return ids
  }, [currentTrack, queue])

  const availableTracks = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase()
    const mergedMap = new Map()
    for (const item of [...libraryTracks, ...youtubeTracks]) {
      const id = item?.id || item?._id
      if (id && !mergedMap.has(id)) {
        mergedMap.set(id, item)
      }
    }

    return Array.from(mergedMap.values()).filter((track) => {
      const id = track.id || track._id
      if (!id || excludedIds.has(id)) return false
      if (!needle) return true
      return (
        (track.title || '').toLowerCase().includes(needle) ||
        (track.artist || '').toLowerCase().includes(needle)
      )
    })
  }, [youtubeTracks, libraryTracks, excludedIds, searchQuery])

  const handleClose = () => {
    setPickerOpen(false)
    setSearchQuery('')
    setQueueOpen(false)
  }

  const handleAddTrack = (track) => {
    addToQueue(track)
    toast.info('Added to queue', track.title)
  }

  return (
    <AnimatePresence>
      {isQueueOpen && (
        <div
          className="fixed inset-0 z-[60] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Playback queue"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="relative z-10 flex h-full w-full max-w-sm flex-col border-l border-echo-border bg-echo-bg p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-echo-border pb-4">
              <div className="flex items-center gap-2">
                <ListMusic className="h-5 w-5 text-echo-primary" />
                <h2 className="text-base font-semibold text-echo-text">Play Queue</h2>
              </div>
              <div className="flex items-center gap-1">
                {queue.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={clearQueue}>
                    Clear
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleClose}
                  aria-label="Close queue"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="mt-4 flex-1 space-y-6 overflow-y-auto pr-1">
              {currentTrack && (
                <div className="space-y-2">
                  <p className="text-xs font-medium uppercase tracking-wider text-echo-muted">
                    Now Playing
                  </p>
                  <div className="flex items-center gap-3 rounded-2xl border border-echo-primary/30 bg-echo-primary/10 p-3">
                    <PlayerArtwork track={currentTrack} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-echo-text">
                          {currentTrack.title}
                        </p>
                        <span
                          className={
                            isExternalTrack(currentTrack)
                              ? 'shrink-0 rounded bg-echo-highlight/15 px-1.5 py-0.5 text-[10px] font-medium text-echo-highlight'
                              : 'shrink-0 rounded bg-echo-secondary/15 px-1.5 py-0.5 text-[10px] font-medium text-echo-secondary'
                          }
                        >
                          {isExternalTrack(currentTrack) ? '▶ YouTube' : '🎵 Echo'}
                        </span>
                      </div>
                      <p className="truncate text-xs text-echo-muted">
                        {currentTrack.artist || 'Unknown Artist'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium uppercase tracking-wider text-echo-muted">
                    Next Up ({queue.length})
                  </p>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setPickerOpen((prev) => !prev)}
                    leftIcon={pickerOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  >
                    {pickerOpen ? 'Done' : 'Add song'}
                  </Button>
                </div>

                {pickerOpen && (
                  <div className="space-y-2.5 rounded-2xl border border-echo-border bg-echo-surface p-3">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-echo-muted" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search library songs..."
                        aria-label="Search library songs to add to queue"
                        className="h-8 w-full rounded-lg border border-echo-border bg-echo-bg pl-8 pr-2.5 text-xs text-echo-text placeholder:text-echo-muted focus:border-echo-primary focus:outline-none"
                      />
                    </div>

                    {(isLibraryLoading || isYoutubeLoading) &&
                    libraryTracks.length === 0 &&
                    youtubeTracks.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 py-5 text-xs text-echo-muted">
                        <Loader2 className="h-4 w-4 animate-spin text-echo-primary" />
                        <span>Loading songs...</span>
                      </div>
                    ) : availableTracks.length === 0 ? (
                      <p className="py-4 text-center text-xs text-echo-muted">
                        {searchQuery.trim()
                          ? 'No matching songs found.'
                          : 'No more Echo or YouTube songs available to add.'}
                      </p>
                    ) : (
                      <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                        {availableTracks.map((track) => {
                          const trackId = track.id || track._id
                          const isYt = isExternalTrack(track)
                          return (
                            <li
                              key={trackId}
                              className="flex items-center justify-between gap-2 rounded-xl border border-echo-border bg-echo-bg/60 p-2"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                <PlayerArtwork track={track} size="sm" className="h-9 w-9 rounded-lg" />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <p className="truncate text-xs font-medium text-echo-text">
                                      {track.title}
                                    </p>
                                    <span
                                      className={
                                        isYt
                                          ? 'shrink-0 rounded bg-echo-highlight/15 px-1 py-0.5 text-[9px] font-medium text-echo-highlight'
                                          : 'shrink-0 rounded bg-echo-secondary/15 px-1 py-0.5 text-[9px] font-medium text-echo-secondary'
                                      }
                                    >
                                      {isYt ? '▶ YouTube' : '🎵 Echo'}
                                    </span>
                                  </div>
                                  <p className="truncate text-[11px] text-echo-muted">
                                    {track.artist || 'Unknown Artist'}
                                  </p>
                                </div>
                              </div>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => handleAddTrack(track)}
                                aria-label={`Add ${track.title} to queue`}
                                leftIcon={<Plus className="h-3 w-3" />}
                                className="h-7 shrink-0 px-2.5 text-[11px]"
                              >
                                Add
                              </Button>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </div>
                )}

                {queue.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-echo-border p-6 text-center">
                    <p className="text-xs text-echo-muted">
                      Queue is empty. Add songs from your library.
                    </p>
                    {!pickerOpen && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setPickerOpen(true)}
                        leftIcon={<Plus className="h-3.5 w-3.5" />}
                      >
                        Add songs to queue
                      </Button>
                    )}
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {queue.map((track, idx) => {
                      const trackId = track.id || track._id
                      return (
                        <li
                          key={trackId}
                          className="flex items-center gap-2.5 rounded-xl border border-echo-border bg-echo-surface/60 p-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => play(track)}
                            aria-label={`Play ${track.title}`}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--echo-hover)] text-echo-muted hover:bg-echo-primary hover:text-white cursor-pointer"
                          >
                            <Play className="h-3.5 w-3.5 ml-0.5" />
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-sm font-medium text-echo-text">
                                {track.title}
                              </p>
                              <span
                                className={
                                  isExternalTrack(track)
                                    ? 'shrink-0 rounded bg-echo-highlight/15 px-1.5 py-0.5 text-[10px] font-medium text-echo-highlight'
                                    : 'shrink-0 rounded bg-echo-secondary/15 px-1.5 py-0.5 text-[10px] font-medium text-echo-secondary'
                                }
                              >
                                {isExternalTrack(track) ? '▶ YouTube' : '🎵 Echo'}
                              </span>
                            </div>
                            <p className="truncate text-xs text-echo-muted">
                              {track.artist || 'Unknown Artist'}
                              {track.duration > 0 ? ` · ${formatDuration(track.duration)}` : ''}
                            </p>
                          </div>

                          {idx > 0 && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => playNext(track)}
                              aria-label={`Play ${track.title} next`}
                              title="Play next"
                              className="h-8 w-8 shrink-0"
                            >
                              <ArrowUpToLine className="h-3.5 w-3.5" />
                            </Button>
                          )}

                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => removeFromQueue(trackId)}
                            aria-label={`Remove ${track.title} from queue`}
                            className="h-8 w-8 shrink-0 text-echo-muted hover:text-echo-highlight"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}
