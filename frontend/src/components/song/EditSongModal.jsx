import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Music2, Trash2, UploadCloud } from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { useSongStore } from '../../store/songStore.js'
import { resolveArtworkUrl } from '../../utils/artwork.js'
import { cn } from '../../utils/cn'
import { validateCoverImageFile } from '../../utils/format'
import { Button, ErrorMessage, Input, Modal } from '../ui'

function EditSongForm({ song, isSaving, setIsSaving, onClose, onSuccess }) {
  const updateSong = useSongStore((state) => state.updateSong)
  const toast = useToast()

  const coverInputRef = useRef(null)
  const previewUrlRef = useRef('')

  const [title, setTitle] = useState(song.title || '')
  const [artist, setArtist] = useState(song.artist || '')
  const [album, setAlbum] = useState(song.album || '')
  const [genre, setGenre] = useState(song.genre || '')
  const [year, setYear] = useState(song.year ? String(song.year) : '')
  const [coverFile, setCoverFile] = useState(null)
  const [coverPreviewUrl, setCoverPreviewUrl] = useState('')
  const [removeCover, setRemoveCover] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current)
      }
    }
  }, [])

  const revokePreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = ''
    }
  }

  const handleCoverSelect = (file) => {
    const err = validateCoverImageFile(file)
    if (err) {
      setError(err)
      return
    }
    revokePreview()
    const nextUrl = URL.createObjectURL(file)
    previewUrlRef.current = nextUrl
    setError(null)
    setRemoveCover(false)
    setCoverFile(file)
    setCoverPreviewUrl(nextUrl)
  }

  const handleRemoveCover = () => {
    revokePreview()
    setCoverFile(null)
    setCoverPreviewUrl('')
    setRemoveCover(true)
    if (coverInputRef.current) coverInputRef.current.value = ''
  }

  const currentCoverUrl = removeCover
    ? ''
    : coverPreviewUrl || resolveArtworkUrl(song)

  const handleSubmit = async (event) => {
    event.preventDefault()
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setError('Song title is required.')
      return
    }

    const songId = song.id || song._id
    const formData = new FormData()
    formData.append('title', trimmedTitle)
    formData.append('artist', artist.trim() || 'Unknown Artist')
    formData.append('album', album.trim() || 'Unknown Album')
    formData.append('genre', genre.trim())
    formData.append('year', year.trim())

    if (coverFile) {
      formData.append('coverImage', coverFile)
    } else if (removeCover) {
      formData.append('removeCover', 'true')
    }

    setIsSaving(true)
    setError(null)
    try {
      const updated = await updateSong(songId, formData)
      toast.success('Song updated', `${updated.title} details saved.`)
      onSuccess?.(updated)
      onClose()
    } catch (err) {
      const message = err?.message || 'Failed to update song.'
      setError(message)
      toast.error('Update failed', message)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form id="echo-edit-song-form" onSubmit={handleSubmit} className="space-y-4">
      <ErrorMessage message={error} />

      <div
        onDragOver={(e) => {
          e.preventDefault()
          setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setIsDragging(false)
          const dropped = e.dataTransfer.files?.[0]
          if (dropped) handleCoverSelect(dropped)
        }}
        className={cn(
          'flex flex-col items-center gap-4 rounded-2xl border-2 border-dashed p-4 transition-colors sm:flex-row',
          isDragging ? 'border-echo-primary bg-echo-primary/10' : 'border-echo-border bg-echo-bg/50',
        )}
      >
        <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-echo-border bg-gradient-to-br from-echo-primary/20 via-echo-surface to-echo-secondary/20">
          {currentCoverUrl ? (
            <img
              src={currentCoverUrl}
              alt={title || song.title || 'Song cover'}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-echo-muted">
              <Music2 className="h-7 w-7" />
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
            const chosen = e.target.files?.[0]
            if (chosen) handleCoverSelect(chosen)
          }}
        />

        <div className="flex-1 space-y-2 text-center sm:text-left">
          <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-echo-text sm:justify-start">
            <UploadCloud className="h-4 w-4 text-echo-primary" />
            <span>Drag &amp; drop cover artwork or choose an image</span>
          </div>
          <p className="text-[11px] text-echo-muted">
            Supported: jpg, jpeg, png, webp · Maximum size: 5 MB
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1 sm:justify-start">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving}
              leftIcon={<ImagePlus className="h-3.5 w-3.5" />}
              onClick={() => coverInputRef.current?.click()}
            >
              Replace Cover
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={isSaving || removeCover}
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={handleRemoveCover}
              className="text-echo-muted hover:text-echo-highlight"
            >
              Remove Cover
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label="Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Song title"
          disabled={isSaving}
          required
        />
        <Input
          label="Artist"
          value={artist}
          onChange={(e) => setArtist(e.target.value)}
          placeholder="Artist name"
          disabled={isSaving}
        />
        <Input
          label="Album"
          value={album}
          onChange={(e) => setAlbum(e.target.value)}
          placeholder="Album name"
          disabled={isSaving}
        />
        <Input
          label="Genre"
          value={genre}
          onChange={(e) => setGenre(e.target.value)}
          placeholder="Genre (optional)"
          disabled={isSaving}
        />
        <Input
          label="Year"
          type="number"
          min={1900}
          max={2100}
          value={year}
          onChange={(e) => setYear(e.target.value)}
          placeholder="Release year (optional)"
          disabled={isSaving}
        />
      </div>
    </form>
  )
}

export function EditSongModal({ song, isOpen, onClose, onSuccess }) {
  const [isSaving, setIsSaving] = useState(false)

  const handleClose = () => {
    if (!isSaving) onClose()
  }

  return (
    <Modal
      isOpen={isOpen && Boolean(song)}
      onClose={handleClose}
      title="Edit Song Details"
      description="Update cover artwork and metadata for your track."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={handleClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" form="echo-edit-song-form" isLoading={isSaving}>
            Save
          </Button>
        </>
      }
    >
      {isOpen && song && (
        <EditSongForm
          key={`${song.id || song._id}-${song.coverImage || ''}`}
          song={song}
          isSaving={isSaving}
          setIsSaving={setIsSaving}
          onClose={onClose}
          onSuccess={onSuccess}
        />
      )}
    </Modal>
  )
}
