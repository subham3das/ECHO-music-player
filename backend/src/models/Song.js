import mongoose from 'mongoose'

const songSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Song title is required'],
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
      default: 'Unknown Album',
      trim: true,
      maxlength: [150, 'Album cannot exceed 150 characters'],
    },
    genre: {
      type: String,
      default: '',
      trim: true,
      maxlength: [80, 'Genre cannot exceed 80 characters'],
    },
    year: {
      type: Number,
      default: null,
      min: 1900,
      max: 2100,
    },
    coverImage: {
      type: String,
      default: '',
      trim: true,
    },
    thumbnail: {
      type: String,
      default: '',
      trim: true,
    },
    sourceType: {
      type: String,
      enum: ['uploaded', 'upload', 'external', 'youtube'],
      default: 'uploaded',
    },
    platform: {
      type: String,
      enum: ['', 'youtube'],
      default: '',
    },
    externalUrl: {
      type: String,
      default: '',
      trim: true,
    },
    metadataQuality: {
      type: String,
      enum: ['approved', 'needs_metadata'],
      default: 'approved',
    },
    youtubeId: {
      type: String,
      default: '',
      trim: true,
    },
    youtubeUrl: {
      type: String,
      default: '',
      trim: true,
    },
    importKind: {
      type: String,
      enum: ['', 'single', 'playlist'],
      default: '',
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
    audioKey: {
      type: String,
      default: '',
      trim: true,
    },
    audioFile: {
      type: String,
      required: [
        function requireAudioForUpload() {
          return this.sourceType !== 'youtube' && this.sourceType !== 'external' && !this.audioKey
        },
        'Audio file reference is required',
      ],
      default: '',
      trim: true,
    },
    duration: {
      type: Number,
      default: 0,
      min: 0,
    },
    fileSize: {
      type: Number,
      default: 0,
      min: 0,
    },
    mimeType: {
      type: String,
      default: '',
      trim: true,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    sharedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    visibility: {
      type: String,
      enum: ['global', 'private'],
      default: 'global',
    },
    playCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isFavorite: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  },
)

songSchema.index({ title: 1 })
songSchema.index({ artist: 1 })
songSchema.index({ uploadedBy: 1 })
songSchema.index({ uploadedBy: 1, title: 1, artist: 1 })
songSchema.index({ uploadedBy: 1, youtubeId: 1 })
songSchema.index({ uploadedBy: 1, sourceType: 1 })
songSchema.index({ visibility: 1, sourceType: 1, createdAt: -1 })
songSchema.index({ visibility: 1, sourceType: 1, playCount: -1 })

export const Song = mongoose.model('Song', songSchema)
