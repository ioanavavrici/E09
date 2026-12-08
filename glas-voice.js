import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts'

export const GLAS_VOICE = 'en-US-AvaMultilingualNeural'
const xmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;' }
const legacyDiacritics = { 'ş': 'ș', 'Ş': 'Ș', 'ţ': 'ț', 'Ţ': 'Ț' }

export function sanitizeTextForTts(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/[şŞţŢ]/g, (letter) => legacyDiacritics[letter])
    .replace(/[*_#`~]/g, '')
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200)
}

export async function renderGlasVoice(text) {
  const clean = sanitizeTextForTts(text)
  if (!clean) return Buffer.alloc(0)

  const edgeTts = new MsEdgeTTS()
  let timeout
  const render = async () => {
    await edgeTts.setMetadata(GLAS_VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, {
      voiceLocale: 'ro-RO',
    })
    const { audioStream } = edgeTts.toStream(clean.replace(/[&<>]/g, (character) => xmlEntities[character]), {
      rate: '+4%',
      pitch: '+0Hz',
    })
    const chunks = []
    for await (const chunk of audioStream) chunks.push(chunk)
    return Buffer.concat(chunks)
  }

  try {
    return await Promise.race([
      render(),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Sinteza vocală a depășit timpul de așteptare.')), 15000)
      }),
    ])
  } finally {
    clearTimeout(timeout)
    edgeTts.close()
  }
}
