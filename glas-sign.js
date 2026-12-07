const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434'
const DEFAULT_OLLAMA_MODEL = 'qwen2.5:7b'

function buildSystemPrompt(profile) {
  const tone =
    profile === 'child'
      ? 'Vorbește cald, jucăuș și simplu, pe înțelesul unui copil de 7-10 ani.'
      : 'Vorbește clar, cult și concis, ca un ghid muzeal profesionist din Bucovina.'

  return [
    'Ești GLAS, ghidul muzeal interactiv al expoziției „Comori de Artă și Frescă din Bucovina”.',
    tone,
    'Răspunde STRICT în limba română, în maximum 2 propoziții scurte și clare (sub 35 de cuvinte).',
    'Nu folosi liste, simboluri markdown sau emoji.',
  ].join(' ')
}

export function createGlasSignTranslator(env = {}) {
  const ollamaUrl = (env.OLLAMA_URL || process.env.OLLAMA_URL || DEFAULT_OLLAMA_URL).replace(/\/$/, '')
  const ollamaModel = env.OLLAMA_MODEL || process.env.OLLAMA_MODEL || DEFAULT_OLLAMA_MODEL

  async function chat({ question, profile = 'adult', history = [] }) {
    const cleanQuestion = String(question || '').trim()
    if (!cleanQuestion) {
      return { reply: 'Spune-mi ce ai vrea să afli despre acest exponat!' }
    }

    const recentMessages = Array.isArray(history)
      ? history.slice(-4).map((m) => ({
          role: m.role === 'Tu' ? 'user' : 'assistant',
          content: String(m.text || '').slice(0, 300),
        }))
      : []

    const messages = [
      { role: 'system', content: buildSystemPrompt(profile) },
      ...recentMessages,
      { role: 'user', content: cleanQuestion },
    ]

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)

    try {
      const response = await fetch(`${ollamaUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: ollamaModel,
          messages,
          stream: false,
          keep_alive: '30m',
          options: {
            num_predict: 75,
            temperature: 0.4,
          },
        }),
      })

      if (!response.ok) {
        throw new Error(`Ollama status ${response.status}`)
      }

      const data = await response.json()
      const reply = String(data?.message?.content || '').trim()
      return { reply: reply || 'Aceasta este o capodoperă a patrimoniului bucovinean.' }
    } finally {
      clearTimeout(timeout)
    }
  }

  async function translateVideo({ gesture, transcript, text } = {}) {
    const raw = String(text || transcript || gesture || '').trim()
    if (!raw) {
      return {
        text: 'Povestește-mi despre acest exponat.',
        intent: 'question',
      }
    }

    const isNavigate = /du-mă|du-ma|mergem|unde|exponat|arat/i.test(raw)
    return {
      text: raw,
      intent: isNavigate ? 'navigate' : 'question',
    }
  }

  return {
    chat,
    translateVideo,
  }
}