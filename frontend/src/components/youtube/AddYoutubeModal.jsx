import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link2, ListMusic } from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { useLibraryStore } from '../../store/libraryStore.js'
import { useYoutubeStore } from '../../store/youtubeStore.js'
import { detectYoutubeUrlType, validateYoutubeUrl } from '../../utils/youtube.js'
import { Button, ErrorMessage, Input, Modal, ProgressBar, Tabs } from '../ui'

const MODE_TABS = [
  { label: 'Add Song', value: 'single' },
  { label: 'Import Playlist', value: 'playlist' },
]

export function AddYoutubeModal({ isOpen, onClose, onSuccess, initialUrl = '' }) {
  const saveTrack = useYoutubeStore((state) => state.saveTrack)
  const fetchLibrary = useLibraryStore((state) => state.fetchLibrary)
  const toast = useToast()

  const [manualMode, setManualMode] = useState(null)
  const mode =
    manualMode ||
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
          ? { channel: values.channel.trim() }
          : {}),
      })

      fetchLibrary().catch(() => {})

      if (result.type === 'playlist') {
        const added = result.addedCount || 0
        const total = result.totalCount || added
        setImportSummary({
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

      toast.success(
        result.duplicate ? 'Already in library' : 'YouTube track saved',
        result.track?.title || 'Saved',
      )
      onSuccess?.(result)
      handleClose()
    } catch (error) {
      setSubmitError(error?.message || 'Failed to save YouTube link.')
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={mode === 'playlist' ? 'Import YouTube Playlist' : 'Add Song from YouTube'}
      description="Paste a link and Echo extracts cleaned song metadata directly into your library."
      footer={
        importSummary ? (
          <Button onClick={handleClose}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={handleClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" form="echo-youtube-form" isLoading={isSubmitting}>
              {mode === 'playlist'
                ? isSubmitting
                  ? 'Importing songs...'
                  : 'Import songs'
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
            }
          }}
        />

        {importSummary ? (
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
                  if (detected) setMode(detected)
                },
                validate: (val) => validateYoutubeUrl(val, mode),
              })}
            />

            {mode === 'playlist' && isSubmitting && (
              <div className="space-y-1.5 rounded-xl border border-echo-border bg-echo-surface/60 p-3">
                <p className="text-xs font-medium text-echo-text">Importing playlist...</p>
                <ProgressBar value={65} color="primary" size="sm" />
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
