import http from 'node:http'
import https from 'node:https'
import vm from 'node:vm'
import { Innertube, Platform } from 'youtubei.js'
import { ApiError } from '../utils/ApiError.js'
import { logger } from '../utils/logger.js'
import { extractYoutubeId } from '../utils/youtube.js'

const MAX_HEADER_SIZE = 131072
const CLIENT_CONFIGS = [
  {
    client: 'IOS',
    userAgent: 'com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)',
  },
  {
    client: 'YTMUSIC',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  },
  {
    client: 'ANDROID',
    userAgent: 'com.google.android.youtube/19.29.37 (Linux; U; Android 14) gzip',
  },
]

let innertubePromise = null
let evalInitialized = false

function ensureYoutubeEvaluator() {
  if (evalInitialized) return
  evalInitialized = true
  Platform.shim.eval = async (data) => {
    const code = `(() => {\n${data.output}\n})()`
    return vm.runInNewContext(code, Object.create(null), { timeout: 1000 })
  }
}

async function readBodyBuffer(input, init) {
  if (init?.body !== undefined && init.body !== null) {
    if (typeof init.body === 'string' || Buffer.isBuffer(init.body) || init.body instanceof Uint8Array) {
      return init.body
    }
    if (init.body instanceof ArrayBuffer) {
      return Buffer.from(init.body)
    }
    return String(init.body)
  }
  const isReq = typeof Request !== 'undefined' && input instanceof Request
  if (isReq && input.body && input.method !== 'GET' && input.method !== 'HEAD') {
    return Buffer.from(await input.clone().arrayBuffer())
  }
  return null
}

async function nodeHttpFetch(input, init = {}, redirectCount = 0) {
  if (redirectCount > 5) {
    throw new Error('Too many redirects from YouTube API')
  }

  const isReq = typeof Request !== 'undefined' && input instanceof Request
  const urlStr = isReq
    ? input.url
    : input instanceof URL
      ? input.toString()
      : String(input)
  const parsed = new URL(urlStr)
  const lib = parsed.protocol === 'http:' ? http : https
  const method = init.method || (isReq ? input.method : 'GET')

  const headers = {}
  const srcHeaders = init.headers || (isReq ? input.headers : null)
  if (srcHeaders) {
    if (typeof srcHeaders.forEach === 'function') {
      srcHeaders.forEach((v, k) => {
        headers[k] = v
      })
    } else if (Array.isArray(srcHeaders)) {
      for (const [k, v] of srcHeaders) headers[k] = v
    } else {
      Object.assign(headers, srcHeaders)
    }
  }

  const body = await readBodyBuffer(input, init)

  return new Promise((resolve, reject) => {
    const req = lib.request(
      parsed,
      {
        method,
        headers,
        maxHeaderSize: MAX_HEADER_SIZE,
        timeout: 15000,
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume()
          const nextUrl = new URL(res.headers.location, parsed).toString()
          resolve(
            nodeHttpFetch(nextUrl, { ...init, method: 'GET', body: undefined }, redirectCount + 1),
          )
          return
        }
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => {
          resolve(
            new Response(Buffer.concat(chunks), {
              status: res.statusCode || 200,
              headers: res.headers,
            }),
          )
        })
      },
    )

    req.on('timeout', () => req.destroy(new Error('YouTube API request timed out')))
    req.on('error', reject)
    if (body) req.write(body)
    req.end()
  })
}

async function getInnertubeClient({ forceReset = false } = {}) {
  ensureYoutubeEvaluator()
  if (forceReset) {
    innertubePromise = null
  }
  if (!innertubePromise) {
    innertubePromise = Innertube.create({
      fetch: nodeHttpFetch,
      generate_session_locally: true,
    }).catch((err) => {
      innertubePromise = null
      throw err
    })
  }
  return innertubePromise
}

function selectAudioFormat(info) {
  for (const query of [
    { type: 'audio', quality: 'best', format: 'mp4' },
    { type: 'audio', quality: 'best' },
  ]) {
    try {
      const fmt = info.chooseFormat(query)
      if (fmt) return fmt
    } catch {
      // Try next format selector
    }
  }
  return null
}

