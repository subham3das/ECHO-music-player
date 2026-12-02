import { Router } from 'express'
import {
  deleteSong,
  getSongById,
  getSongCover,
  getSongs,
  getStreamToken,
  streamSong,
  updateSong,
  uploadSong,
} from '../controllers/songController.js'
import { protect, protectStream } from '../middleware/authMiddleware.js'
import { uploadAudio, uploadCoverOnly } from '../middleware/uploadMiddleware.js'

const router = Router()

router.get('/covers/:file', getSongCover)
router.get('/:id/stream', protectStream, streamSong)

router.use(protect)

router.post('/upload', uploadAudio, uploadSong)
router.get('/', getSongs)
router.get('/:id/stream-token', getStreamToken)
router.get('/:id', getSongById)
router.patch('/:id', uploadCoverOnly, updateSong)
router.delete('/:id', deleteSong)

export default router
