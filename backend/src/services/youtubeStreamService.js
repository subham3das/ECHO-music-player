import http from 'node:http'
import https from 'node:https'
import { Innertube } from 'youtubei.js'
import { ApiError } from '../utils/ApiError.js'

const CACHE_TTL_MS = 25 * 60 * 1000
const MAX_HEADER_SIZE = 131072
const IOS_USER_AGENT =
  'com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)'

const streamCache = new Map()
let innertubePromise = null

function nodeHttpFetch(input, init = {}, redirectCount = 0) {
  if (redirectCount > 5) {
    return Promise.reject(new Error('Too many redirects'))
  }
  const urlStr =
    input instanceof URL
      ? input.toString()
      : typeof input === 'string'
        ? input
        : input?.url || String(input)
  const parsed = new URL(urlStr)
  const lib = parsed.protocol === 'http:' ? http : https

  const headers = {}
  const srcHeaders = init.headers || (typeof Request !== 'undefined' && input instanceof Request ? input.headers : null)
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

  return new Promise((resolve, reject) => {
    const req = lib.request(
      parsed,
      {
        method: init.method || (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET'),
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
    if (init.body) req.write(init.body)
    req.end()
  })
}

async function getInnertubeClient() {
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
  try {
    const mp4 = info.chooseFormat({ type: 'audio', quality: 'best', format: 'mp4' })
    if (mp4?.url) return mp4
  } catch {
    // Fall back to any audio format
  }
  try {
    const anyAudio = info.chooseFormat({ type: 'audio', quality: 'best' })
    if (anyAudio?.url) return anyAudio
  } catch {
    // No playable audio format
  }
  return null
}

export async function extractYoutubeAudioInfo(youtubeId) {
  if (!youtubeId) {
    throw new ApiError(400, 'Missing YouTube video ID', 'INVALID_YOUTUBE_ID')
  }

  const yt = await getInnertubeClient()
  const info = await yt.getBasicInfo(youtubeId, { client: 'IOS' })
  const fmt = selectAudioFormat(info)

  if (!fmt?.url) {
    throw new ApiError(
      502,
      'Unable to extract playable audio stream for this YouTube track',
      'YOUTUBE_STREAM_UNAVAILABLE',
    )
  }

  const basic = info.basic_info || {}
  const thumbs = Array.isArray(basic.thumbnail) ? basic.thumbnail : []
  const bestThumb = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
  const mimeType = (fmt.mime_type || 'audio/mp4').split(';')[0].trim()
  const contentLength = Number.parseInt(fmt.content_length, 10) || 0

  streamCache.set(youtubeId, {
    url: fmt.url,
    mimeType,
    contentLength,
    expiresAt: Date.now() + CACHE_TTL_MS,
  })

  return {
    title: basic.title || '',
    channel: basic.author || basic.channel?.name || '',
    duration: Number(basic.duration) || 0,
    thumbnail: bestThumb,
    streamUrl: fmt.url,
    mimeType,
    contentLength,
  }
}

export async function resolveYoutubeAudioStream(youtubeId, { forceRefresh = false } = {}) {
  if (!youtubeId) {
    throw new ApiError(400, 'Missing YouTube video ID', 'INVALID_YOUTUBE_ID')
  }

  const cached = streamCache.get(youtubeId)
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached
  }

  const extracted = await extractYoutubeAudioInfo(youtubeId)
  return {
    url: extracted.streamUrl,
    mimeType: extracted.mimeType,
    contentLength: extracted.contentLength,
  }
}

export function clearYoutubeStreamCache(youtubeId) {
  if (youtubeId) {
    streamCache.delete(youtubeId)
  } else {
    streamCache.clear()
  }
}

function pipeUpstreamAudio({ streamUrl, rangeHeader, fallbackMime, res, onAuthExpired }, redirectCount = 0) {
  if (redirectCount > 5) {
    if (!res.headersSent) {
      res.status(502).json({ success: false, message: 'Too many redirects from audio source' })
    }
    return
  }

  const parsed = new URL(streamUrl)
  const lib = parsed.protocol === 'http:' ? http : https
  const headers = {
    'User-Agent': IOS_USER_AGENT,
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
        pipeUpstreamAudio(
          { streamUrl: nextUrl, rangeHeader, fallbackMime, res, onAuthExpired },
          redirectCount + 1,
        )
        return
      }

      if ((status === 403 || status === 410) && typeof onAuthExpired === 'function') {
        upstreamRes.resume()
        onAuthExpired()
        return
      }

      if (status >= 400) {
        upstreamRes.resume()
        if (!res.headersSent) {
          res.status(status === 416 ? 416 : 502).end()
        }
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

      res.writeHead(status, responseHeaders)
      upstreamRes.pipe(res)

      res.on('close', () => {
        if (!upstreamRes.destroyed) upstreamRes.destroy()
        if (!upstreamReq.destroyed) upstreamReq.destroy()
      })
    },
  )

  upstreamReq.on('timeout', () => {
    upstreamReq.destroy(new Error('Upstream YouTube audio stream timed out'))
  })
  upstreamReq.on('error', () => {
    if (!res.headersSent) {
      res.status(502).json({
        success: false,
        code: 'YOUTUBE_STREAM_ERROR',
        message: 'Unable to stream YouTube audio track',
      })
    }
  })
  upstreamReq.end()
}

export async function proxyYoutubeAudioRangeStream(req, res, song, { resolver = resolveYoutubeAudioStream } = {}) {
  const youtubeId = song?.youtubeId
  const first = await resolver(youtubeId, { forceRefresh: false })
  const rangeHeader = req.headers.range

  pipeUpstreamAudio({
    streamUrl: first.url,
    rangeHeader,
    fallbackMime: first.mimeType || song?.mimeType || 'audio/mp4',
    res,
    onAuthExpired: async () => {
      try {
        clearYoutubeStreamCache(youtubeId)
        const refreshed = await resolver(youtubeId, { forceRefresh: true })
        pipeUpstreamAudio({
          streamUrl: refreshed.url,
          rangeHeader,
          fallbackMime: refreshed.mimeType || song?.mimeType || 'audio/mp4',
          res,
        })
      } catch {
        if (!res.headersSent) {
          res.status(502).json({
            success: false,
            code: 'YOUTUBE_STREAM_UNAVAILABLE',
            message: 'Unable to refresh YouTube audio stream',
          })
        }
      }
    },
  })
}
