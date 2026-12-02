import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, FileAudio, ImagePlus, Music2, Trash2, Upload as UploadIcon, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  Button,
  Card,
  ErrorMessage,
  Input,
  PageHeader,
  ProgressBar,
} from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useToast } from '../hooks/useToast'
import { useSongStore } from '../store/songStore.js'
import { cn } from '../utils/cn'
import {
  formatDuration,
  formatFileSize,
  parseFilenamePreview,
  validateAudioFile,
  validateCoverImageFile,
} from '../utils/format'

export function Upload() {
  const isUploading = useSongStore((state) => state.isUploading)
  const uploadProgress = useSongStore((state) => state.uploadProgress)
  const uploadSong = useSongStore((state) => state.uploadSong)
  const toast = useToast()

  const fileInputRef = useRef(null)
  const coverInputRef = useRef(null)
  const coverPreviewUrlRef = useRef('')
  const [isDragging, setIsDragging] = useState(false)
  const [isCoverDragging, setIsCoverDragging] = useState(false)
  const [selectedFile, setSelectedFile] = useState(null)
  const [coverFile, setCoverFile] = useState(null)
  const [coverPreviewUrl, setCoverPreviewUrl] = useState('')
  const [coverError, setCoverError] = useState(null)
  const [durationPreview, setDurationPreview] = useState(0)
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [album, setAlbum] = useState('')
  const [validationError, setValidationError] = useState(null)
  const [uploadedSong, setUploadedSong] = useState(null)

  useEffect(() => {
    return () => {
      if (coverPreviewUrlRef.current) {
        URL.revokeObjectURL(coverPreviewUrlRef.current)
      }
    }
  }, [])

  const revokeCoverPreview = () => {
    if (coverPreviewUrlRef.current) {
      URL.revokeObjectURL(coverPreviewUrlRef.current)
      coverPreviewUrlRef.current = ''
    }
  }

  const probeAudioDuration = (file) => {
    if (!file || typeof Audio === 'undefined') {
      setDurationPreview(0)
      return
    }
    const audioUrl = URL.createObjectURL(file)
    const audio = new Audio()
    audio.preload = 'metadata'
    const cleanup = () => {
      audio.src = ''
      URL.revokeObjectURL(audioUrl)
    }
    audio.onloadedmetadata = () => {
      setDurationPreview(Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0)
      cleanup()
    }
    audio.onerror = cleanup
    audio.src = audioUrl
  }

  const handleFileSelect = (file) => {
    setUploadedSong(null)
    const err = validateAudioFile(file)
    if (err) {
      setValidationError(err)
      setSelectedFile(null)
      setDurationPreview(0)
      return
    }

    const parsed = parseFilenamePreview(file.name)
    setValidationError(null)
    setSelectedFile(file)
    setTitle(parsed.title)
    setArtist(parsed.artist)
    setAlbum('')
    probeAudioDuration(file)
  }

  const handleCoverSelect = (file) => {
    const err = validateCoverImageFile(file)
    if (err) {
      setCoverError(err)
      return
    }
    revokeCoverPreview()
    const nextUrl = URL.createObjectURL(file)
    coverPreviewUrlRef.current = nextUrl
    setCoverError(null)
    setCoverFile(file)
    setCoverPreviewUrl(nextUrl)
  }

  const handleDrop = (event) => {
    event.preventDefault()
    setIsDragging(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped) handleFileSelect(dropped)
  }

  const clearSelection = () => {
    revokeCoverPreview()
    setSelectedFile(null)
    setCoverFile(null)
    setCoverPreviewUrl('')
    setCoverError(null)
    setDurationPreview(0)
    setTitle('')
    setArtist('')
    setAlbum('')
    setValidationError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (coverInputRef.current) coverInputRef.current.value = ''
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!selectedFile) {
      setValidationError('Please select an audio file to upload.')
      return
    }

    const formData = new FormData()
    formData.append('audio', selectedFile)
    if (coverFile) formData.append('coverImage', coverFile)
    if (title.trim()) formData.append('title', title.trim())
    if (artist.trim()) formData.append('artist', artist.trim())
    if (album.trim()) formData.append('album', album.trim())

    try {
      const song = await uploadSong(formData)
      setUploadedSong(song)
      toast.success('Upload complete', `${song.title} added to your library.`)
      clearSelection()
    } catch (err) {
      const message = err?.message || 'Upload failed. Please try again.'
      setValidationError(message)
      toast.error('Upload failed', message)
    }
  }

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Upload Music"
        description="Add mp3, wav, flac, or m4a tracks up to 100MB to your personal Echo library."
        actions={
          <Link to={ROUTES.LIBRARY}>
            <Button variant="outline">Back to Library</Button>
          </Link>
        }
      />

      <Card variant="glass" className="p-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          <ErrorMessage message={validationError} />

          <div
            role="button"
            tabIndex={0}
            onClick={() => !isUploading && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !isUploading) {
                e.preventDefault()
                fileInputRef.current?.click()
              }
            }}
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={cn(
              'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors cursor-pointer',
              isDragging
                ? 'border-echo-primary bg-echo-primary/10'
                : 'border-echo-border hover:border-echo-text/25 hover:bg-[var(--echo-hover)]',
              isUploading && 'pointer-events-none opacity-60',
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,.wav,.flac,.m4a,audio/*"
              className="hidden"
              onChange={(e) => {
                const chosen = e.target.files?.[0]
                if (chosen) handleFileSelect(chosen)
              }}
            />

            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-echo-primary/15 text-echo-primary">
              <UploadIcon className="h-6 w-6" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-echo-text">
              Drop audio file here or click to browse
            </h2>
            <p className="mt-1 text-xs text-echo-muted">
              Supported formats: MP3, WAV, FLAC, M4A · Max size: 100MB
            </p>
          </div>

          {selectedFile && (
            <div className="space-y-5 rounded-2xl border border-echo-border bg-echo-surface/70 p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3 border-b border-echo-border pb-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-echo-secondary/15 text-echo-secondary">
                    <FileAudio className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-echo-text">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-echo-muted">
                      {formatFileSize(selectedFile.size)} · {selectedFile.type || 'Audio'}
                    </p>
                  </div>
                </div>
                {!isUploading && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={clearSelection}
                    aria-label="Remove selected file"
                    className="h-8 w-8 shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>

              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-echo-muted">
                  Song Preview
                </p>

                <div className="flex flex-col gap-4 rounded-2xl border border-echo-border bg-echo-bg/60 p-4 sm:flex-row sm:items-center">
                  <div className="flex flex-col items-center gap-2.5 shrink-0">
                    <div
                      onDragOver={(e) => {
                        e.preventDefault()
                        setIsCoverDragging(true)
                      }}
                      onDragLeave={() => setIsCoverDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault()
                        setIsCoverDragging(false)
                        const droppedImg = e.dataTransfer.files?.[0]
                        if (droppedImg) handleCoverSelect(droppedImg)
                      }}
                      className={cn(
                        'relative h-28 w-28 overflow-hidden rounded-2xl border bg-gradient-to-br from-echo-primary/20 via-echo-surface to-echo-secondary/20',
                        isCoverDragging ? 'border-echo-primary ring-2 ring-echo-primary/40' : 'border-echo-border',
                      )}
                    >
                      {coverPreviewUrl ? (
                        <img
                          src={coverPreviewUrl}
                          alt="Cover artwork preview"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-echo-muted">
                          <Music2 className="h-8 w-8" />
                          <span className="text-[10px]">Default Cover</span>
                        </div>
                      )}
                    </div>

                    <input
                      ref={coverInputRef}
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const chosenImg = e.target.files?.[0]
                        if (chosenImg) handleCoverSelect(chosenImg)
                      }}
                    />

                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isUploading}
                        leftIcon={<ImagePlus className="h-3.5 w-3.5" />}
                        onClick={() => coverInputRef.current?.click()}
                      >
                        Upload Cover Image
                      </Button>
                      {coverFile && !isUploading && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label="Remove cover image"
                          onClick={() => {
                            revokeCoverPreview()
                            setCoverFile(null)
                            setCoverPreviewUrl('')
                            setCoverError(null)
                            if (coverInputRef.current) coverInputRef.current.value = ''
                          }}
                          className="h-8 w-8 text-echo-muted hover:text-echo-highlight"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                    <p className="text-center text-[11px] text-echo-muted">
                      JPG, JPEG, PNG, WEBP · Max 5 MB
                    </p>
                  </div>

                  <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
                    <div className="col-span-2 sm:col-span-1">
                      <dt className="text-xs text-echo-muted">Title</dt>
                      <dd className="truncate font-semibold text-echo-text">
                        {title.trim() || 'Untitled Track'}
                      </dd>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <dt className="text-xs text-echo-muted">Artist</dt>
                      <dd className="truncate text-echo-text">
                        {artist.trim() || 'Auto from tags'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-echo-muted">Album</dt>
                      <dd className="truncate text-echo-text">
                        {album.trim() || 'Auto from tags'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-echo-muted">Duration</dt>
                      <dd className="tabular-nums text-echo-text">
                        {durationPreview > 0 ? formatDuration(durationPreview) : 'Auto-detected'}
                      </dd>
                    </div>
                  </dl>
                </div>

                <ErrorMessage message={coverError} />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  label="Title preview"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Track title"
                  disabled={isUploading}
                />
                <Input
                  label="Artist (optional)"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  placeholder="Auto from tags"
                  disabled={isUploading}
                />
                <Input
                  label="Album (optional)"
                  value={album}
                  onChange={(e) => setAlbum(e.target.value)}
                  placeholder="Auto from tags"
                  disabled={isUploading}
                />
              </div>

              {isUploading && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs text-echo-muted">
                    <span>Uploading audio...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <ProgressBar value={uploadProgress} color="secondary" />
                </div>
              )}

              <div className="flex justify-end">
                <Button type="submit" isLoading={isUploading} leftIcon={<UploadIcon className="h-4 w-4" />}>
                  {isUploading ? 'Uploading...' : 'Upload Track'}
                </Button>
              </div>
            </div>
          )}
        </form>
      </Card>

      {uploadedSong && (
        <Card variant="glass" className="flex flex-col gap-4 border-echo-secondary/40 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            {uploadedSong.coverImage ? (
              <img
                src={uploadedSong.coverImage}
                alt={uploadedSong.title}
                className="h-11 w-11 rounded-xl border border-echo-border object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-echo-secondary/15 text-echo-secondary">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            )}
            <div>
              <p className="text-sm font-semibold text-echo-text">{uploadedSong.title}</p>
              <p className="text-xs text-echo-muted">
                {uploadedSong.artist} · {formatFileSize(uploadedSong.fileSize)}
              </p>
            </div>
          </div>
          <Link to={ROUTES.LIBRARY}>
            <Button variant="secondary" size="sm">Open in Library</Button>
          </Link>
        </Card>
      )}
    </section>
  )
}
