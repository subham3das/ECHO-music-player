import { Router } from 'express'
import { addFavorite, getFavorites, removeFavorite } from '../controllers/favoriteController.js'
import { protect } from '../middleware/authMiddleware.js'

const router = Router()

router.use(protect)

router.get('/', getFavorites)
router.post('/:songId', addFavorite)
router.delete('/:songId', removeFavorite)

export default router
