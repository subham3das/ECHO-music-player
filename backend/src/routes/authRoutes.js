import { Router } from 'express'
import { getMe, login, register } from '../controllers/authController.js'
import { protect } from '../middleware/authMiddleware.js'
import { validateBody } from '../middleware/validateMiddleware.js'
import { loginSchema, registerSchema } from '../validators/authValidator.js'

const router = Router()

router.post('/register', validateBody(registerSchema), register)
router.post('/login', validateBody(loginSchema), login)
router.get('/me', protect, getMe)

export default router