async function resolveFormatUrl(fmt, player) {
  if (!fmt) return ''
  if (fmt.url) return fmt.url
  if (player && typeof fmt.decipher === 'function') {
    return fmt.decipher(player)
  }
  return ''
}

function classifyPlayabilityFailure(lastStatus, lastReason, lastErrorMessage) {
  const status = String(lastStatus || '').toUpperCase()
  const reason = lastReason || lastErrorMessage || ''

  if (/private/i.test(reason)) {
    return new ApiError(403, 'This YouTube video is private and cannot be downloaded', 'YOUTUBE_PRIVATE_VIDEO')
  }
  if (status === 'LOGIN_REQUIRED') {
    return new ApiError(
      503,
      `YouTube blocked audio extraction (${reason || 'verification required'})`,
      'YOUTUBE_VERIFICATION_REQUIRED',
    )
  }
  if (status === 'UNPLAYABLE' || status === 'ERROR' || status === 'LIVE_STREAM_OFFLINE' || /unavailable/i.test(reason)) {
    return new ApiError(
      422,
      `YouTube video is unavailable (${reason || status})`,
      'YOUTUBE_VIDEO_UNAVAILABLE',
    )
  }
  return new ApiError(
    502,
    reason
      ? `Unable to extract playable YouTube audio stream: ${reason}`
      : 'Unable to extract playable audio stream for this YouTube track',
    'YOUTUBE_STREAM_UNAVAILABLE',
  )
}

export async function extractYoutubeAudioInfo(youtubeId, { excludeClients = [] } = {}) {
  if (!youtubeId) {
    throw new ApiError(400, 'Missing YouTube video ID', 'INVALID_YOUTUBE_ID')
  }

  const candidates = CLIENT_CONFIGS.filter((cfg) => !excludeClients.includes(cfg.client))
  const orderedConfigs = candidates.length > 0 ? candidates : CLIENT_CONFIGS

  let yt = await getInnertubeClient()
  let lastStatus = ''
  let lastReason = ''
  let lastErrorMessage = ''

  for (let i = 0; i < orderedConfigs.length; i++) {
    const { client, userAgent } = orderedConfigs[i]
    try {
      const info = await yt.getBasicInfo(youtubeId, { client })
      const playability = info.playability_status || {}
      const fmt = selectAudioFormat(info)
      const streamUrl = await resolveFormatUrl(fmt, yt.session?.player)

      if (streamUrl) {
        const basic = info.basic_info || {}
        const thumbs = Array.isArray(basic.thumbnail) ? basic.thumbnail : []
        const bestThumb =
          thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
        const mimeType = (fmt.mime_type || 'audio/mp4').split(';')[0].trim()
        const contentLength = Number.parseInt(fmt.content_length, 10) || 0

        logger.debug('Extracted fresh YouTube audio stream', {
          youtubeId,
          client,
          mimeType,
          contentLength,
        })

        return {
          title: basic.title || '',
          channel: basic.author || basic.channel?.name || '',
          duration: Number(basic.duration) || 0,
          thumbnail: bestThumb,
          streamUrl,
          mimeType,
          contentLength,
          client,
          userAgent,
        }
      }

      lastStatus = playability.status || lastStatus
      lastReason = playability.reason || lastReason
      logger.warn('YouTube client returned no playable audio URL', {
        youtubeId,
        client,
        playabilityStatus: playability.status,
        reason: playability.reason,
      })

      if (playability.status === 'LOGIN_REQUIRED' && i === 0) {
        yt = await getInnertubeClient({ forceReset: true })
      }
    } catch (err) {
      lastErrorMessage = err?.message || String(err)
      logger.warn('YouTube extraction client failed', {
        youtubeId,
        client,
        error: lastErrorMessage,
      })
      if (i === 0) {
        yt = await getInnertubeClient({ forceReset: true }).catch(() => yt)
      }
    }
  }

  const failure = classifyPlayabilityFailure(lastStatus, lastReason, lastErrorMessage)
  logger.error('All YouTube extraction attempts failed', {
    youtubeId,
    statusCode: failure.statusCode,
    code: failure.code,
    playabilityStatus: lastStatus,
    reason: lastReason || lastErrorMessage,
  })
  throw failure
}

