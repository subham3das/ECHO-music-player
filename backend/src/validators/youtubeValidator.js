import Joi from 'joi'

export const saveYoutubeTrackSchema = Joi.object({
  url: Joi.string().trim().uri().optional().messages({
    'string.empty': 'YouTube URL is required',
    'string.uri': 'Valid YouTube URL is required',
  }),
  youtubeUrl: Joi.string().trim().uri().optional().messages({
    'string.empty': 'YouTube URL is required',
    'string.uri': 'Valid YouTube URL is required',
  }),
  youtubeId: Joi.string().trim().max(32).optional(),
  mode: Joi.string().valid('single', 'playlist').optional(),
  title: Joi.string().trim().min(1).max(200).optional(),
  artist: Joi.string().trim().max(150).allow('').optional(),
  album: Joi.string().trim().max(150).allow('').optional(),
  thumbnail: Joi.string().uri().allow('').optional(),
  channel: Joi.string().trim().max(150).allow('').optional(),
  duration: Joi.number().min(0).optional(),
})
  .or('url', 'youtubeUrl', 'youtubeId')
  .messages({
    'object.missing': 'YouTube URL or video ID is required',
  })
