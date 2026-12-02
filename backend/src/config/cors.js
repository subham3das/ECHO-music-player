import { getEnv } from './env.js'

const CAPACITOR_ORIGINS = new Set([
  'http://localhost',
  'https://localhost',
  'capacitor://localhost',
])

export const corsOptions = {
  origin(origin, callback) {
    const allowedOrigins = getEnv()
      .clientUrl.split(',')
      .map((item) => item.trim())
      .filter(Boolean)

    if (!origin || allowedOrigins.includes(origin) || CAPACITOR_ORIGINS.has(origin)) {
      callback(null, true)
      return
    }
    callback(new Error(`Origin ${origin} not allowed by CORS`))
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
}
