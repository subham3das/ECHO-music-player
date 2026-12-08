import { Router } from 'express'
import {
  browseTracks,
  deleteTrack,
  getDailyMixes,
  getEchoMix,
  getTracks,
  saveTrack,
  searchTracks,
} from '../controllers/youtubeController.js'
import { protect } from '../middleware/authMiddleware.js'
import { validateBody } from '../middleware/validateMiddleware.js'
import { saveYoutubeTrackSchema } from '../validators/youtubeValidator.js'

const router = Router()

router.use(protect)

router.post('/', validateBody(saveYoutubeTrackSchema), saveTrack)
router.get('/search', searchTracks)
router.get('/echo-mix', getEchoMix)
router.get('/daily-mixes', getDailyMixes)
router.get('/browse', browseTracks)
router.get('/', getTracks)
router.delete('/:id', deleteTrack)

export default router
