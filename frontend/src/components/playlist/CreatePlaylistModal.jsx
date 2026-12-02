import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useToast } from '../../hooks/useToast'
import { usePlaylistStore } from '../../store/playlistStore.js'
import { Button, ErrorMessage, Input, Modal } from '../ui'

export function CreatePlaylistModal({ isOpen, onClose, playlist = null, onSuccess }) {
  const isEditing = Boolean(playlist)
  const createPlaylist = usePlaylistStore((state) => state.createPlaylist)
  const updatePlaylist = usePlaylistStore((state) => state.updatePlaylist)
  const toast = useToast()

  const [submitError, setSubmitError] = useState(null)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: {
      name: '',
      description: '',
    },
  })

  useEffect(() => {
    if (!isOpen) return
    reset({
      name: playlist?.name || '',
      description: playlist?.description || '',
    })
  }, [isOpen, playlist, reset])

  const handleClose = () => {
    if (isSubmitting) return
    setSubmitError(null)
    onClose()
  }

  const onSubmit = async (values) => {
    setSubmitError(null)
    try {
      const result = isEditing
        ? await updatePlaylist(playlist._id, values)
        : await createPlaylist(values)

      toast.success(
        isEditing ? 'Playlist updated' : 'Playlist created',
        result.name,
      )
      onSuccess?.(result)
      handleClose()
    } catch (error) {
      setSubmitError(error?.message || 'Unable to save playlist.')
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={isEditing ? 'Edit Playlist' : 'Create Playlist'}
      description={
        isEditing
          ? 'Update your playlist name or description.'
          : 'Organize your personal music into a custom collection.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={handleClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form="echo-playlist-form" isLoading={isSubmitting}>
            {isEditing ? 'Save changes' : 'Create playlist'}
          </Button>
        </>
      }
    >
      <form id="echo-playlist-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <ErrorMessage message={submitError} />

        <Input
          label="Name"
          placeholder="Late Night Synth"
          error={errors.name?.message}
          {...register('name', {
            required: 'Playlist name is required',
            validate: (val) => val.trim().length > 0 || 'Playlist name is required',
          })}
        />

        <div className="w-full space-y-1.5">
          <label
            htmlFor="playlist-description"
            className="block text-xs font-medium uppercase tracking-wider text-echo-muted"
          >
            Description (optional)
          </label>
          <textarea
            id="playlist-description"
            rows={3}
            placeholder="Mood, vibe, or notes..."
            className="w-full rounded-xl border border-echo-border bg-echo-surface px-3.5 py-2.5 text-sm text-echo-text placeholder:text-echo-muted/70 transition-colors focus:border-echo-primary focus:outline-none focus:ring-2 focus:ring-echo-primary/25"
            {...register('description')}
          />
        </div>
      </form>
    </Modal>
  )
}
