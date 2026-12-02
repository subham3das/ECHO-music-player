import { Router } from 'express'
import {
  deleteSong,
  getSongById,
  getSongCover,
  getSongs,
  streamSong,
  updateSong,
  uploadSong,
} from '../controllers/songController.js'
import { protect } from '../middleware/authMiddleware.js'
import { uploadAudio, uploadCoverOnly } from '../middleware/uploadMiddleware.js'

const router = Router()

router.get('/covers/:file', getSongCover)

router.use(protect)

router.post('/upload', uploadAudio, uploadSong)
router.get('/', getSongs)
router.get('/:id', getSongById)
router.patch('/:id', uploadCoverOnly, updateSong)
router.get('/:id/stream', streamSong)
router.delete('/:id', deleteSong)

export default router
