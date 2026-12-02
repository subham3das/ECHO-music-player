import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowUpToLine, ListMusic, Loader2, Play, Plus, Search, Sparkles, Trash2, X } from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { useLibraryStore } from '../../store/libraryStore.js'
import { usePlayerStore } from '../../store/playerStore.js'
import { useYoutubeStore } from '../../store/youtubeStore.js'
import { formatDuration } from '../../utils/format'
import { enqueueTrackWithFeedback } from '../../utils/queueFeedback.js'
import { getTrackSourceType } from '../../utils/trackSource.js'
import { Button } from '../ui'
import { PlayerArtwork } from './PlayerArtwork'

function SourceBadge({ sourceType, compact = false }) {
  const isYt = sourceType === 'youtube'
  return (
    <span
      className={
        isYt
          ? `shrink-0 rounded bg-echo-highlight/15 font-medium text-echo-highlight ${compact ? 'px-1 py-0.5 text-[9px]' : 'px-1.5 py-0.5 text-[10px]'}`
          : `shrink-0 rounded bg-echo-secondary/15 font-medium text-echo-secondary ${compact ? 'px-1 py-0.5 text-[9px]' : 'px-1.5 py-0.5 text-[10px]'}`
      }
    >
      {isYt ? '▶ YouTube' : '🎵 Echo'}
    </span>
  )
}

