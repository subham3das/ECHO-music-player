import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { after, before, describe, it } from 'node:test'
import {
  buildAudioKey,
  deleteFile,
  extractB2Region,
  getFileStream,
  setB2ClientForTest,
  uploadFile,
} from '../src/services/b2Storage.js'

describe('Backblaze B2 Storage Service', () => {
  const objects = new Map()
  const commandsSeen = []

  before(() => {
    process.env.B2_ENDPOINT = 'https://s3.us-east-005.backblazeb2.com'
    process.env.B2_BUCKET_NAME = 'echo-music-storage'
    process.env.B2_KEY_ID = 'test-key-id'
    process.env.B2_APPLICATION_KEY = 'test-app-key'

    setB2ClientForTest({
      async send(command) {
        const name = command.constructor.name
        commandsSeen.push({ name, input: command.input })

        if (name === 'PutObjectCommand') {
          objects.set(command.input.Key, {
            body: Buffer.from(command.input.Body),
            contentType: command.input.ContentType,
          })
          return { $metadata: { httpStatusCode: 200 } }
        }

        if (name === 'GetObjectCommand') {
          const item = objects.get(command.input.Key)
          if (!item) {
            const err = new Error('NoSuchKey')
            err.name = 'NoSuchKey'
            err.$metadata = { httpStatusCode: 404 }
            throw err
          }
          if (command.input.Range) {
            const match = /^bytes=(\d+)-(\d*)$/.exec(command.input.Range)
            if (!match) {
              const err = new Error('InvalidRange')
              err.name = 'InvalidRange'
              err.$metadata = { httpStatusCode: 416 }
              throw err
            }
            const start = Number(match[1])
            const end = match[2] ? Number(match[2]) : item.body.length - 1
            if (start >= item.body.length || start > end) {
              const err = new Error('InvalidRange')
              err.name = 'InvalidRange'
              err.$metadata = { httpStatusCode: 416 }
              throw err
            }
            const chunk = item.body.subarray(start, end + 1)
            return {
              Body: Readable.from(chunk),
              ContentLength: chunk.length,
              ContentRange: `bytes ${start}-${end}/${item.body.length}`,
              ContentType: item.contentType,
              $metadata: { httpStatusCode: 206 },
            }
          }
          return {
            Body: Readable.from(item.body),
            ContentLength: item.body.length,
            ContentType: item.contentType,
            $metadata: { httpStatusCode: 200 },
          }
        }

        if (name === 'DeleteObjectCommand') {
          objects.delete(command.input.Key)
          return { $metadata: { httpStatusCode: 204 } }
        }

        throw new Error(`Unexpected command: ${name}`)
      },
    })
  })

  after(() => {
    setB2ClientForTest(null)
    objects.clear()
  })

  it('derives B2 region and generates songs/<userId>/<uuid>.ext keys', () => {
    assert.equal(extractB2Region('https://s3.us-east-005.backblazeb2.com'), 'us-east-005')
    const key = buildAudioKey('user123', 'Kesariya.mp3')
    assert.match(key, /^songs\/user123\/[0-9a-f-]+\.mp3$/i)
  })

  it('uploads, streams full and 206 ranges, and deletes from S3/B2 client', async () => {
    const sample = Buffer.from('0123456789abcdef-echo-audio')
    const key = 'songs/u1/track.mp3'

    const uploaded = await uploadFile(sample, key, 'audio/mpeg')
    assert.equal(uploaded.key, key)
    assert.equal(uploaded.size, sample.length)

    const full = await getFileStream(key)
    assert.equal(full.statusCode, 200)
    assert.equal(full.contentLength, sample.length)
    assert.equal(full.contentRange, null)
    const chunksFull = []
    for await (const chunk of full.stream) chunksFull.push(chunk)
    assert.equal(Buffer.concat(chunksFull).toString(), sample.toString())

    const partial = await getFileStream(key, 'bytes=0-9')
    assert.equal(partial.statusCode, 206)
    assert.equal(partial.contentLength, 10)
    assert.equal(partial.contentRange, `bytes 0-9/${sample.length}`)
    const chunksPartial = []
    for await (const chunk of partial.stream) chunksPartial.push(chunk)
    assert.equal(Buffer.concat(chunksPartial).toString(), '0123456789')

    await assert.rejects(
      () => getFileStream(key, 'bytes=999-1000'),
      (err) => err.statusCode === 416,
    )

    await deleteFile(key)
    await assert.rejects(
      () => getFileStream(key),
      (err) => err.statusCode === 404,
    )
  })
})
