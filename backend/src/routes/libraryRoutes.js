import { Router } from 'express'
import { getLibrary } from '../controllers/libraryController.js'
import { protect } from '../middleware/authMiddleware.js'

const router = Router()

router.use(protect)
router.get('/', getLibrary)

export default router
