import { Favorite } from '../models/Favorite.js'
import { Playlist } from '../models/Playlist.js'
import { Song } from '../models/Song.js'
import { User } from '../models/User.js'
import { YoutubeTrack } from '../models/YoutubeTrack.js'
import { logger } from '../utils/logger.js'

export async function migrateLegacyYoutubeTracksToSongs() {
  try {
    const legacyTracks = await YoutubeTrack.find().lean()
    let migratedCount = 0

    for (const legacy of legacyTracks) {
      const existingById = await Song.findById(legacy._id).select('_id')
      if (!existingById) {
        const duplicate = await Song.findOne({
          uploadedBy: legacy.addedBy,
          youtubeId: legacy.youtubeId,
        }).select('_id')

        if (!duplicate) {
          const artwork = legacy.coverImage || legacy.thumbnail || ''
          await Song.create({
            _id: legacy._id,
            title: legacy.title,
            artist: legacy.artist || legacy.channel || 'YouTube',
            album: legacy.album || legacy.sourcePlaylistName || 'YouTube',
            coverImage: artwork,
            thumbnail: legacy.thumbnail || artwork,
            sourceType: 'external',
            platform: 'youtube',
            externalUrl: legacy.youtubeUrl || '',
            youtubeId: legacy.youtubeId,
            youtubeUrl: legacy.youtubeUrl,
            importKind: legacy.sourceType === 'playlist' ? 'playlist' : 'single',
            youtubePlaylistId: legacy.youtubePlaylistId || '',
            sourcePlaylistName: legacy.sourcePlaylistName || '',
            duration: legacy.duration || 0,
            mimeType: 'audio/mp4',
            uploadedBy: legacy.addedBy,
            sharedBy: legacy.addedBy,
            playCount: legacy.playCount || 0,
            createdAt: legacy.createdAt || new Date(),
          })
          migratedCount += 1
        }
      }
      await YoutubeTrack.deleteOne({ _id: legacy._id })
    }

    const legacyPlaylists = await Playlist.find({
      'youtubeTracks.0': { $exists: true },
    })
    for (const playlist of legacyPlaylists) {
      await Playlist.updateOne(
        { _id: playlist._id },
        {
          $addToSet: { songs: { $each: playlist.youtubeTracks } },
          $set: { youtubeTracks: [] },
        },
      )
    }

    const legacyFavorites = await Favorite.find({
      youtubeTrack: { $exists: true, $ne: null },
    }).lean()
    for (const fav of legacyFavorites) {
      const existingSongFav = await Favorite.findOne({
        user: fav.user,
        song: fav.youtubeTrack,
      }).select('_id')
      if (existingSongFav) {
        await Favorite.deleteOne({ _id: fav._id })
      } else {
        await Favorite.updateOne(
          { _id: fav._id },
          { $set: { song: fav.youtubeTrack }, $unset: { youtubeTrack: '' } },
        )
      }
    }

    await Song.collection.updateMany(
      { sourceType: 'upload' },
      { $set: { sourceType: 'uploaded' } },
    )
    await Song.collection.updateMany(
      { sourceType: 'youtube' },
      [
        {
          $set: {
            sourceType: 'external',
            platform: { $ifNull: ['$platform', 'youtube'] },
            externalUrl: {
              $cond: [
                { $or: [{ $eq: ['$externalUrl', ''] }, { $not: ['$externalUrl'] }] },
                { $ifNull: ['$youtubeUrl', ''] },
                '$externalUrl',
              ],
            },
          },
        },
      ],
    )
    await Song.collection.updateMany(
      { visibility: { $exists: false }, sourceType: { $in: ['youtube', 'external'] } },
      { $set: { visibility: 'private' } },
    )
    await Song.collection.updateMany(
      { visibility: { $exists: false } },
      { $set: { visibility: 'global' } },
    )

    // Remove external/YouTube song IDs from User.librarySongs so Echo Library stays uploaded audio
    const ytSongIds = await Song.find({ sourceType: { $in: ['youtube', 'external'] } }).distinct('_id')
    if (ytSongIds.length > 0) {
      await User.updateMany(
        { librarySongs: { $in: ytSongIds } },
        { $pull: { librarySongs: { $in: ytSongIds } } },
      )
    }

    const uninitializedUsers = await User.collection
      .find({ librarySongs: { $exists: false } }, { projection: { _id: 1 } })
      .toArray()

    for (const rawUser of uninitializedUsers) {
      const userSongs = await Song.find({
        uploadedBy: rawUser._id,
        sourceType: { $nin: ['youtube', 'external'] },
      })
        .select('_id')
        .lean()
      await User.updateOne(
        { _id: rawUser._id },
        { $set: { librarySongs: userSongs.map((s) => s._id) } },
      )
    }

    if (migratedCount > 0) {
      logger.info(`Migrated ${migratedCount} legacy YouTube tracks into unified Song collection`)
    }
    return { migratedCount }
  } catch (error) {
    logger.warn('Legacy YouTube migration skipped/partial', { message: error.message })
    return { migratedCount: 0 }
  }
}
