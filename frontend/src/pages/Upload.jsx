import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, FileAudio, ImagePlus, Link2, Music2, Trash2, Upload as UploadIcon, Video, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AddYoutubeModal } from '../components/youtube/AddYoutubeModal'
import {
  Button,
  Card,
  ErrorMessage,
  Input,
  PageHeader,
  ProgressBar,
} from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { useSongStore } from '../store/songStore.js'
import { resolveArtworkUrl } from '../utils/artwork.js'
import { cn } from '../utils/cn'
import {
  formatDuration,
  formatFileSize,
  parseFilenamePreview,
  validateAudioFile,
  validateCoverImageFile,
} from '../utils/format'
import { getEchoMediaPlugin, isNativeAndroid } from '../utils/nativeBridge.js'
import { consumeShareIntent, subscribeShareIntents } from '../utils/shareIntent.js'

export function Upload() {
  const { user } = useAuth()
  const isUploading = useSongStore((state) => state.isUploading)
  const uploadProgress = useSongStore((state) => state.uploadProgress)
  const uploadSong = useSongStore((state) => state.uploadSong)
  const uploadNativeSong = useSongStore((state) => state.uploadNativeSong)
  const toast = useToast()

  const fileInputRef = useRef(null)
  const coverInputRef = useRef(null)
  const coverPreviewUrlRef = useRef('')
  const sharedHandlerRef = useRef(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isCoverDragging, setIsCoverDragging] = useState(false)
  const [selectedFile, setSelectedFile] = useState(null)
  const [nativeAudio, setNativeAudio] = useState(null)
  const [coverFile, setCoverFile] = useState(null)
  const [coverPreviewUrl, setCoverPreviewUrl] = useState('')
  const [coverError, setCoverError] = useState(null)
  const [durationPreview, setDurationPreview] = useState(0)
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [album, setAlbum] = useState('')
  const [validationError, setValidationError] = useState(null)
  const [uploadedSong, setUploadedSong] = useState(null)
  const [isYoutubeModalOpen, setIsYoutubeModalOpen] = useState(false)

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

  const handleNativeAudioMeta = (meta) => {
    setUploadedSong(null)
    const candidate = {
      name: meta.fileName || 'track.mp3',
      size: Number(meta.size) || 0,
      type: meta.mimeType || 'audio/mpeg',
    }
    const err = validateAudioFile(candidate)
    if (err) {
      setValidationError(err)
      setSelectedFile(null)
      setNativeAudio(null)
      setDurationPreview(0)
      return
    }
    const parsed = parseFilenamePreview(candidate.name)
    setValidationError(null)
    setSelectedFile(null)
    setNativeAudio({
      fileUri: meta.fileUri,
      name: candidate.name,
      size: candidate.size,
      type: candidate.type,
    })
    setTitle(parsed.title)
    setArtist(parsed.artist)
    setAlbum('')
    setDurationPreview(0)
  }

  const handleFileSelect = (file) => {
    setUploadedSong(null)
    const err = validateAudioFile(file)
    if (err) {
      setValidationError(err)
      setSelectedFile(null)
      setNativeAudio(null)
      setDurationPreview(0)
      return
    }

    const parsed = parseFilenamePreview(file.name)
    setValidationError(null)
    setNativeAudio(null)
    setSelectedFile(file)
    setTitle(parsed.title)
    setArtist(parsed.artist)
    setAlbum('')
    probeAudioDuration(file)
  }

  useEffect(() => {
    sharedHandlerRef.current = handleNativeAudioMeta
  })

  useEffect(() => {
    const consumePendingAudio = () => {
      const shared = consumeShareIntent('audio')
      if (!shared?.fileUri) return
      sharedHandlerRef.current?.(shared)
    }

    consumePendingAudio()
    return subscribeShareIntents((payload) => {
      if (payload?.type === 'audio') consumePendingAudio()
    })
  }, [])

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
    setNativeAudio(null)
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

  const handleBrowseClick = async () => {
    if (isUploading) return
    if (isNativeAndroid()) {
      const plugin = getEchoMediaPlugin()
      if (plugin) {
        try {
          const picked = await plugin.pickAudioFile()
          if (picked && !picked.cancelled && picked.fileUri) {
            handleNativeAudioMeta(picked)
          }
          return
        } catch {
          // Fallback to hidden file input if native picker errors
        }
      }
    }
    fileInputRef.current?.click()
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!selectedFile && !nativeAudio) {
      setValidationError('Please select an audio file to upload.')
      return
    }

    try {
      let song
      if (nativeAudio) {
        song = await uploadNativeSong({
          fileUri: nativeAudio.fileUri,
          fileName: nativeAudio.name,
          mimeType: nativeAudio.type,
          fileSize: nativeAudio.size,
          coverFile,
          title: title.trim(),
          artist: artist.trim(),
          album: album.trim(),
        })
      } else {
        const formData = new FormData()
        formData.append('audio', selectedFile)
        if (coverFile) formData.append('coverImage', coverFile)
        if (title.trim()) formData.append('title', title.trim())
        if (artist.trim()) formData.append('artist', artist.trim())
        if (album.trim()) formData.append('album', album.trim())
        song = await uploadSong(formData)
      }
      setUploadedSong(song)
      toast.success('Upload complete', `${song.title} added to your library and Browse Songs.`)
      clearSelection()
    } catch (err) {
      const message = err?.message || 'Upload failed. Please try again.'
      setValidationError(message)
      toast.error('Upload failed', message)
    }
  }

  const activeAudio = selectedFile || nativeAudio

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Upload Music"
        description="Help build Echo's community music library. Upload songs with correct artist details and become an early Echo contributor."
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
            onClick={handleBrowseClick}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !isUploading) {
                e.preventDefault()
                handleBrowseClick()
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

          {activeAudio && (
            <div className="space-y-5 rounded-2xl border border-echo-border bg-echo-surface/70 p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3 border-b border-echo-border pb-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-echo-secondary/15 text-echo-secondary">
                    <FileAudio className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-echo-text">
                      {activeAudio.name}
                    </p>
                    <p className="text-xs text-echo-muted">
                      {formatFileSize(activeAudio.size)} · {activeAudio.type || 'Audio'}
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
                      <dt className="text-xs text-echo-muted">Original Artist</dt>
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
                  label="Song title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Track title"
                  disabled={isUploading}
                />
                <Input
                  label="Original artist"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  placeholder="e.g. Arijit Singh"
                  hint={`Credited separately from contributor (${user?.name || 'you'})`}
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

              <div className="rounded-xl border border-echo-border/80 bg-echo-surface/60 px-3.5 py-2.5 text-xs text-echo-muted">
                <span className="font-semibold text-echo-text">Metadata Quality Check: </span>
                {title.trim().length >= 2 &&
                artist.trim().length >= 2 &&
                !['unknown', 'unknown artist', 'various', 'various artists', 'n/a', 'none'].includes(
                  artist.trim().toLowerCase(),
                )
                  ? 'Ready for Global Library listing upon upload.'
                  : 'Include a real artist name so this track qualifies for Echo Global Library (incomplete tracks save privately until updated).'}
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
                src={resolveArtworkUrl(uploadedSong.coverImage)}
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
                {uploadedSong.artist} · {formatFileSize(uploadedSong.fileSize)} · Uploaded to Echo by{' '}
                {uploadedSong.uploadedBy?.name || user?.name || 'you'}
              </p>
              {uploadedSong.visibility === 'private' && (
                <p className="mt-0.5 text-[11px] text-echo-highlight">
                  Saved to your Library only — add real artist details in Song Details to publish globally.
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`${ROUTES.SONG_DETAIL}/${uploadedSong._id || uploadedSong.id}`}>
              <Button variant="outline" size="sm">Song Details</Button>
            </Link>
            <Link to={ROUTES.BROWSE}>
              <Button variant="outline" size="sm">Browse Songs</Button>
            </Link>
            <Link to={ROUTES.LIBRARY}>
              <Button variant="secondary" size="sm">Open in Library</Button>
            </Link>
          </div>
        </Card>
      )}

      <Card
        variant="glass"
        className="flex flex-col gap-4 border-echo-border/80 bg-gradient-to-r from-echo-highlight/5 via-echo-surface/70 to-echo-primary/5 p-5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-echo-highlight/15 text-echo-highlight">
            <Video className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-echo-text">
                Don&apos;t have an audio file? Share a YouTube URL instead
              </h2>
              <span className="rounded-full bg-echo-highlight/15 px-2 py-0.5 text-[10px] font-medium text-echo-highlight">
                ▶ Community Links
              </span>
            </div>
            <p className="text-xs text-echo-muted">
              Paste a YouTube song or playlist link to share it with Echo listeners for in-app playback — kept separate from Echo Library audio.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<Link2 className="h-3.5 w-3.5" />}
            onClick={() => setIsYoutubeModalOpen(true)}
          >
            Share YouTube Link
          </Button>
          <Link to={ROUTES.YOUTUBE}>
            <Button type="button" variant="outline" size="sm">
              Community Links
            </Button>
          </Link>
        </div>
      </Card>

      <AddYoutubeModal
        isOpen={isYoutubeModalOpen}
        onClose={() => setIsYoutubeModalOpen(false)}
      />
    </section>
  )
}