export async function resolveYoutubeAudioStream(youtubeId, options = {}) {
  if (!youtubeId) {
    throw new ApiError(400, 'Missing YouTube video ID', 'INVALID_YOUTUBE_ID')
  }

  // Always extract a fresh YouTube audio stream URL at playback time
  const extracted = await extractYoutubeAudioInfo(youtubeId, options)
  return {
    url: extracted.streamUrl,
    mimeType: extracted.mimeType,
    contentLength: extracted.contentLength,
    client: extracted.client,
    userAgent: extracted.userAgent,
  }
}

export function clearYoutubeStreamCache() {
  innertubePromise = null
}

function sendStreamError(res, statusCode, code, message, extra = {}) {
  if (res.headersSent || res.writableEnded) return
  const payload = {
    success: false,
    code,
    message,
    ...extra,
  }
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(statusCode).json(payload)
    return
  }
  res.writeHead(statusCode, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(payload))
}

function openUpstreamStreamOnce({
  streamUrl,
  userAgent,
  rangeHeader,
  fallbackMime,
  req,
  res,
  redirectCount = 0,
}) {
  return new Promise((resolve) => {
    if (redirectCount > 5) {
      logger.error('YouTube audio upstream exceeded max redirects', { streamUrl })
      sendStreamError(res, 502, 'YOUTUBE_TOO_MANY_REDIRECTS', 'Too many redirects from audio source')
      resolve({ done: true })
      return
    }

    let parsed
    try {
      parsed = new URL(streamUrl)
    } catch (err) {
      logger.error('Invalid extracted YouTube stream URL', { error: err?.message })
      sendStreamError(res, 502, 'YOUTUBE_INVALID_STREAM_URL', 'Extracted YouTube stream URL is invalid')
      resolve({ done: true })
      return
    }

    const lib = parsed.protocol === 'http:' ? http : https
    const headers = {
      'User-Agent': userAgent || CLIENT_CONFIGS[0].userAgent,
      Accept: '*/*',
    }
    if (rangeHeader) {
      headers.Range = rangeHeader
    }

    const upstreamReq = lib.request(
      parsed,
      {
        method: 'GET',
        headers,
        maxHeaderSize: MAX_HEADER_SIZE,
        timeout: 20000,
      },
      (upstreamRes) => {
        const status = upstreamRes.statusCode || 200

        if (status >= 300 && status < 400 && upstreamRes.headers.location) {
          upstreamRes.resume()
          const nextUrl = new URL(upstreamRes.headers.location, parsed).toString()
          resolve(
            openUpstreamStreamOnce({
              streamUrl: nextUrl,
              userAgent,
              rangeHeader,
              fallbackMime,
              req,
              res,
              redirectCount: redirectCount + 1,
            }),
          )
          return
        }

        if (status === 403 || status === 410) {
          upstreamRes.resume()
          resolve({ done: false, retryable: true, upstreamStatus: status })
          return
        }

        if (status === 416) {
          upstreamRes.resume()
          logger.warn('YouTube upstream returned 416 Range Not Satisfiable', { rangeHeader })
          if (!res.headersSent) {
            if (typeof res.status === 'function') {
              res.status(416).end()
            } else {
              res.writeHead(416)
              res.end()
            }
          }
          resolve({ done: true })
          return
        }

        if (status >= 400) {
          upstreamRes.resume()
          logger.error('YouTube upstream rejected stream request', {
            upstreamStatus: status,
            rangeHeader,
            host: parsed.host,
          })
          sendStreamError(
            res,
            502,
            'YOUTUBE_UPSTREAM_HTTP_ERROR',
            `YouTube audio source returned HTTP ${status}`,
            { upstreamStatus: status },
          )
          resolve({ done: true })
          return
        }

        const responseHeaders = {
          'Content-Type': upstreamRes.headers['content-type'] || fallbackMime || 'audio/mp4',
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store',
        }
        if (upstreamRes.headers['content-length']) {
          responseHeaders['Content-Length'] = upstreamRes.headers['content-length']
        }
        if (upstreamRes.headers['content-range']) {
          responseHeaders['Content-Range'] = upstreamRes.headers['content-range']
        }

        let settled = false
        const finishPipe = () => {
          if (settled) return
          settled = true
          resolve({ done: true })
        }
        const cleanup = () => {
          if (!upstreamRes.destroyed) upstreamRes.destroy()
          if (!upstreamReq.destroyed) upstreamReq.destroy()
          finishPipe()
        }
        if (typeof res.once === 'function') {
          res.once('finish', finishPipe)
          res.once('close', cleanup)
        }
        if (typeof req?.once === 'function') {
          req.once('close', cleanup)
        }
        upstreamRes.once('end', finishPipe)
        upstreamRes.once('error', (pipeErr) => {
          logger.warn('YouTube upstream pipe interrupted', { error: pipeErr?.message })
          finishPipe()
        })

        res.writeHead(status, responseHeaders)
        upstreamRes.pipe(res)
      },
    )

    upstreamReq.on('timeout', () => {
      upstreamReq.destroy(new Error('Upstream YouTube audio stream timed out'))
    })
    upstreamReq.on('error', (err) => {
      logger.error('YouTube upstream request error', {
        error: err?.message,
        host: parsed.host,
        rangeHeader,
      })
      const isTimeout = /timed out/i.test(err?.message || '')
      sendStreamError(
        res,
        isTimeout ? 504 : 502,
        isTimeout ? 'YOUTUBE_STREAM_TIMEOUT' : 'YOUTUBE_STREAM_ERROR',
        err?.message || 'Unable to stream YouTube audio track',
      )
      resolve({ done: true })
    })
    upstreamReq.end()
  })
}

