import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { CheckCircle2, Link2, ListMusic } from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { useLibraryStore } from '../../store/libraryStore.js'
import { useYoutubeStore } from '../../store/youtubeStore.js'
import { detectYoutubeUrlType, validateYoutubeUrl } from '../../utils/youtube.js'
import { Button, ErrorMessage, Input, Modal, ProgressBar, Tabs } from '../ui'

const MODE_TABS = [
  { label: 'Add Song', value: 'single' },
  { label: 'Import Playlist', value: 'playlist' },
]

export function AddYoutubeModal({ isOpen, onClose, onSuccess, initialUrl = '', initialMode = '' }) {
  const saveTrack = useYoutubeStore((state) => state.saveTrack)
  const fetchLibrary = useLibraryStore((state) => state.fetchLibrary)
  const toast = useToast()

  const [manualMode, setManualMode] = useState(null)
  const mode =
    manualMode ||
    initialMode ||
    (initialUrl && detectYoutubeUrlType(initialUrl) === 'playlist' ? 'playlist' : 'single')
  const [submitError, setSubmitError] = useState(null)
  const [importSummary, setImportSummary] = useState(null)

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
    setManualMode(null)
    onClose()
  }

  const onSubmit = async (values) => {
    setSubmitError(null)
    setImportSummary(null)

    try {
      const result = await saveTrack({
        url: values.url.trim(),
        mode,
        ...(mode === 'single' && values.title.trim() ? { title: values.title.trim() } : {}),
        ...(mode === 'single' && values.channel.trim()
          ? { artist: values.channel.trim(), channel: values.channel.trim() }
          : {}),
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
      toast.success(
        result.duplicate ? 'Already in Library' : 'Added to Library',
        result.track?.title || 'Saved',
      )
      onSuccess?.(result)
    } catch (error) {
      setSubmitError(error?.message || 'Failed to save YouTube link.')
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={mode === 'playlist' ? 'Import YouTube Playlist' : 'Add Song from YouTube'}
      description="Save YouTube metadata to your personal library for in-app playback only."
      footer={
        importSummary ? (
          <Button onClick={handleClose}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={handleClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" form="echo-youtube-form" isLoading={isSubmitting}>
              {isSubmitting ? 'Saving...' : mode === 'playlist' ? 'Import playlist' : 'Save link'}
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
                <span>{importSummary.duplicate ? 'Already in Library' : 'Added to Library'}</span>
              </div>
              <p className="truncate text-sm font-medium text-echo-text">{importSummary.title}</p>
              {importSummary.artist && (
                <p className="truncate text-xs text-echo-muted">{importSummary.artist}</p>
              )}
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
                  : 'Plays inside Echo when the app is open in foreground'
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
                  label="Artist (optional)"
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
