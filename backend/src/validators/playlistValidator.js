import Joi from 'joi'

export const createPlaylistSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120).required().messages({
    'string.empty': 'Playlist name is required',
    'any.required': 'Playlist name is required',
  }),
  description: Joi.string().trim().max(500).allow('').optional(),
  coverImage: Joi.string().uri().allow('').optional(),
  isPublic: Joi.boolean().optional(),
})

export const updatePlaylistSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120).optional(),
  description: Joi.string().trim().max(500).allow('').optional(),
  coverImage: Joi.string().uri().allow('').optional(),
  isPublic: Joi.boolean().optional(),
})
  .min(1)
  .messages({
    'object.min': 'At least one field must be provided for update',
  })
