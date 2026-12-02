import { v2 as cloudinary } from 'cloudinary'
import { getEnv } from './env.js'

export function configureCloudinary() {
  const { cloudinaryCloudName, cloudinaryApiKey, cloudinaryApiSecret } = getEnv()
  const isConfigured = Boolean(cloudinaryCloudName && cloudinaryApiKey && cloudinaryApiSecret)

  if (isConfigured) {
    cloudinary.config({
      cloud_name: cloudinaryCloudName,
      api_key: cloudinaryApiKey,
      api_secret: cloudinaryApiSecret,
      secure: true,
    })
  }

  return { cloudinary, isConfigured }
}

export { cloudinary }
