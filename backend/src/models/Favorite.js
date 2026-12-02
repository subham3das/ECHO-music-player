import mongoose from 'mongoose'

const favoriteSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    song: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Song',
    },
    youtubeTrack: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'YoutubeTrack',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
)

favoriteSchema.index(
  { user: 1, song: 1 },
  { unique: true, partialFilterExpression: { song: { $type: 'objectId' } } },
)
favoriteSchema.index(
  { user: 1, youtubeTrack: 1 },
  { unique: true, partialFilterExpression: { youtubeTrack: { $type: 'objectId' } } },
)
favoriteSchema.index({ user: 1, createdAt: -1 })

export const Favorite = mongoose.model('Favorite', favoriteSchema)
