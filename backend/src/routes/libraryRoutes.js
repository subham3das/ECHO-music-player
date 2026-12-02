import { Router } from 'express'
import {
  addLibrarySong,
  getLibrary,
  removeLibrarySong,
} from '../controllers/libraryController.js'
import { protect } from '../middleware/authMiddleware.js'

const router = Router()

router.use(protect)
router.get('/', getLibrary)
router.post('/:songId', addLibrarySong)
router.delete('/:songId', removeLibrarySong)

export default router
