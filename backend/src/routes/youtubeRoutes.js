import { Router } from 'express'
import {
  deleteTrack,
  getImportStatus,
  getTracks,
  saveTrack,
  startImport,
} from '../controllers/youtubeController.js'
import { protect } from '../middleware/authMiddleware.js'
import { validateBody } from '../middleware/validateMiddleware.js'
import { saveYoutubeTrackSchema } from '../validators/youtubeValidator.js'

const router = Router()

router.use(protect)

router.post('/', validateBody(saveYoutubeTrackSchema), saveTrack)
router.post('/import', validateBody(saveYoutubeTrackSchema), startImport)
router.get('/import/:jobId', getImportStatus)
router.get('/', getTracks)
router.delete('/:id', deleteTrack)

export default router
