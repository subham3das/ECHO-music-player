import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion, Reorder } from 'framer-motion'
import {
  ArrowUpToLine,
  Check,
  GripVertical,
  ListMusic,
  Loader2,
  MessageSquareQuote,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { useLibraryStore } from '../../store/libraryStore.js'
import { usePlayerStore } from '../../store/playerStore.js'
import { useYoutubeStore } from '../../store/youtubeStore.js'
import { saveEchoMixTrackToEcho, toEchoMixPlayerTrack } from '../../utils/autoMix.js'
import { cn } from '../../utils/cn'
import { formatDuration } from '../../utils/format'
import { isMongoObjectId } from '../../utils/mongoId.js'
import { enqueueTrackWithFeedback } from '../../utils/queueFeedback.js'
import { getTrackSourceType } from '../../utils/trackSource.js'
import { Button } from '../ui'
import { PlayerArtwork } from './PlayerArtwork'

const PANEL_TABS = [
  { id: 'queue', label: 'Queue', icon: ListMusic },
  { id: 'lyrics', label: 'Lyrics', icon: MessageSquareQuote },
  { id: 'similar', label: 'Similar', icon: Sparkles },
]

export function DesktopRightPanel({ activeTab, onChangeTab }) {
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const currentSourceType = usePlayerStore((state) => state.currentSourceType)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const queue = usePlayerStore((state) => state.queue)
  const play = usePlayerStore((state) => state.play)
  const addToQueue = usePlayerStore((state) => state.addToQueue)
  const playNext = usePlayerStore((state) => state.playNext)
  const removeFromQueue = usePlayerStore((state) => state.removeFromQueue)
  const reorderQueue = usePlayerStore((state) => state.reorderQueue)
  const jumpToQueueIndex = usePlayerStore((state) => state.jumpToQueueIndex)
  const clearQueue = usePlayerStore((state) => state.clearQueue)

  const libraryTracks = useLibraryStore((state) => state.tracks)
  const hasLoadedLibrary = useLibraryStore((state) => state.hasLoaded)
  const fetchLibrary = useLibraryStore((state) => state.fetchLibrary)

  const youtubeTracks = useYoutubeStore((state) => state.tracks)
  const hasLoadedYoutube = useYoutubeStore((state) => state.hasLoaded)
  const fetchYoutubeTracks = useYoutubeStore((state) => state.fetchTracks)
  const echoMix = useYoutubeStore((state) => state.echoMix)
  const isEchoMixLoading = useYoutubeStore((state) => state.isEchoMixLoading)
  const fetchEchoMix = useYoutubeStore((state) => state.fetchEchoMix)

  const toast = useToast()
  const [pickerOpen, setPickerOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [savingYtId, setSavingYtId] = useState('')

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
    if (activeSource === 'youtube' && !hasLoadedYoutube) {
      fetchYoutubeTracks().catch(() => {})
    } else if (activeSource === 'uploaded' && !hasLoadedLibrary) {
      fetchLibrary().catch(() => {})
    }
  }, [activeSource, hasLoadedLibrary, hasLoadedYoutube, fetchLibrary, fetchYoutubeTracks])

  useEffect(() => {
    if (activeTab === 'similar' && echoMix.length === 0 && !isEchoMixLoading) {
      fetchEchoMix({ excludeYoutubeId: currentTrack?.youtubeId || '' }).catch(() => {})
    }
  }, [activeTab, echoMix.length, isEchoMixLoading, fetchEchoMix, currentTrack?.youtubeId])

  const excludedIds = useMemo(() => {
    const ids = new Set()
    const cid = currentTrack?.id || currentTrack?._id
    if (cid) ids.add(cid)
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

  const pickerResults = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase()
    if (!needle) return sourcePool.slice(0, 12)
    return sourcePool
      .filter(
        (t) =>
          (t.title || '').toLowerCase().includes(needle) ||
          (t.artist || '').toLowerCase().includes(needle),
      )
      .slice(0, 12)
  }, [sourcePool, searchQuery])

  const sameSourceRecs = useMemo(() => sourcePool.slice(0, 5), [sourcePool])

  const mixRecommendations = useMemo(
    () =>
      (echoMix || [])
        .map((item) => toEchoMixPlayerTrack(item))
        .filter((t) => t && t.youtubeId !== currentTrack?.youtubeId)
        .slice(0, 8),
    [echoMix, currentTrack?.youtubeId],
  )

  const handleSaveToEcho = async (track) => {
    const key = track.youtubeId || track.id
    setSavingYtId(key)
    try {
      await saveEchoMixTrackToEcho(track)
      toast.success('Added to Echo', `${track.title} saved to Community Links.`)
    } catch {
      toast.error('Save failed', 'Could not add song to Echo.')
    } finally {
      setSavingYtId('')
    }
  }

  return (
    <aside className="flex h-[min(70vh,560px)] w-full flex-col overflow-hidden rounded-3xl border border-white/12 bg-black/35 backdrop-blur-2xl shadow-2xl shadow-black/40">
      {/* Tabs Header */}
      <div className="flex items-center gap-1 border-b border-white/10 p-2">
        {PANEL_TABS.map((tab) => {
          const Icon = tab.icon
          const selected = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={cn(
                'relative flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-semibold transition-colors',
                selected ? 'text-white' : 'text-white/60 hover:text-white/90',
              )}
            >
              {selected && (
                <motion.span
                  layoutId="desktop-right-tab-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-2xl bg-white/14 shadow-inner"
                />
              )}
              <Icon className="relative z-10 h-3.5 w-3.5" />
              <span className="relative z-10">{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* Panel Body */}
      <div className="flex-1 overflow-y-auto p-4 [scrollbar-width:thin]">
        <AnimatePresence mode="wait">
          {activeTab === 'queue' && (
            <motion.div
              key="panel-queue"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="space-y-4"
            >
              {currentTrack && (
                <div className="rounded-2xl border border-white/15 bg-white/8 p-3">
                  <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-white/60">
                    <span>Now Playing</span>
                    <span className="flex items-center gap-1 text-emerald-300">
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full bg-emerald-400',
                          isPlaying && 'animate-pulse',
                        )}
                      />
                      {isPlaying ? 'Playing' : 'Paused'}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <PlayerArtwork track={currentTrack} size="sm" spinning spinActive={isPlaying} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-white">{currentTrack.title}</p>
                      <p className="truncate text-xs text-white/65">
                        {currentTrack.artist || 'Unknown Artist'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-white/60">
                  Next Up ({scopedQueue.length})
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPickerOpen((prev) => !prev)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/90 hover:bg-white/16"
                  >
                    {pickerOpen ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                    <span>{pickerOpen ? 'Done' : 'Add'}</span>
                  </button>
                  {scopedQueue.length > 0 && (
                    <button
                      type="button"
                      onClick={clearQueue}
                      className="cursor-pointer rounded-full px-2 py-1 text-[11px] font-medium text-white/55 hover:bg-white/10 hover:text-white"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {pickerOpen && (
                <div className="space-y-2 rounded-2xl border border-white/12 bg-black/35 p-2.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/50" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={`Search ${activeSource === 'youtube' ? 'YouTube' : 'Echo'} songs...`}
                      className="h-8 w-full rounded-xl border border-white/12 bg-white/5 pl-8 pr-2.5 text-xs text-white placeholder:text-white/45 focus:border-white/35 focus:outline-none"
                    />
                  </div>
                  <ul className="max-h-40 space-y-1 overflow-y-auto">
                    {pickerResults.map((track) => {
                      const tid = track.id || track._id
                      return (
                        <li
                          key={tid}
                          className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 hover:bg-white/8"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <PlayerArtwork track={track} size="sm" className="h-7 w-7 rounded-md" />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-white">{track.title}</p>
                              <p className="truncate text-[10px] text-white/55">{track.artist}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => enqueueTrackWithFeedback(toast, addToQueue, track, 'queue')}
                            aria-label={`Add ${track.title} to queue`}
                            className="cursor-pointer rounded-full bg-white/12 p-1.5 text-white hover:bg-white/22"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              {scopedQueue.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 px-4 py-8 text-center">
                  <p className="text-xs text-white/60">
                    Queue is empty. Add songs or explore Similar Songs.
                  </p>
                </div>
              ) : (
                <Reorder.Group
                  axis="y"
                  values={scopedQueue}
                  onReorder={reorderQueue}
                  className="space-y-1.5"
                >
                  {scopedQueue.map((track, idx) => {
                    const tid = track.id || track._id
                    return (
                      <Reorder.Item
                        key={tid}
                        value={track}
                        className="group flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-2 hover:bg-white/[0.09]"
                      >
                        <span
                          aria-label="Drag to reorder"
                          className="cursor-grab text-white/35 group-hover:text-white/70 active:cursor-grabbing"
                        >
                          <GripVertical className="h-4 w-4" />
                        </span>
                        <button
                          type="button"
                          onClick={() => jumpToQueueIndex(idx)}
                          aria-label={`Jump to ${track.title}`}
                          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-white/10 text-white hover:bg-echo-primary"
                        >
                          <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-white">{track.title}</p>
                          <p className="truncate text-[11px] text-white/60">
                            {track.artist || 'Unknown Artist'}
                            {track.duration > 0 ? ` · ${formatDuration(track.duration)}` : ''}
                          </p>
                        </div>
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => enqueueTrackWithFeedback(toast, playNext, track, 'next')}
                            aria-label={`Play ${track.title} next`}
                            title="Play next"
                            className="cursor-pointer rounded-full p-1.5 text-white/55 hover:bg-white/12 hover:text-white"
                          >
                            <ArrowUpToLine className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removeFromQueue(tid)}
                          aria-label={`Remove ${track.title}`}
                          title="Remove"
                          className="cursor-pointer rounded-full p-1.5 text-white/55 hover:bg-white/12 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </Reorder.Item>
                    )
                  })}
                </Reorder.Group>
              )}
            </motion.div>
          )}

          {activeTab === 'lyrics' && (
            <motion.div
              key="panel-lyrics"
              data-lyrics-slot="desktop"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="flex h-full min-h-[340px] flex-col items-center justify-center gap-3 px-5 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-white">
                <MessageSquareQuote className="h-5 w-5" />
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-white">Synchronized Lyrics</p>
                <p className="max-w-xs text-xs leading-relaxed text-white/60">
                  Space reserved for time-synced lyrics for{' '}
                  <span className="font-medium text-white/90">{currentTrack?.title || 'current song'}</span>.
                </p>
              </div>
            </motion.div>
          )}

          {activeTab === 'similar' && (
            <motion.div
              key="panel-similar"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="space-y-4"
            >
              {sameSourceRecs.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/60">
                    Recommended Next
                  </p>
                  <ul className="space-y-1.5">
                    {sameSourceRecs.map((track) => {
                      const tid = track.id || track._id
                      return (
                        <li
                          key={`sim-${tid}`}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-2 hover:bg-white/[0.08]"
                        >
                          <button
                            type="button"
                            onClick={() => play(track, sameSourceRecs)}
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                          >
                            <PlayerArtwork track={track} size="sm" className="h-9 w-9 rounded-xl" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-white">{track.title}</p>
                              <p className="truncate text-[11px] text-white/60">
                                {track.artist || 'Unknown Artist'}
                              </p>
                            </div>
                          </button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => enqueueTrackWithFeedback(toast, addToQueue, track, 'queue')}
                            aria-label={`Add ${track.title} to queue`}
                            className="h-8 w-8 rounded-full text-white/75 hover:bg-white/12 hover:text-white"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </Button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/60">
                    Echo Mix Discovery
                  </p>
                  <button
                    type="button"
                    disabled={isEchoMixLoading}
                    onClick={() =>
                      fetchEchoMix({
                        refresh: true,
                        excludeYoutubeId: currentTrack?.youtubeId || '',
                      }).catch(() => {})
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/85 hover:bg-white/16 disabled:opacity-50"
                  >
                    <RefreshCw className={cn('h-3 w-3', isEchoMixLoading && 'animate-spin')} />
                    <span>Refresh</span>
                  </button>
                </div>

                {isEchoMixLoading && mixRecommendations.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-xs text-white/60">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Mixing recommendations...</span>
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {mixRecommendations.map((track) => {
                      const isSaved = isMongoObjectId(track.id)
                      const isSaving = savingYtId === (track.youtubeId || track.id)
                      return (
                        <li
                          key={`mix-${track.youtubeId || track.id}`}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-2 hover:bg-white/[0.08]"
                        >
                          <button
                            type="button"
                            onClick={() => play(track, mixRecommendations)}
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                          >
                            <PlayerArtwork track={track} size="sm" className="h-9 w-9 rounded-xl" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-white">{track.title}</p>
                              <p className="truncate text-[11px] text-white/60">
                                {track.artist || 'YouTube'}
                              </p>
                            </div>
                          </button>

                          {isSaved ? (
                            <span
                              title="Saved in Echo"
                              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-1 text-[10px] font-semibold text-emerald-300"
                            >
                              <Check className="h-3 w-3" />
                              <span>In Echo</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleSaveToEcho(track)}
                              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-echo-primary px-2.5 py-1 text-[10px] font-semibold text-white hover:opacity-90 disabled:opacity-60"
                            >
                              <Plus className="h-3 w-3" />
                              <span>{isSaving ? '...' : 'Echo'}</span>
                            </button>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </aside>
  )
}
