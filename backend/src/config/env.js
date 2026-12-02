import dotenv from 'dotenv'

dotenv.config()

const VALID_ENVS = new Set(['development', 'test', 'production'])
const REQUIRED_VARS = ['MONGODB_URI', 'JWT_SECRET']

function parsePort(rawPort) {
  const port = Number(rawPort ?? 5000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT value: ${rawPort}`)
  }
  return port
}

export function validateEnv(source = process.env) {
  const nodeEnv = source.NODE_ENV || 'development'
  if (!VALID_ENVS.has(nodeEnv)) {
    throw new Error(`Invalid NODE_ENV value: ${nodeEnv}`)
  }

  const missing = REQUIRED_VARS.filter((key) => !source[key]?.trim())
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`)
  }

  return {
    nodeEnv,
    port: parsePort(source.PORT),
    mongoUri: source.MONGODB_URI.trim(),
    jwtSecret: source.JWT_SECRET.trim(),
    jwtExpire: source.JWT_EXPIRE?.trim() || '7d',
    clientUrl: source.CLIENT_URL?.trim() || 'http://localhost:5173',
    logLevel: source.LOG_LEVEL?.trim() || 'info',
    b2Endpoint: source.B2_ENDPOINT?.trim() || '',
    b2BucketName: source.B2_BUCKET_NAME?.trim() || '',
    b2KeyId: source.B2_KEY_ID?.trim() || '',
    b2ApplicationKey: source.B2_APPLICATION_KEY?.trim() || '',
  }
}

export function getEnv() {
  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: parsePort(process.env.PORT),
    mongoUri: process.env.MONGODB_URI?.trim() || '',
    jwtSecret: process.env.JWT_SECRET?.trim() || '',
    jwtExpire: process.env.JWT_EXPIRE?.trim() || '7d',
    clientUrl: process.env.CLIENT_URL?.trim() || 'http://localhost:5173',
    logLevel: process.env.LOG_LEVEL?.trim() || 'info',
    b2Endpoint: process.env.B2_ENDPOINT?.trim() || '',
    b2BucketName: process.env.B2_BUCKET_NAME?.trim() || '',
    b2KeyId: process.env.B2_KEY_ID?.trim() || '',
    b2ApplicationKey: process.env.B2_APPLICATION_KEY?.trim() || '',
  }
}
