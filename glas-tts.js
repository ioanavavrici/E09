const DEFAULT_MODEL_ID = 'eleven_multilingual_v2'
const DEFAULT_BASE_URL = 'https://api.elevenlabs.io'
const MAX_TEXT_LENGTH = 500
const MAX_CACHE_ENTRIES = 32

const PREFERRED_VOICE_NAMES = [
  'talia',
  'alicia',
  'sarah',
  'matilda',
  'alice',
  'aria',
  'laura',
]

function pickBestVoice(voices) {
  if (!Array.isArray(voices) || voices.length === 0) return null

  const romanianVoice = voices.find((voice) => {
    const lang = String(voice?.labels?.language || '').toLowerCase()
    const verified = Array.isArray(voice?.verified_languages)
      ? voice.verified_languages.some(
          (entry) => String(entry?.language || '').toLowerCase() === 'ro',
        )
      : false
    return lang === 'ro' || lang === 'romanian' || verified
  })
  if (romanianVoice?.voice_id) return romanianVoice.voice_id

  for (const preferred of PREFERRED_VOICE_NAMES) {
    const match = voices.find((voice) =>
      String(voice?.name || '')
        .toLowerCase()
        .includes(preferred),
    )
    if (match?.voice_id) return match.voice_id
  }

  return voices[0]?.voice_id || null
}

/**
 * Server-side ElevenLabs TTS service.
 * Keeps the API key strictly on the server (never exposed via VITE_* env vars).
 */
export function createGlasTts(env = {}) {
  const apiKey = (env.ELEVENLABS_API_KEY || process.env.ELEVENLABS_API_KEY || '').trim()
  const configuredVoiceId = (
    env.ELEVENLABS_VOICE_ID ||
    process.env.ELEVENLABS_VOICE_ID ||
    ''
  ).trim()
  const modelId = (
    env.ELEVENLABS_MODEL_ID ||
    process.env.ELEVENLABS_MODEL_ID ||
    DEFAULT_MODEL_ID
  ).trim()
  const baseUrl = (
    env.ELEVENLABS_BASE_URL ||
    process.env.ELEVENLABS_BASE_URL ||
    DEFAULT_BASE_URL
  )
    .trim()
    .replace(/\/+$/, '')

  let cachedVoiceId = configuredVoiceId
  const audioCache = new Map()

  async function resolveVoiceId() {
    if (cachedVoiceId) return cachedVoiceId

    const response = await fetch(`${baseUrl}/v1/voices`, {
      headers: {
        'xi-api-key': apiKey,
        Accept: 'application/json',
      },
    })

    if (!response.ok) {
      throw new Error(`ElevenLabs voices error (${response.status}).`)
    }

    const data = await response.json()
    const picked = pickBestVoice(data?.voices)
    if (!picked) {
      throw new Error('Nu există nicio voce disponibilă în contul ElevenLabs.')
    }

    cachedVoiceId = picked
    return cachedVoiceId
  }

  async function synthesize(rawText) {
    if (!apiKey) {
      const error = new Error('Cheia ELEVENLABS_API_KEY nu este configurată în .env.local.')
      error.statusCode = 503
      throw error
    }

    const text = String(rawText || '').trim().slice(0, MAX_TEXT_LENGTH)
    if (!text) {
      const error = new Error('Textul pentru voce lipsește.')
      error.statusCode = 400
      throw error
    }

    const voiceId = await resolveVoiceId()
    const cacheKey = `${voiceId}:${modelId}:${text}`
    if (audioCache.has(cacheKey)) {
      return audioCache.get(cacheKey)
    }

    const endpoint = `${baseUrl}/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text,
        model_id: modelId,
        language_code: 'ro',
        voice_settings: {
          stability: 0.68,
          similarity_boost: 0.75,
          style: 0.0,
          use_speaker_boost: true,
          speed: 0.92,
        },
      }),
    })

    if (!response.ok) {
      const details = await response.text().catch(() => '')
      const error = new Error(
        `Eroare ElevenLabs (${response.status})${details ? `: ${details.slice(0, 180)}` : ''}`,
      )
      error.statusCode = 502
      throw error
    }

    const audioBuffer = Buffer.from(await response.arrayBuffer())
    if (audioCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = audioCache.keys().next().value
      audioCache.delete(oldestKey)
    }
    audioCache.set(cacheKey, audioBuffer)
    return audioBuffer
  }

  return {
    isConfigured: Boolean(apiKey),
    modelId,
    synthesize,
  }
}