export function Queue() {
  const isQueueOpen = usePlayerStore((state) => state.isQueueOpen)
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const currentSourceType = usePlayerStore((state) => state.currentSourceType)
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

  const activeSource =
    getTrackSourceType(currentTrack) || currentSourceType || getTrackSourceType(queue[0]) || null

  const scopedQueue = useMemo(
    () =>
      activeSource
        ? queue.filter((item) => getTrackSourceType(item) === activeSource)
        : queue,
    [queue, activeSource],
  )

  useEffect(() => {
    if (!isQueueOpen) return
    if (activeSource === 'youtube') {
      if (!hasLoadedYoutube) fetchYoutubeTracks().catch(() => {})
      return
    }
    if (activeSource === 'uploaded') {
      if (!hasLoadedLibrary) fetchLibrary().catch(() => {})
      return
    }
    if (pickerOpen) {
      if (!hasLoadedLibrary) fetchLibrary().catch(() => {})
      if (!hasLoadedYoutube) fetchYoutubeTracks().catch(() => {})
    }
  }, [
    isQueueOpen,
    pickerOpen,
    activeSource,
    hasLoadedLibrary,
    hasLoadedYoutube,
    fetchLibrary,
    fetchYoutubeTracks,
  ])

  const excludedIds = useMemo(() => {
    const ids = new Set()
    const currentId = currentTrack?.id || currentTrack?._id
    if (currentId) ids.add(currentId)
    for (const item of scopedQueue) {
      const id = item.id || item._id
      if (id) ids.add(id)
    }
    return ids
  }, [currentTrack, scopedQueue])

  const sourcePool = useMemo(() => {
    const rawPool =
      activeSource === 'youtube'
        ? youtubeTracks.filter((item) => getTrackSourceType(item) === 'youtube')
        : activeSource === 'uploaded'
          ? libraryTracks.filter((item) => getTrackSourceType(item) === 'uploaded')
          : [...libraryTracks, ...youtubeTracks]

    const unique = new Map()
    for (const item of rawPool) {
      const id = item?.id || item?._id
      if (id && !excludedIds.has(id) && !unique.has(id)) {
        unique.set(id, item)
      }
    }
    return Array.from(unique.values())
  }, [activeSource, youtubeTracks, libraryTracks, excludedIds])

  const availableTracks = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase()
    if (!needle) return sourcePool
    return sourcePool.filter(
      (track) =>
        (track.title || '').toLowerCase().includes(needle) ||
        (track.artist || '').toLowerCase().includes(needle),
    )
  }, [sourcePool, searchQuery])

  const recommendedTracks = useMemo(() => sourcePool.slice(0, 5), [sourcePool])

  const handleClose = () => {
    setPickerOpen(false)
    setSearchQuery('')
    setQueueOpen(false)
  }

  const handleAddTrack = (track) => enqueueTrackWithFeedback(toast, addToQueue, track, 'queue')

  const handlePlayNextTrack = (track) => enqueueTrackWithFeedback(toast, playNext, track, 'next')

  const queueHeading =
    activeSource === 'youtube'
      ? '▶ YouTube Queue'
      : activeSource === 'uploaded'
        ? '🎵 Echo Queue'
        : 'Play Queue'

  const isSourceLoading =
    activeSource === 'youtube'
      ? isYoutubeLoading && youtubeTracks.length === 0
      : activeSource === 'uploaded'
        ? isLibraryLoading && libraryTracks.length === 0
        : (isLibraryLoading || isYoutubeLoading) &&
          libraryTracks.length === 0 &&
          youtubeTracks.length === 0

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
                <h2 className="text-base font-semibold text-echo-text">{queueHeading}</h2>
              </div>
              <div className="flex items-center gap-1">
                {scopedQueue.length > 0 && (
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
                        <SourceBadge sourceType={getTrackSourceType(currentTrack)} />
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
                    Next Up ({scopedQueue.length})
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
                        placeholder={
                          activeSource === 'youtube'
                            ? 'Search YouTube songs...'
                            : activeSource === 'uploaded'
                              ? 'Search Echo library songs...'
                              : 'Search Echo or YouTube songs...'
                        }
                        aria-label="Search songs to add to queue"
                        className="h-8 w-full rounded-lg border border-echo-border bg-echo-bg pl-8 pr-2.5 text-xs text-echo-text placeholder:text-echo-muted focus:border-echo-primary focus:outline-none"
                      />
                    </div>

                    {isSourceLoading ? (
                      <div className="flex items-center justify-center gap-2 py-5 text-xs text-echo-muted">
                        <Loader2 className="h-4 w-4 animate-spin text-echo-primary" />
                        <span>Loading songs...</span>
                      </div>
                    ) : availableTracks.length === 0 ? (
                      <p className="py-4 text-center text-xs text-echo-muted">
                        {searchQuery.trim()
                          ? 'No matching songs found.'
                          : activeSource === 'youtube'
                            ? 'No more YouTube songs available to add.'
                            : activeSource === 'uploaded'
                              ? 'No more Echo songs available to add.'
                              : 'No more songs available to add.'}
                      </p>
                    ) : (
                      <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                        {availableTracks.map((track) => {
                          const trackId = track.id || track._id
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
                                    <SourceBadge sourceType={getTrackSourceType(track)} compact />
                                  </div>
                                  <p className="truncate text-[11px] text-echo-muted">
                                    {track.artist || 'Unknown Artist'}
                                  </p>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  onClick={() => handlePlayNextTrack(track)}
                                  aria-label={`Play ${track.title} next`}
                                  title="Play next"
                                  className="h-7 w-7"
                                >
                                  <ArrowUpToLine className="h-3 w-3" />
                                </Button>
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
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </div>
                )}

                {scopedQueue.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-echo-border p-6 text-center">
                    <p className="text-xs text-echo-muted">
                      {activeSource === 'youtube'
                        ? 'YouTube queue is empty. Add saved YouTube tracks.'
                        : activeSource === 'uploaded'
                          ? 'Echo queue is empty. Add uploaded songs from your library.'
                          : 'Queue is empty. Add songs from your library.'}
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
                    {scopedQueue.map((track, idx) => {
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
                              <SourceBadge sourceType={getTrackSourceType(track)} />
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
                              onClick={() => handlePlayNextTrack(track)}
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

              {activeSource && !pickerOpen && recommendedTracks.length > 0 && (
                <div className="space-y-2.5 border-t border-echo-border pt-4">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-echo-secondary" />
                    <p className="text-xs font-medium uppercase tracking-wider text-echo-muted">
                      {activeSource === 'youtube' ? 'Recommended YouTube Next' : 'Recommended Echo Next'}
                    </p>
                  </div>
                  <ul className="space-y-1.5">
                    {recommendedTracks.map((track) => {
                      const trackId = track.id || track._id
                      return (
                        <li
                          key={`rec-${trackId}`}
                          className="flex items-center justify-between gap-2 rounded-xl border border-echo-border bg-echo-surface/40 p-2"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <PlayerArtwork track={track} size="sm" className="h-8 w-8 rounded-lg" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-xs font-medium text-echo-text">
                                  {track.title}
                                </p>
                                <SourceBadge sourceType={getTrackSourceType(track)} compact />
                              </div>
                              <p className="truncate text-[11px] text-echo-muted">
                                {track.artist || 'Unknown Artist'}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handlePlayNextTrack(track)}
                              aria-label={`Play ${track.title} next`}
                              title="Play next"
                              className="h-7 w-7"
                            >
                              <ArrowUpToLine className="h-3 w-3" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleAddTrack(track)}
                              aria-label={`Add ${track.title} to queue`}
                              title="Add to queue"
                              className="h-7 w-7"
                            >
                              <Plus className="h-3 w-3" />
                            </Button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}
