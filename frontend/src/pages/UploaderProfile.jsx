import { useEffect, useState } from 'react'
import { ArrowLeft, Disc3, Play, Upload, Users } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { TrackCard } from '../components/song/TrackCard'
import { Avatar, Button, Card, ErrorMessage, Loader } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import * as songService from '../services/songService.js'
import { usePlayerStore } from '../store/playerStore.js'

export function UploaderProfile() {
  const { userId } = useParams()
  const navigate = useNavigate()
  const { user: currentUser } = useAuth()
  const toast = useToast()

  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const playTrack = usePlayerStore((state) => state.play)
  const togglePlay = usePlayerStore((state) => state.togglePlay)
  const addToQueue = usePlayerStore((state) => state.addToQueue)
  const playNext = usePlayerStore((state) => state.playNext)

  const [profile, setProfile] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!userId) return undefined
    let active = true
    songService
      .getUploaderProfile(userId)
      .then((data) => {
        if (active) {
          setProfile(data)
          setError(null)
        }
      })
      .catch((err) => {
        if (active) {
          setError(err?.response?.data?.message || err?.message || 'Unable to load uploader profile.')
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [userId])

  if (isLoading && !profile) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader size="lg" label="Loading contributor profile..." />
      </div>
    )
  }

  const uploads = profile?.uploads || []
  const badges = profile?.badges || []
  const stats = profile?.stats || {
    totalUploads: 0,
    approvedUploads: 0,
    songsUploaded: 0,
    communityAdds: 0,
    songsSaved: 0,
    playsReceived: 0,
    totalPlays: 0,
    contributorScore: 0,
  }
  const approvedUploads = stats.approvedUploads ?? stats.songsUploaded ?? uploads.length
  const totalUploads = stats.totalUploads ?? approvedUploads
  const songsSaved = stats.songsSaved ?? stats.communityAdds ?? 0
  const playsReceived = stats.playsReceived ?? stats.totalPlays ?? 0
  const contributorScore = stats.contributorScore ?? 0
  const isSelf = Boolean(currentUser?.id && profile?.user?.id === currentUser.id)

  const handlePlay = (track) => {
    const id = track.id || track._id
    if ((currentTrack?.id || currentTrack?._id) === id) {
      togglePlay()
      return
    }
    const idx = uploads.findIndex((item) => (item.id || item._id) === id)
    const upcoming = idx >= 0 ? uploads.slice(idx + 1) : uploads
    playTrack(track, upcoming)
  }

  return (
    <section className="mx-auto max-w-4xl min-w-0 space-y-6">
      <div>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-echo-muted hover:text-echo-text"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
      </div>

      <ErrorMessage message={error} />

      {profile && (
        <>
          <Card variant="glass" className="space-y-5 p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <Avatar name={profile.user.name} src={profile.user.avatar} size="lg" />
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-echo-muted">
                    Echo Contributor
                  </p>
                  <h1 className="mt-0.5 text-2xl font-bold text-echo-text">
                    {profile.user.name}
                    {isSelf && (
                      <span className="ml-2 text-sm font-medium text-echo-primary">(You)</span>
                    )}
                  </h1>
                  <div className="mt-2 grid grid-cols-2 gap-x-5 gap-y-1.5 text-xs text-echo-muted sm:flex sm:flex-wrap sm:items-center sm:gap-x-4">
                    <span>
                      Total uploads: <strong className="text-echo-text">{totalUploads}</strong>
                    </span>
                    <span>
                      Approved: <strong className="text-echo-text">{approvedUploads}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-echo-secondary" />
                      Saves: <strong className="text-echo-text">{songsSaved}</strong>
                    </span>
                    <span>
                      Plays: <strong className="text-echo-text">{playsReceived}</strong>
                    </span>
                    <span>
                      Score: <strong className="text-echo-primary">{contributorScore}</strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {uploads.length > 0 && (
                  <Button
                    onClick={() => playTrack(uploads[0], uploads.slice(1))}
                    leftIcon={<Play className="ml-0.5 h-4 w-4" />}
                  >
                    Play uploads
                  </Button>
                )}
                {isSelf && (
                  <Link to={ROUTES.UPLOAD}>
                    <Button variant="secondary" leftIcon={<Upload className="h-4 w-4" />}>
                      Upload song
                    </Button>
                  </Link>
                )}
              </div>
            </div>

            {badges.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t border-echo-border pt-4">
                {badges.map((badge) => (
                  <span
                    key={badge.id}
                    title={badge.description}
                    className="inline-flex items-center gap-1.5 rounded-full border border-echo-primary/25 bg-echo-primary/10 px-3 py-1 text-xs font-medium text-echo-text"
                  >
                    <span>{badge.icon}</span>
                    <span>{badge.label}</span>
                  </span>
                ))}
              </div>
            )}
          </Card>

          <div className="space-y-3">
            <h2 className="text-lg font-semibold text-echo-text">
              Uploaded to Echo ({uploads.length})
            </h2>
            {uploads.length === 0 ? (
              <Card variant="glass" className="flex flex-col items-center justify-center py-12 text-center">
                <Disc3 className="h-8 w-8 text-echo-muted" />
                <p className="mt-3 text-sm text-echo-muted">
                  No uploaded songs yet.
                </p>
              </Card>
            ) : (
              <div className="space-y-2.5">
                {uploads.map((track) => {
                  const id = track.id || track._id
                  return (
                    <TrackCard
                      key={id}
                      track={track}
                      viewMode="list"
                      isSelected={(currentTrack?.id || currentTrack?._id) === id}
                      isPlaying={isPlaying}
                      onPlay={handlePlay}
                      onAddToQueue={(item) => {
                        addToQueue(item)
                        toast.info('Added to queue', item.title)
                      }}
                      onPlayNext={(item) => {
                        playNext(item)
                        toast.info('Playing next', item.title)
                      }}
                    />
                  )
                })}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}
