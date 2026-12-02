import { Router } from 'express'
import {
  addSong,
  addYoutubeTrack,
  create,
  getAll,
  getById,
  remove,
  removeSong,
  removeYoutubeTrack,
  update,
} from '../controllers/playlistController.js'
import { protect } from '../middleware/authMiddleware.js'
import { validateBody } from '../middleware/validateMiddleware.js'
import { createPlaylistSchema, updatePlaylistSchema } from '../validators/playlistValidator.js'

const router = Router()

router.use(protect)

router.post('/', validateBody(createPlaylistSchema), create)
router.get('/', getAll)
router.get('/:id', getById)
router.patch('/:id', validateBody(updatePlaylistSchema), update)
router.delete('/:id', remove)
router.post('/:id/songs/:songId', addSong)
router.delete('/:id/songs/:songId', removeSong)
router.post('/:id/youtube/:trackId', addYoutubeTrack)
router.delete('/:id/youtube/:trackId', removeYoutubeTrack)

export default router
