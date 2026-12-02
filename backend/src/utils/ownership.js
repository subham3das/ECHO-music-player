import mongoose from 'mongoose'
import { ApiError } from './ApiError.js'

export function assertValidObjectId(id, label = 'resource') {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(400, `Invalid ${label} ID`, 'INVALID_ID')
  }
}

export async function findOwnedDocument(
  Model,
  id,
  userId,
  {
    label = 'Resource',
    ownerField = 'owner',
    notFoundCode = 'NOT_FOUND',
    forbiddenMessage = 'Not authorized to access this resource',
    allowPublicRead = false,
    populate = null,
  } = {},
) {
  assertValidObjectId(id, label.toLowerCase())

  let query = Model.findById(id)
  if (populate) {
    query = query.populate(populate)
  }

  const doc = await query
  if (!doc) {
    throw new ApiError(404, `${label} not found`, notFoundCode)
  }

  const isOwner = doc[ownerField]?.toString() === userId.toString()
  if (!isOwner && !(allowPublicRead && doc.isPublic)) {
    throw new ApiError(403, forbiddenMessage, 'FORBIDDEN')
  }

  return doc
}
