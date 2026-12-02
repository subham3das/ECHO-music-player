import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { CheckCircle2, Download, Link2, ListMusic, Pause, Play } from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { useLibraryStore } from '../../store/libraryStore.js'
import { useYoutubeStore } from '../../store/youtubeStore.js'
import { isNativeAndroid } from '../../utils/nativeBridge.js'
import { detectYoutubeUrlType, validateYoutubeUrl } from '../../utils/youtube.js'
import { Button, ErrorMessage, Input, Modal, ProgressBar, Tabs } from '../ui'

const MODE_TABS = [
  { label: 'Add Song', value: 'single' },
  { label: 'Import Playlist', value: 'playlist' },
]

export function AddYoutubeModal({ isOpen, onClose, onSuccess, initialUrl = '' }) {
  const saveTrack = useYoutubeStore((state) => state.saveTrack)
  const downloadAndSyncTrack = useYoutubeStore((state) => state.downloadAndSyncTrack)
  const pauseDownload = useYoutubeStore((state) => state.pauseDownload)
  const resumeDownload = useYoutubeStore((state) => state.resumeDownload)
  const fetchLibrary = useLibraryStore((state) => state.fetchLibrary)
  const toast = useToast()

  const [manualMode, setManualMode] = useState(null)
  const mode =
    manualMode ||
    (initialUrl && detectYoutubeUrlType(initialUrl) === 'playlist' ? 'playlist' : 'single')
  const [submitError, setSubmitError] = useState(null)
  const [importSummary, setImportSummary] = useState(null)
  const [downloadStatus, setDownloadStatus] = useState(null)

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: {
      url: '',
      title: '',
      channel: '',
    },
  })

  const watchedUrl = useWatch({ control, name: 'url' })
  const detectedType = detectYoutubeUrlType(watchedUrl)

  useEffect(() => {
    if (!isOpen) return
    reset({ url: initialUrl || '', title: '', channel: '' })
  }, [isOpen, initialUrl, reset])

  const handleClose = () => {
    if (isSubmitting) return
    setSubmitError(null)
    setImportSummary(null)
    setDownloadStatus(null)
    setManualMode(null)
    onClose()
  }

  const onSubmit = async (values) => {
    setSubmitError(null)
    setImportSummary(null)
    setDownloadStatus({ state: 'PROCESSING', label: 'Preparing download', progress: 5 })

    try {
      const result =
        mode === 'single'
          ? await downloadAndSyncTrack(
              {
                url: values.url.trim(),
                mode,
                ...(values.title.trim() ? { title: values.title.trim() } : {}),
                ...(values.channel.trim() ? { artist: values.channel.trim(), channel: values.channel.trim() } : {}),
              },
              (status) => setDownloadStatus(status),
            )
          : await saveTrack({
              url: values.url.trim(),
              mode,
            })

      await fetchLibrary().catch(() => {})

      if (result.type === 'playlist') {
        const added = result.addedCount || 0
        const total = result.totalCount || added
        setImportSummary({
          type: 'playlist',
          playlistName: result.playlistName || 'YouTube Playlist',
          addedCount: added,
          totalCount: total,
          skippedCount: result.skippedCount || 0,
        })
        toast.success(
          'Playlist imported',
          `${added}/${total} songs added${result.skippedCount ? ` (${result.skippedCount} already in library)` : ''}.`,
        )
        onSuccess?.(result)
        return
      }

      setImportSummary({
        type: 'single',
        title: result.track?.title || 'YouTube Song',
        artist: result.track?.artist || '',
        duplicate: Boolean(result.duplicate),
      })
      toast.success('Added to Library', result.track?.title || 'Saved')
      onSuccess?.(result)
    } catch (error) {
      setDownloadStatus({ state: 'FAILED', label: 'Failed', progress: 0 })
      setSubmitError(error?.message || 'Failed to download YouTube song.')
    }
  }

  const isNativeSingleDownloading = isNativeAndroid() && mode === 'single' && isSubmitting && downloadStatus

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={mode === 'playlist' ? 'Import YouTube Playlist' : 'Add Song from YouTube'}
      description={
        isNativeAndroid()
          ? 'Downloads audio directly onto your device and syncs metadata to your Echo library.'
          : 'Paste a link and Echo extracts cleaned song metadata directly into your library.'
      }
      footer={
        importSummary ? (
          <Button onClick={handleClose}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={handleClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" form="echo-youtube-form" isLoading={isSubmitting}>
              {isSubmitting
                ? downloadStatus?.label || 'Preparing download'
                : mode === 'playlist'
                  ? 'Import songs'
                  : isNativeAndroid()
                    ? 'Download song'
                    : 'Save song'}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <Tabs
          items={MODE_TABS}
          activeValue={mode}
          onChange={(next) => {
            if (!isSubmitting) {
              setManualMode(next)
              setSubmitError(null)
              setImportSummary(null)
              setDownloadStatus(null)
            }
          }}
        />

        {importSummary ? (
          importSummary.type === 'playlist' ? (
            <div className="space-y-3 rounded-2xl border border-echo-secondary/35 bg-echo-secondary/10 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-echo-text">
                <ListMusic className="h-4 w-4 text-echo-secondary" />
                <span className="truncate">{importSummary.playlistName}</span>
              </div>
              <p className="text-sm text-echo-text">
                {importSummary.addedCount}/{importSummary.totalCount} songs added to your library
                {importSummary.skippedCount > 0
                  ? ` (${importSummary.skippedCount} duplicates skipped)`
                  : ''}
              </p>
              <ProgressBar
                value={importSummary.totalCount > 0 ? importSummary.addedCount : 100}
                max={importSummary.totalCount > 0 ? importSummary.totalCount : 100}
                color="secondary"
              />
            </div>
          ) : (
            <div className="space-y-2 rounded-2xl border border-echo-secondary/35 bg-echo-secondary/10 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-echo-secondary">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Added to Library</span>
              </div>
              <p className="truncate text-sm font-medium text-echo-text">{importSummary.title}</p>
              {importSummary.artist && (
                <p className="truncate text-xs text-echo-muted">{importSummary.artist}</p>
              )}
              <ProgressBar value={100} max={100} color="secondary" size="sm" />
            </div>
          )
        ) : (
          <form
            id="echo-youtube-form"
            onSubmit={handleSubmit(onSubmit)}
            className="space-y-4"
            noValidate
          >
            <ErrorMessage message={submitError} />

            <Input
              label="YouTube URL"
              type="url"
              placeholder={
                mode === 'playlist'
                  ? 'https://www.youtube.com/playlist?list=...'
                  : 'https://www.youtube.com/watch?v=... or youtu.be/...'
              }
              hint={
                detectedType
                  ? `Detected: ${detectedType === 'playlist' ? 'YouTube Playlist' : 'Single Video'}`
                  : 'Supports youtube.com/watch, youtu.be, and youtube.com/playlist'
              }
              leftIcon={<Link2 className="h-4 w-4" />}
              disabled={isSubmitting}
              error={errors.url?.message}
              {...register('url', {
                onChange: (event) => {
                  const detected = detectYoutubeUrlType(event.target.value)
                  if (detected) setManualMode(detected)
                },
                validate: (val) => validateYoutubeUrl(val, mode),
              })}
            />

            {isSubmitting && downloadStatus && (
              <div className="space-y-2 rounded-xl border border-echo-border bg-echo-surface/60 p-3">
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-echo-text">
                  <span className="inline-flex items-center gap-1.5">
                    <Download className="h-3.5 w-3.5 text-echo-primary" />
                    <span>{downloadStatus.label}</span>
                  </span>
                  <div className="flex items-center gap-2">
                    {isNativeSingleDownloading &&
                      downloadStatus.youtubeId &&
                      (downloadStatus.state === 'DOWNLOADING' || downloadStatus.state === 'PAUSED') && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadStatus.state === 'PAUSED'
                              ? resumeDownload(downloadStatus.youtubeId)
                              : pauseDownload(downloadStatus.youtubeId)
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-echo-border px-2 py-0.5 text-[11px] text-echo-text hover:bg-[var(--echo-hover)]"
                        >
                          {downloadStatus.state === 'PAUSED' ? (
                            <>
                              <Play className="h-3 w-3" />
                              Resume
                            </>
                          ) : (
                            <>
                              <Pause className="h-3 w-3" />
                              Pause
                            </>
                          )}
                        </button>
                      )}
                  </div>
                </div>
                <ProgressBar value={downloadStatus.progress || 5} color="primary" size="sm" />
              </div>
            )}

            {mode === 'single' && (
              <>
                <Input
                  label="Title (optional)"
                  placeholder="Auto-fetched if left blank"
                  disabled={isSubmitting}
                  error={errors.title?.message}
                  {...register('title')}
                />

                <Input
                  label="Channel (optional)"
                  placeholder="Auto-fetched if left blank"
                  disabled={isSubmitting}
                  error={errors.channel?.message}
                  {...register('channel')}
                />
              </>
            )}
          </form>
        )}
      </div>
    </Modal>
  )
}
