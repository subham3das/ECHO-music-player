import { Router } from 'express'
import { getLeaderboard } from '../controllers/songController.js'
import { protect } from '../middleware/authMiddleware.js'
import authRoutes from './authRoutes.js'
import favoriteRoutes from './favoriteRoutes.js'
import libraryRoutes from './libraryRoutes.js'
import playlistRoutes from './playlistRoutes.js'
import songRoutes from './songRoutes.js'
import youtubeRoutes from './youtubeRoutes.js'

const router = Router()

router.get('/health', (_req, res) => {
  res.status(200).json({
    success: true,
    service: 'echo-backend',
    status: 'ok',
  })
})

router.use('/auth', authRoutes)
router.use('/library', libraryRoutes)
router.use('/songs', songRoutes)
router.use('/playlists', playlistRoutes)
router.use('/favorites', favoriteRoutes)
router.use('/youtube', youtubeRoutes)
router.get('/leaderboard', protect, getLeaderboard)

// Future API modules:
// router.use('/users', userRoutes)

export default router
