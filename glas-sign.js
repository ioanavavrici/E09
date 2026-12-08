import { adultMuseumFallback, adultMuseumRedirect, findAdultMuseumReply, getAdultMuseumContext, isAdultMuseumQuestion } from './src/adult-museum-knowledge.js'
import { childMuseumFallback, findChildMuseumReply, getChildMuseumContext } from './src/child-museum-knowledge.js'
import { findMuseumReply, museumFacts } from './src/cucuteni-knowledge.js'

const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434'
const DEFAULT_OLLAMA_MODEL = 'gemma3:4b'

const MUSEUM_CONTEXT = 'Ești GLAS, ghidul muzeal al misiunii Vasul Cucuteni. Răspunde în română, în cel mult trei propoziții, folosind numai fișa locală. Spune când fișa nu conține răspunsul. Un detaliu general despre cultură nu este o certitudine despre exponat.\n' + museumFacts.map(([, fact]) => '- ' + fact).join('\n')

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

  async function translateVideo({ frames, timeline, detectedGestures: gestures }, signal) {
    if (!Array.isArray(frames) || frames.length === 0) {
      const error = new Error('Nu s-au primit cadre de la cameră.')
      error.statusCode = 400
      throw error
    }

    const detectedGestures = Array.isArray(gestures) ? gestures : []
    const gestureHint = detectedGestures.length > 0
      ? `\nAnaliza geometrică MediaPipe Hands a detectat următoarele posturi ale degetelor în secvență: ${detectedGestures.slice(-20).join(' -> ')}. Ține cont de ele!`
      : ''

    const prompt = 'Interpretează secvența în limba română dacă recunoști semne din limba semnelor române (LSR). ' +
      (timeline === true
        ? 'Imaginea este un colaj în ordine cronologică: stânga sus, dreapta sus, stânga jos. Ignoră spațiile goale. '
        : 'Imaginile sunt cadre din aceeași secvență, în ordine cronologică. ') +
      'Etichetele MediaPipe sunt indicii geometrice, nu traduceri. ' +
      'O palmă deschisă, arătarea sau o altă postură izolată nu indică singură un cuvânt sau o intenție. ' +
      'Folosește mișcarea, orientarea mâinilor și celelalte indicii vizibile. ' +
      'Dacă secvența este ambiguă, incompletă sau nu o recunoști ca LSR, întoarce {"text":"","intent":"none"}. ' +
      'Dacă recunoști semnele, întoarce JSON cu textul în română și intent egal cu chat. Fără explicații suplimentare.' +
      gestureHint

    const images = frames.length <= 3
      ? frames
      : [frames[0], frames[Math.floor(frames.length / 2)], frames.at(-1)]

    const timeout = AbortSignal.timeout(100000)
    let response
    try {
      response = await fetch(`${ollamaUrl}/api/chat`, {
        method: 'POST',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: ollamaModel,
          stream: false,
          format: 'json',
          options: { temperature: 0.1, num_predict: 64 },
          messages: [{ role: 'user', content: prompt, images }],
        }),
      })
    } catch (cause) {
      const timedOut = cause?.name === 'TimeoutError'
      const error = new Error(timedOut
        ? 'Ollama a depășit timpul de interpretare. Încearcă un gest mai scurt.'
        : 'GLAS nu se poate conecta la Ollama. Verifică dacă serverul local rulează.')
      error.statusCode = timedOut ? 504 : 503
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
        intent: parsed.intent === 'chat' ? 'chat' : 'none',
      }
    } catch {
      return { text: '', intent: 'none' }
    }
  }

  async function chat({ question, profile = 'sign', history = [] }) {
    const cleanQuestion = String(question || '').trim()
    if (!cleanQuestion) {
      const error = new Error('Întrebarea este goală.')
      error.statusCode = 400
      throw error
    }

    const isChild = profile === 'child'
    const isAdult = profile === 'adult'
    const recentQuestions = Array.isArray(history) ? history.filter((message) => message?.role === 'user')
      .slice(-2).map((message) => String(message.text || '')) : []
    if (isAdult && !isAdultMuseumQuestion(cleanQuestion, recentQuestions)) return { reply: adultMuseumRedirect }
    const quickReply = isChild || isAdult
    const exhibitReply = isChild ? findChildMuseumReply(cleanQuestion) : isAdult ? findAdultMuseumReply(cleanQuestion) : undefined
    if (exhibitReply) return { reply: exhibitReply }
    const fallbackReply = isChild ? childMuseumFallback : isAdult ? adultMuseumFallback : findMuseumReply(cleanQuestion)
    const styleNote = profile === 'teen'
      ? 'Adaptează explicația pentru un adolescent, dinamic și interesant.'
      : 'Folosește un ton clar, prietenos și informativ.'

    const recentMessages = Array.isArray(history)
      ? history.slice(quickReply ? -4 : -6).map((message) => ({
        role: message.role === 'user' ? 'user' : 'assistant',
        content: quickReply ? String(message.text || '').slice(0, 360) : String(message.text || ''),
      }))
      : []
    const museumContext = isChild
      ? getChildMuseumContext(cleanQuestion, recentMessages)
      : isAdult ? getAdultMuseumContext(cleanQuestion, recentQuestions) : MUSEUM_CONTEXT + '\n' + styleNote

    let response
    try {
      response = await fetch(`${ollamaUrl}/api/chat`, {
        method: 'POST',
        signal: AbortSignal.timeout(45000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: ollamaModel,
          stream: false,
          options: quickReply ? { temperature: 0.45, num_predict: 64 } : { temperature: 0.5 },
          messages: [
            { role: 'system', content: museumContext },
            ...(isAdult ? recentMessages.filter(({ role, content }) =>
              role === 'user' && isAdultMuseumQuestion(content),
            ) : recentMessages),
            { role: 'user', content: cleanQuestion },
          ],
        }),
      })
    } catch {
      return { reply: fallbackReply }
    }

    if (!response.ok) return { reply: fallbackReply }

    const data = await response.json().catch(() => null)
    const reply = String(data?.message?.content || '').trim() || fallbackReply
    const mentionsVase = (isChild || isAdult) && /\b(?:vas(?:ul)?|vase(?:le)?|vaz[aăe]|cucuteni)\b/i.test(reply)
    return { reply: mentionsVase ? fallbackReply : reply }
  }

  return {
    isConfigured: true,
    model: ollamaModel,
    translateVideo,
    chat,
  }
}