export async function proxyYoutubeAudioRangeStream(
  req,
  res,
  song,
  { resolver = resolveYoutubeAudioStream } = {},
) {
  const youtubeId = song?.youtubeId || extractYoutubeId(song?.youtubeUrl)
  if (!youtubeId) {
    throw new ApiError(400, 'Missing YouTube video ID for song', 'INVALID_YOUTUBE_ID')
  }

  const rangeHeader = req.headers?.range
  const failedClients = []
  let lastUpstreamStatus = null

  for (let attempt = 1; attempt <= 2; attempt++) {
    const resolved = await resolver(youtubeId, { excludeClients: failedClients })
    const result = await openUpstreamStreamOnce({
      streamUrl: resolved.url,
      userAgent: resolved.userAgent,
      rangeHeader,
      fallbackMime: resolved.mimeType || song?.mimeType || 'audio/mp4',
      req,
      res,
    })

    if (result.done) {
      return
    }

    if (result.retryable) {
      lastUpstreamStatus = result.upstreamStatus
      logger.warn('YouTube upstream returned expired/forbidden status; regenerating fresh stream URL', {
        youtubeId,
        client: resolved.client || 'unknown',
        upstreamStatus: result.upstreamStatus,
        attempt,
        rangeHeader,
      })
      if (resolved.client) {
        failedClients.push(resolved.client)
      }
      clearYoutubeStreamCache()
    }
  }

  logger.error('YouTube upstream continued rejecting stream after fresh URL regeneration', {
    youtubeId,
    lastUpstreamStatus,
    failedClients,
    rangeHeader,
  })
  sendStreamError(
    res,
    502,
    'YOUTUBE_UPSTREAM_REJECTED',
    `YouTube audio source rejected stream with HTTP ${lastUpstreamStatus || 403} even after generating a fresh stream URL`,
    { upstreamStatus: lastUpstreamStatus || 403 },
  )
}
