import { Router } from 'express'
import {
  browseSongs,
  deleteSong,
  getHomeFeed,
  getSongById,
  getSongCover,
  getSongs,
  getStreamToken,
  getUploaderProfile,
  recordPlay,
  streamSong,
  updatePlayProgress,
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
router.get('/browse', browseSongs)
router.get('/home', getHomeFeed)
router.get('/uploaders/:userId', getUploaderProfile)
router.get('/', getSongs)
router.get('/:id/stream-token', getStreamToken)
router.post('/:id/play', recordPlay)
router.patch('/:id/progress', updatePlayProgress)
router.get('/:id', getSongById)
router.patch('/:id', uploadCoverOnly, updateSong)
router.delete('/:id', deleteSong)

export default router
