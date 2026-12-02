import mongoose from 'mongoose'

const youtubeTrackSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Track title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    artist: {
      type: String,
      default: 'Unknown Artist',
      trim: true,
      maxlength: [150, 'Artist cannot exceed 150 characters'],
    },
    album: {
      type: String,
      default: 'YouTube',
      trim: true,
      maxlength: [150, 'Album cannot exceed 150 characters'],
    },
    coverImage: {
      type: String,
      default: '',
      trim: true,
    },
    youtubeUrl: {
      type: String,
      required: [true, 'YouTube URL is required'],
      trim: true,
    },
    youtubeId: {
      type: String,
      required: [true, 'YouTube video ID is required'],
      trim: true,
    },
    thumbnail: {
      type: String,
      default: '',
      trim: true,
    },
    channel: {
      type: String,
      default: '',
      trim: true,
      maxlength: [150, 'Channel name cannot exceed 150 characters'],
    },
    duration: {
      type: Number,
      default: 0,
      min: 0,
    },
    sourceType: {
      type: String,
      enum: ['single', 'playlist'],
      default: 'single',
    },
    youtubePlaylistId: {
      type: String,
      default: '',
      trim: true,
    },
    sourcePlaylistName: {
      type: String,
      default: '',
      trim: true,
      maxlength: [200, 'Playlist name cannot exceed 200 characters'],
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    playCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
)

youtubeTrackSchema.index({ addedBy: 1, createdAt: -1 })
youtubeTrackSchema.index({ addedBy: 1, youtubeId: 1 })

export const YoutubeTrack = mongoose.model('YoutubeTrack', youtubeTrackSchema)
