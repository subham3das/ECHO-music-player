import { getEnv } from './env.js'

export const corsOptions = {
  origin(origin, callback) {
    const allowedOrigins = getEnv()
      .clientUrl.split(',')
      .map((item) => item.trim())
      .filter(Boolean)

    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true)
      return
    }
    callback(new Error(`Origin ${origin} not allowed by CORS`))
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
}
