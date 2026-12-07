import { createGlasTts } from './glas-tts.js'
import { createRoverHardware } from './rover-hardware.js'
import { createGlasSignTranslator } from './glas-sign.js'
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts'

const VALID_DESTINATIONS = new Set(['cucuteni-vase'])
const ACTIVE_TRANSIT_STATUSES = new Set(['requested', 'in_transit'])
const VALID_HARDWARE_STATUSES = new Set(['in_transit', 'arrived', 'error'])

function sendJson(response, status, data) {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json')
  response.setHeader('Cache-Control', 'no-store')
  response.end(JSON.stringify(data))
}

async function readJsonBody(request, maxBytes = 4096) {
  let body = ''
  for await (const chunk of request) {
    body += chunk
    if (body.length > maxBytes) {
      const error = new Error('Mesaj prea mare.')
      error.statusCode = 413
      throw error
    }
  }

  try {
    return JSON.parse(body || '{}')
  } catch {
    const error = new Error('Mesajul nu a putut fi citit.')
    error.statusCode = 400
    throw error
  }
}

function sanitizeTextForTts(raw) {
  return String(raw || '')
    .replace(/[*_#`~>]/g, '')
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200)
}

const ttsCache = new Map()
let ttsQueue = Promise.resolve()

function synthesizeEdgeRomanian(text) {
  const clean = sanitizeTextForTts(text)
  if (!clean) return Promise.resolve(Buffer.alloc(0))

  if (ttsCache.has(clean)) {
    return Promise.resolve(ttsCache.get(clean))
  }

  const job = ttsQueue.then(async () => {
    if (ttsCache.has(clean)) return ttsCache.get(clean)

    const edgeTts = new MsEdgeTTS()
    try {
      await edgeTts.setMetadata(
        'ro-RO-AlinaNeural',
        OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3,
      )

      const { audioStream } = edgeTts.toStream(clean, {
        rate: '+16%',
        pitch: '+3Hz',
      })

      const chunks = []
      for await (const chunk of audioStream) {
        chunks.push(chunk)
      }
      const buffer = Buffer.concat(chunks)

      if (buffer.length > 0) {
        if (ttsCache.size > 250) {
          const firstKey = ttsCache.keys().next().value
          ttsCache.delete(firstKey)
        }
        ttsCache.set(clean, buffer)
      }

      return buffer
    } finally {
      try {
        edgeTts.close?.()
      } catch {
        // ignorăm eroarea la închiderea socket-ului
      }
    }
  })

  ttsQueue = job.catch(() => {})
  return job
}

export default function glasSession(options = {}) {
  let lastCommandId = 0

  let session = {
    commandId: 0,
    destination: null,
    status: 'idle',
    error: null,
    hardwareMode: 'simulator',
    isSimulation: true,
    updatedAt: Date.now(),
  }

  const hardware = createRoverHardware({
    ...options,
    onStateChange: ({ commandId, status, error }) => {
      applyHardwareState({ commandId, status, error })
    },
  })

  const tts = createGlasTts(options.env)
  const signTranslator = createGlasSignTranslator(options.env)
  session = {
    ...session,
    hardwareMode: hardware.mode,
    isSimulation: hardware.isSimulation,
  }

  function applyHardwareState({ commandId, status, error = null }) {
    if (!VALID_HARDWARE_STATUSES.has(status)) {
      return { ok: false, code: 400, error: 'Stare hardware necunoscută.' }
    }

    if (typeof commandId !== 'number' || commandId !== session.commandId) {
      return {
        ok: false,
        code: 409,
        error: 'Comanda a expirat sau nu corespunde comenzii active.',
      }
    }

    if (!ACTIVE_TRANSIT_STATUSES.has(session.status)) {
      return {
        ok: false,
        code: 409,
        error: 'Nu există o deplasare activă pentru această comandă.',
      }
    }

    if (status === 'arrived' || status === 'error') {
      hardware.cancelMove()
    }

    session = {
      ...session,
      status,
      error: status === 'error' ? String(error || 'Eroare la deplasarea roverului.') : null,
      updatedAt: Date.now(),
    }

    return { ok: true, session }
  }

  function getRoverCommandView() {
    return {
      commandId: session.commandId,
      destination: session.destination,
      status: session.status,
      error: session.error,
      updatedAt: session.updatedAt,
    }
  }

  function attachMiddleware(server) {
    server.middlewares.use('/api/glas', async (request, response) => {
      if (request.method === 'GET') {
        return sendJson(response, 200, session)
      }

      if (request.method !== 'POST') {
        return sendJson(response, 405, { error: 'Metodă neacceptată.' })
      }

      try {
        const { action, target, commandId } = await readJsonBody(request)

        if (action === 'reset') {
          hardware.cancelMove()
          session = {
            ...session,
            destination: null,
            status: 'idle',
            error: null,
            updatedAt: Date.now(),
          }
          return sendJson(response, 200, session)
        }

        if (!VALID_DESTINATIONS.has(target)) {
          return sendJson(response, 400, { error: 'Exponat necunoscut.' })
        }

        if (action === 'visit') {
          hardware.cancelMove()
          lastCommandId += 1
          session = {
            commandId: lastCommandId,
            destination: target,
            status: 'requested',
            error: null,
            hardwareMode: hardware.mode,
            isSimulation: hardware.isSimulation,
            updatedAt: Date.now(),
          }
          hardware.dispatchMove({
            commandId: session.commandId,
            destination: session.destination,
          })
          return sendJson(response, 200, session)
        }

        if (action === 'arrived') {
          if (target !== session.destination) {
            return sendJson(response, 409, {
              error: 'Markerul scanat nu corespunde destinației active.',
            })
          }

          const effectiveCommandId =
            typeof commandId === 'number' ? commandId : session.commandId
          const result = applyHardwareState({
            commandId: effectiveCommandId,
            status: 'arrived',
          })

          if (!result.ok) {
            return sendJson(response, result.code, { error: result.error })
          }

          return sendJson(response, 200, result.session)
        }

        return sendJson(response, 400, { error: 'Acțiune necunoscută.' })
      } catch (error) {
        return sendJson(response, error.statusCode || 400, {
          error: error.message || 'Mesajul nu a putut fi citit.',
        })
      }
    })

    server.middlewares.use('/api/rover/command', (request, response) => {
      if (request.method !== 'GET') {
        return sendJson(response, 405, { error: 'Metodă neacceptată.' })
      }
      return sendJson(response, 200, getRoverCommandView())
    })

    server.middlewares.use('/api/rover/state', async (request, response) => {
      if (request.method !== 'POST') {
        return sendJson(response, 405, { error: 'Metodă neacceptată.' })
      }

      try {
        const { commandId, status, error } = await readJsonBody(request)
        const result = applyHardwareState({ commandId, status, error })

        if (!result.ok) {
          return sendJson(response, result.code, { error: result.error })
        }

        return sendJson(response, 200, getRoverCommandView())
      } catch (error) {
        return sendJson(response, error.statusCode || 400, {
          error: error.message || 'Mesajul nu a putut fi citit.',
        })
      }
    })

    server.middlewares.use('/api/tts/status', (request, response) => {
      if (request.method !== 'GET') {
        return sendJson(response, 405, { error: 'Metodă neacceptată.' })
      }
      return sendJson(response, 200, {
        configured: true,
        modelId: 'ro-RO-AlinaNeural',
      })
    })

    server.middlewares.use('/api/tts', async (request, response) => {
      if (request.method !== 'POST' && request.method !== 'GET') {
        return sendJson(response, 405, { error: 'Metodă neacceptată.' })
      }

      try {
        let rawText = ''
        if (request.method === 'GET') {
          const url = new URL(request.url, 'http://localhost')
          rawText = url.searchParams.get('text') || ''
        } else {
          const body = await readJsonBody(request)
          rawText = body?.text || ''
        }

        const cleanText = sanitizeTextForTts(rawText)
        if (!cleanText) {
          return sendJson(response, 400, { error: 'Lipsește textul pentru voce.' })
        }

        let audioBuffer
        try {
          audioBuffer = await synthesizeEdgeRomanian(cleanText)
        } catch {
          if (tts.isConfigured) {
            audioBuffer = await tts.synthesize(cleanText)
          } else {
            throw new Error('Serviciul vocal AlinaNeural este indisponibil.')
          }
        }

        response.statusCode = 200
        response.setHeader('Content-Type', 'audio/mpeg')
        response.setHeader('Content-Length', audioBuffer.length)
        response.setHeader('Cache-Control', 'public, max-age=3600')
        response.end(audioBuffer)
      } catch (error) {
        return sendJson(response, error.statusCode || 502, {
          error: error.message || 'Audio nu a putut fi generat.',
        })
      }
    })

    server.middlewares.use('/api/sign-translate', async (request, response) => {
      if (request.method !== 'POST') {
        return sendJson(response, 405, { error: 'Metodă neacceptată.' })
      }

      try {
        const body = await readJsonBody(request, 6 * 1024 * 1024)
        const result = await signTranslator.translateVideo(body)
        return sendJson(response, 200, result)
      } catch (error) {
        return sendJson(response, error.statusCode || 502, {
          error: error.message || 'Videoclipul nu a putut fi tradus.',
        })
      }
    })

    server.middlewares.use('/api/chat', async (request, response) => {
      if (request.method !== 'POST') {
        return sendJson(response, 405, { error: 'Metodă neacceptată.' })
      }

      try {
        const body = await readJsonBody(request, 64 * 1024)
        const result = await signTranslator.chat(body)
        return sendJson(response, 200, result)
      } catch (error) {
        return sendJson(response, error.statusCode || 502, {
          error: error.message || 'Răspunsul AI nu a putut fi generat.',
        })
      }
    })

    // Pre-încălzire model AI la pornirea serverului pentru răspuns rapid
    void signTranslator
      .chat({
        question: 'Salut',
        profile: 'adult',
        history: [],
      })
      .catch(() => {})

    server.httpServer?.once('close', () => {
      hardware.dispose()
    })
  }

  return {
    name: 'glas-session',
    configureServer: attachMiddleware,
    configurePreviewServer: attachMiddleware,
  }
}