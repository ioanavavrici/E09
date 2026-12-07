const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434'
const DEFAULT_OLLAMA_MODEL = 'gemma3:4b'

const MUSEUM_CONTEXT = `Ești GLAS, un ghid muzeal prietenos și accesibil la Muzeul Național al Bucovinei, în fața exponatului „Vasul Cucuteni” (ceramică pictată neolitică, cultura Cucuteni, vechime ~5500-6000 ani, lut fin ars, decorat cu spirale și motive geometrice în alb, roșu și negru).
Răspunde scurt (maxim 2-3 propoziții clare), cald și natural în limba română, astfel încât răspunsul să fie ușor de citit și de ascultat vocal.`

export function createGlasSignTranslator(env = {}) {
  const ollamaUrl = (
    env.OLLAMA_BASE_URL ||
    process.env.OLLAMA_BASE_URL ||
    DEFAULT_OLLAMA_URL
  )
    .trim()
    .replace(/\/+$/, '')

  const ollamaModel = (
    env.OLLAMA_SIGN_MODEL ||
    process.env.OLLAMA_SIGN_MODEL ||
    DEFAULT_OLLAMA_MODEL
  ).trim()

  async function translateVideo({ frames, detectedGestures = [] }) {
    if (!Array.isArray(frames) || frames.length === 0) {
      const error = new Error('Nu s-au primit cadre de la cameră.')
      error.statusCode = 400
      throw error
    }

    const gestureHint =
      detectedGestures.length > 0
        ? `\nAnaliza geometrică MediaPipe Hands a detectat următoarele posturi ale degetelor în secvență: ${detectedGestures.join(' -> ')}. Ține cont de ele!`
        : ''

    const prompt = `Ești un interpret expert în limbajul semnelor (ASL, LSR și gesturi naturale) într-un muzeu, la exponatul „Vasul Cucuteni”.
Aceste imagini sunt cadre succesive dintr-un clip de 3.5 secunde cu vizitatorul.${gestureHint}
Tradu în limba română naturală ce vrea să spună sau să întrebe vizitatorul.

Reguli:
- Tradu întotdeauna cea mai probabilă semnificație a gesturilor/semnelor văzute (ex: „Salut!”, „OK / Bine”, „Mulțumesc”, „Din ce material este făcut vasul?”, „Ce decor are vasul?”, „Vreau să merg la vas / Du-mă la vas”, „Spune-mi mai multe despre vas”).
- Dacă gestul arată direcție, arătare spre înainte sau dorința de a merge la exponat, setează "intent": "navigate". Altfel "intent": "chat".
- Returnează "intent": "none" DOAR dacă în imagini și în MediaPipe nu există nicio mână.

Răspunde STRICT în format JSON valid:
{
  "text": "fraza tradusă în română",
  "intent": "chat" | "navigate" | "none"
}`

    let response
    try {
      response = await fetch(`${ollamaUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: ollamaModel,
          stream: false,
          format: 'json',
          options: { temperature: 0.2 },
          messages: [
            {
              role: 'user',
              content: prompt,
              images: frames,
            },
          ],
        }),
      })
    } catch {
      const error = new Error('Ollama nu este pornit. Deschide aplicația Ollama.')
      error.statusCode = 503
      throw error
    }

    if (!response.ok) {
      const details = await response.text().catch(() => '')
      const error = new Error(
        `Eroare Ollama (${response.status})${details ? `: ${details.slice(0, 150)}` : ''}`,
      )
      error.statusCode = 502
      throw error
    }

    const data = await response.json()
    const rawText = data?.message?.content || '{}'

    try {
      const parsed = JSON.parse(rawText)
      return {
        text: String(parsed.text || '').trim(),
        intent: ['chat', 'navigate', 'none'].includes(parsed.intent)
          ? parsed.intent
          : 'chat',
      }
    } catch {
      return { text: rawText.trim(), intent: 'chat' }
    }
  }

  async function chat({ question, profile = 'sign', history = [] }) {
    const cleanQuestion = String(question || '').trim()
    if (!cleanQuestion) {
      const error = new Error('Întrebarea este goală.')
      error.statusCode = 400
      throw error
    }

    const styleNote =
      profile === 'child'
        ? 'Adaptează explicația pe înțelesul unui copil de 8-10 ani, jucăuș și simplu.'
        : profile === 'teen'
          ? 'Adaptează explicația pentru un adolescent, dinamic și interesant.'
          : 'Folosește un ton clar, prietenos și informativ.'

    const recentMessages = Array.isArray(history)
      ? history.slice(-6).map((msg) => ({
          role: msg.role === 'user' ? 'user' : 'assistant',
          content: String(msg.text || ''),
        }))
      : []

    let response
    try {
      response = await fetch(`${ollamaUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: ollamaModel,
          stream: false,
          options: { temperature: 0.5 },
          messages: [
            { role: 'system', content: `${MUSEUM_CONTEXT}\n${styleNote}` },
            ...recentMessages,
            { role: 'user', content: cleanQuestion },
          ],
        }),
      })
    } catch {
      const error = new Error('Ollama nu răspunde. Verifică dacă este pornit.')
      error.statusCode = 503
      throw error
    }

    if (!response.ok) {
      const error = new Error(`Eroare Ollama chat (${response.status})`)
      error.statusCode = 502
      throw error
    }

    const data = await response.json()
    const reply = String(data?.message?.content || '').trim()
    return { reply }
  }

  return {
    isConfigured: true,
    model: ollamaModel,
    translateVideo,
    chat,
  }
}