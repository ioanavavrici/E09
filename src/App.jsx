import { useEffect, useRef, useState } from 'react'
import MissionChallenge from './MissionChallenge'
import Welcome from './Welcome'
import useGlasSession from './useGlasSession'
import patrimoniuData from './data/patrimoniu-bucovina.json'
import './Chat.css'
import SignLanguagePanel from './SignLanguagePanel'

const roverImage = `${import.meta.env.BASE_URL}glas-rover.png`
const EXPONATE = patrimoniuData.exponate

const profileLabels = {
  child: 'Mod: Copil',
  adult: 'Mod: Adult',
  sign: 'Mod: Limbajul semnelor',
}

const activation = /\bhei[\s,.-]+glas\b/i
const audioBlobCache = new Map()

function splitSentences(text) {
  return String(text || '')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

async function fetchTtsBlobUrl(text, signal) {
  const key = text.trim()
  if (audioBlobCache.has(key)) {
    return audioBlobCache.get(key)
  }
  const response = await fetch(`/api/tts?text=${encodeURIComponent(key)}`, {
    signal,
  })
  if (!response.ok) throw new Error('TTS indisponibil')
  const blob = await response.blob()
  if (!blob.size) throw new Error('Audio gol')
  const url = URL.createObjectURL(blob)
  audioBlobCache.set(key, url)
  return url
}

function pickCalmFemaleVoice() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null
  const all = window.speechSynthesis.getVoices()
  if (!all.length) return null

  const roVoices = all.filter((v) => v.lang.toLowerCase().includes('ro'))
  const pool = roVoices.length > 0 ? roVoices : all

  return (
    pool.find((v) => /alina.*natural|alina.*online|ioana|elena|carmen|maria|female/i.test(v.name)) ||
    pool.find((v) => /alina|google/i.test(v.name)) ||
    pool[0]
  )
}

function getExhibitSummary(exponat, profile) {
  if (profile === 'child') return exponat.rezumatCopil
  return exponat.rezumatAdult
}

function getReply(question, profile, exponat) {
  const text = question.toLocaleLowerCase('ro-RO')

  if (/du-mă|du-ma|mergem|unde|arat|arăta|arata|ghideaz/.test(text)) {
    return `„${exponat.titlu}” este la stația expozițională. Pornesc acum spre exponat!`
  }
  if (/salut|bună|buna/.test(text)) {
    return `Salut! Acum suntem la „${exponat.titlu}” (${exponat.autorSauLoc}). Întreabă-mă orice despre această lucrare!`
  }
  if (/mulțumesc|multumesc/.test(text)) {
    return 'Cu mare drag! Sunt aici ori de câte ori ai nevoie.'
  }

  if (/cine|autor|pictat|pictor|unde se afl|loc|mănăstir|manastir/.test(text)) {
    return `Această lucrare (${exponat.titlu}) aparține de ${exponat.autorSauLoc} și datează din ${exponat.perioada}.`
  }

  if (/an|perioad|când|cand|vechi|secol/.test(text)) {
    return `Lucrarea „${exponat.titlu}” datează din ${exponat.perioada}.`
  }

  if (/detali|distinctiv|culoar|culori|pigment|stil|simbol|indiciu/.test(text)) {
    const distinct = exponat.detalii?.elementDistinctiv || exponat.indicii?.[0]
    return distinct
      ? `Un detaliu remarcabil la „${exponat.titlu}”: ${distinct}.`
      : getExhibitSummary(exponat, profile)
  }

  if (/despre|povest|explic|reprezint|ce este|ce e/.test(text)) {
    return getExhibitSummary(exponat, profile)
  }

  return `${getExhibitSummary(exponat, profile)} ${exponat.indicii?.[0] || ''}`.trim()
}

function getTravelSteps(status) {
  const sentState =
    status === 'requested'
      ? 'active'
      : status === 'in_transit' || status === 'arrived'
        ? 'done'
        : 'pending'

  const transitState =
    status === 'in_transit'
      ? 'active'
      : status === 'arrived'
        ? 'done'
        : 'pending'

  const arrivedState = status === 'arrived' ? 'done' : 'pending'

  return [
    {
      num: 1,
      title: 'Comandă trimisă',
      state: sentState,
      label:
        sentState === 'active'
          ? 'Activă'
          : sentState === 'done'
            ? 'Finalizată'
            : 'În așteptare',
    },
    {
      num: 2,
      title: 'În deplasare',
      state: transitState,
      label:
        transitState === 'active'
          ? 'În curs'
          : transitState === 'done'
            ? 'Finalizată'
            : 'În așteptare',
    },
    {
      num: 3,
      title: 'Sosire',
      state: arrivedState,
      label: arrivedState === 'done' ? 'Sosit' : 'În așteptare',
    },
  ]
}

function Chat({ profile, onBack }) {
  const { session, connectionError, send } = useGlasSession()
  const [selectedIndex, setSelectedIndex] = useState(0)
  const currentExhibit = EXPONATE[selectedIndex] || EXPONATE[0]

  const [showChallengeManual, setShowChallengeManual] = useState(false)
  const [question, setQuestion] = useState('')
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [voiceNote, setVoiceNote] = useState('')
  const [armed, setArmed] = useState(false)
  const [micStatus, setMicStatus] = useState('Microfon oprit')
  const [navigationError, setNavigationError] = useState('')
  const [sendingDestination, setSendingDestination] = useState(false)
  const [messages, setMessages] = useState([
    {
      id: 0,
      role: 'GLAS',
      text: `Salut! Ce vrei să afli despre „${EXPONATE[0].titlu}”?`,
    },
  ])

  const messagesContainerRef = useRef(null)

  const microphone = useRef({
    recognition: null,
    armed: false,
    speaking: false,
    waitingUntil: 0,
    timer: null,
  })

  const audioPlayback = useRef({
    element: null,
    abortController: null,
    sequence: 0,
  })

  const voice = useRef(true)
  const Recognition =
    window.SpeechRecognition || window.webkitSpeechRecognition

  const dynamicPrompts = [
    `Povestește-mi despre ${currentExhibit.titlu}`,
    'Cine a realizat lucrarea și din ce perioadă este?',
    'Care este detaliul ei distinctiv?',
  ]

  useEffect(() => {
    const el = messagesContainerRef.current
    if (!el) return
    el.scrollTo({
      top: el.scrollHeight,
      behavior: 'smooth',
    })
  }, [messages])

  // Pre-încălzire secvențială (una câte una) a replicilor pentru exponatul curent
  useEffect(() => {
    if (!voiceEnabled) return
    let cancelled = false

    async function warmQueue() {
      const items = [
        `Salut! Ce vrei să afli despre „${currentExhibit.titlu}”?`,
        ...dynamicPrompts.map((p) => getReply(p, profile, currentExhibit)),
      ]
      for (const sentence of items.flatMap(splitSentences)) {
        if (cancelled) break
        try {
          await fetchTtsBlobUrl(sentence)
        } catch {
          // ignorăm erorile de pre-încălzire
        }
      }
    }

    void warmQueue()
    return () => {
      cancelled = true
    }
  }, [selectedIndex, profile, voiceEnabled])

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    window.speechSynthesis.getVoices()
    window.speechSynthesis.onvoiceschanged = () => {
      window.speechSynthesis.getVoices()
    }
    return () => {
      window.speechSynthesis.onvoiceschanged = null
    }
  }, [])

  function stopAudioPlayback() {
    const audio = audioPlayback.current
    audio.sequence += 1
    audio.abortController?.abort()
    audio.abortController = null

    if (audio.element) {
      audio.element.onended = null
      audio.element.onerror = null
      audio.element.pause()
      audio.element.removeAttribute('src')
      audio.element = null
    }
  }

  function stopListening() {
    const mic = microphone.current
    mic.armed = false
    mic.waitingUntil = 0
    clearTimeout(mic.timer)
    mic.recognition?.abort()
    setArmed(false)
    setMicStatus('Microfon oprit')
  }

  function restartListening() {
    const mic = microphone.current
    clearTimeout(mic.timer)

    if (!mic.armed || mic.speaking) return

    mic.timer = setTimeout(() => {
      if (!mic.armed || mic.speaking) return

      try {
        mic.recognition.start()
      } catch {
        stopListening()
        setMicStatus('Microfonul nu a pornit. Poți scrie întrebarea.')
      }
    }, 350)
  }

  function pauseMicForSpeech() {
    const mic = microphone.current
    mic.speaking = true
    mic.waitingUntil = 0
    clearTimeout(mic.timer)
    mic.recognition?.abort()
    if (mic.armed) setMicStatus('GLAS vorbește (microfon în pauză)…')
  }

  function resumeMicAfterSpeech() {
    const mic = microphone.current
    if (!mic.speaking) return
    mic.speaking = false
    if (mic.armed) setMicStatus('Aștept „Hei, GLAS”')
    restartListening()
  }

  useEffect(() => {
    const mic = microphone.current
    const audio = audioPlayback.current

    return () => {
      mic.armed = false
      mic.speaking = false
      clearTimeout(mic.timer)

      if (mic.recognition) {
        mic.recognition.onend = null
        mic.recognition.onresult = null
        mic.recognition.onerror = null
        mic.recognition.abort()
      }

      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }

      audio.sequence += 1
      audio.abortController?.abort()
      if (audio.element) {
        audio.element.onended = null
        audio.element.onerror = null
        audio.element.pause()
      }
    }
  }, [])

  function speakWithBrowserFallback(text) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resumeMicAfterSpeech()
      return
    }
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'ro-RO'
    utterance.rate = 1.05
    utterance.pitch = 1.08

    const calmVoice = pickCalmFemaleVoice()
    if (calmVoice) {
      utterance.voice = calmVoice
      utterance.lang = calmVoice.lang
    }

    utterance.onend = () => resumeMicAfterSpeech()
    utterance.onerror = () => resumeMicAfterSpeech()
    window.speechSynthesis.speak(utterance)
  }

  async function speakAnswer(answer) {
    stopAudioPlayback()
    if (!voice.current) {
      resumeMicAfterSpeech()
      return
    }

    const audio = audioPlayback.current
    const seq = ++audio.sequence
    const controller = new AbortController()
    audio.abortController = controller
    pauseMicForSpeech()

    const sentences = splitSentences(answer)
    if (!sentences.length) {
      resumeMicAfterSpeech()
      return
    }

    const urlPromises = sentences.map((s) =>
      fetchTtsBlobUrl(s, controller.signal),
    )

    try {
      for (let i = 0; i < urlPromises.length; i += 1) {
        const blobUrl = await urlPromises[i]
        if (seq !== audio.sequence || !voice.current) return

        await new Promise((resolve, reject) => {
          const player = new Audio(blobUrl)
          audio.element = player
          player.onended = resolve
          player.onerror = () => reject(new Error('Eroare redare audio'))
          player.play().catch(reject)
        })
      }

      if (seq === audio.sequence) {
        stopAudioPlayback()
        resumeMicAfterSpeech()
      }
    } catch (err) {
      if (err?.name === 'AbortError' || seq !== audio.sequence) return
      stopAudioPlayback()
      speakWithBrowserFallback(answer)
    }
  }

  function handleSelectExhibit(event) {
    const index = Number(event.target.value)
    const next = EXPONATE[index]
    if (!next) return

    setSelectedIndex(index)
    const intro = `Țintă AR activă: „${next.titlu}” (${next.autorSauLoc}, ${next.perioada}). ${getExhibitSummary(next, profile)}`
    setMessages((current) => [
      ...current,
      { id: Date.now(), role: 'GLAS', text: intro },
    ])
    void speakAnswer(intro)
  }

  async function sendQuestion(rawQuestion) {
    const cleanQuestion = rawQuestion.trim()
    if (!cleanQuestion || !profile) return

    setQuestion('')
    const userMsg = { id: Date.now(), role: 'Tu', text: cleanQuestion }
    const updatedHistory = [...messages, userMsg]
    setMessages(updatedHistory)

    const isDirectFactQuery =
      /povestește|povesteste|despre|explic|reprezint|ce este|ce e|cine|autor|pictat|pictor|unde|loc|mănăstir|manastir|an|perioad|când|cand|vechi|secol|detali|distinctiv|culoar|culori|pigment|stil|simbol|indiciu|du-mă|du-ma|mergem|salut|bună|buna|mulțumesc|multumesc/i.test(
        cleanQuestion,
      )

    let answer = ''
    if (isDirectFactQuery) {
      answer = getReply(cleanQuestion, profile, currentExhibit)
    } else {
      const contextualQuestion = `[Exponat activ AR: ${currentExhibit.titlu} — ${currentExhibit.autorSauLoc}, ${currentExhibit.perioada}. Detalii: ${currentExhibit.rezumatAdult}] ${cleanQuestion}`

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: contextualQuestion,
            profile,
            history: updatedHistory,
          }),
        })
        if (response.ok) {
          const data = await response.json()
          answer = data.reply
        }
      } catch {
        // fallback local mai jos
      }

      if (!answer) {
        answer = getReply(cleanQuestion, profile, currentExhibit)
      }
    }

    setMessages((current) => [
      ...current,
      { id: Date.now() + 1, role: 'GLAS', text: answer },
    ])
    void speakAnswer(answer)
  }

  function startListening() {
    if (!Recognition) return

    const mic = microphone.current
    const recognition = new Recognition()

    recognition.lang = 'ro-RO'
    recognition.continuous = true
    recognition.interimResults = false

    mic.recognition = recognition
    mic.armed = true
    mic.waitingUntil = 0
    setArmed(true)

    recognition.onstart = () => {
      if (!mic.speaking) setMicStatus('Aștept „Hei, GLAS”')
    }

    recognition.onresult = (event) => {
      if (!mic.armed || mic.speaking) return

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index]
        if (!result.isFinal) continue

        const transcript = result[0].transcript.trim()
        const match = activation.exec(transcript)

        if (match) {
          const rest = transcript
            .slice(match.index + match[0].length)
            .replace(/^[\s,.:;!?-]+/, '')

          if (rest) {
            mic.waitingUntil = 0
            sendQuestion(rest)
            return
          }

          mic.waitingUntil = Date.now() + 7000
          setMicStatus('Te ascult. Spune întrebarea.')
          continue
        }

        if (mic.waitingUntil > Date.now()) {
          mic.waitingUntil = 0
          setMicStatus('Aștept „Hei, GLAS”')
          sendQuestion(transcript)
          return
        }

        mic.waitingUntil = 0
        setMicStatus('Aștept „Hei, GLAS”')
      }
    }

    recognition.onerror = (event) => {
      if (['not-allowed', 'service-not-allowed', 'audio-capture', 'network'].includes(event.error)) {
        stopListening()
        setMicStatus('Ascultarea nu este disponibilă. Poți scrie întrebarea.')
      }
    }

    recognition.onend = restartListening

    try {
      recognition.start()
    } catch {
      stopListening()
      setMicStatus('Microfonul nu a pornit. Poți scrie întrebarea.')
    }
  }

  async function visitArtifact() {
    setSendingDestination(true)
    setNavigationError('')

    try {
      await send('visit', 'cucuteni-vase')
    } catch (error) {
      setNavigationError(error?.message || 'Nu am putut trimite destinația către rover.')
    } finally {
      setSendingDestination(false)
    }
  }

  async function resetMission() {
    setNavigationError('')
    setShowChallengeManual(false)
    try {
      await send('reset')
    } catch (error) {
      setNavigationError(error?.message || 'Nu am putut reseta traseul.')
    }
  }

  function handleSignTranslated({ text, intent }) {
    sendQuestion(text)
    const wantsToGo =
      intent === 'navigate' || /du-mă|du-ma|mergem|arat|arăta|arata|unde/.test(text.toLowerCase())

    if (wantsToGo && !navigationActive && !sendingDestination) {
      void visitArtifact()
    }
  }

  function toggleVoice() {
    const next = !voice.current
    voice.current = next
    setVoiceEnabled(next)
    setVoiceNote('')

    if (!next) {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
      stopAudioPlayback()
      resumeMicAfterSpeech()
    }
  }

  const navigationActive =
    session.status === 'requested' || session.status === 'in_transit'
  const travelSteps = getTravelSteps(session.status)
  const isChallengeOpen = session.status === 'arrived' || showChallengeManual
  const lastGlasMessage = [...messages]
    .reverse()
    .find((m) => m.role === 'GLAS')?.text

  return (
    <div className="glas-chat-page" data-profile={profile}>
      <main className="glas-chat">
        <div className="glas-chat-topbar">
          <button
            type="button"
            className="glas-btn glas-btn-secondary"
            onClick={onBack}
          >
            ← Schimbă modul
          </button>

          <div className="glas-topbar-pills">
            <span className="glas-pill glas-profile-indicator">
              {profileLabels[profile] || profile}
            </span>
            {session.isSimulation && (
              <span className="glas-pill glas-pill-sim">SIMULARE DEPLASARE</span>
            )}
          </div>
        </div>

        <section className="glas-surface-card" aria-label="Conversația cu GLAS">
          <header className="glas-chat-header">
            <div className="glas-chat-brand">
              <img
                src={roverImage}
                alt="Mascota GLAS"
                className="glas-header-avatar"
              />
              <div>
                <h1>Vorbește cu GLAS</h1>
                <p>Țintă AR: {currentExhibit.titlu}</p>
              </div>
            </div>

            <select
              aria-label="Simulează ținta AR"
              className="glas-ar-select"
              value={selectedIndex}
              onChange={handleSelectExhibit}
            >
              {EXPONATE.map((item, idx) => (
                <option key={item.id} value={idx}>
                  AR · {item.titlu}
                </option>
              ))}
            </select>
          </header>

          <div className="glas-audio-bar">
            {Recognition && (
              <button
                type="button"
                className="glas-btn"
                onClick={armed ? stopListening : startListening}
              >
                {armed ? 'Oprește microfonul' : 'Activează microfonul'}
              </button>
            )}

            <button
              type="button"
              className="glas-btn glas-btn-secondary"
              onClick={toggleVoice}
            >
              {voiceEnabled ? 'Oprește vocea' : 'Pornește vocea'}
            </button>

            <span className="glas-mic-status" role="status">
              {micStatus}
            </span>

            {voiceNote && (
              <span className="glas-voice-note" role="status">
                {voiceNote}
              </span>
            )}
          </div>

          {profile === 'sign' && (
            <SignLanguagePanel
              onTranslated={handleSignTranslated}
              disabled={sendingDestination}
            />
          )}

          <div
            ref={messagesContainerRef}
            className="glas-messages"
            role="log"
            aria-label="Mesaje"
          >
            {messages.map((message) => (
              <div
                key={message.id}
                className="glas-msg-row"
                data-role={message.role}
              >
                {message.role === 'GLAS' && (
                  <img
                    src={roverImage}
                    alt=""
                    aria-hidden="true"
                    className="glas-msg-avatar"
                  />
                )}
                <div className="glas-msg-bubble">
                  <span className="glas-msg-sender">{message.role}</span>
                  <p>{message.text}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="glas-composer">
            <div className="glas-suggestions" aria-label="Întrebări sugerate">
              {dynamicPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="glas-btn glas-chip-btn"
                  onClick={() => sendQuestion(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>

            <form
              className="glas-form"
              onSubmit={(event) => {
                event.preventDefault()
                sendQuestion(question)
              }}
            >
              <label htmlFor="question" className="glas-sr-only">
                Întrebarea ta
              </label>
              <input
                id="question"
                placeholder={`Întreabă despre „${currentExhibit.titlu}”…`}
                value={question}
                maxLength={300}
                onChange={(event) => setQuestion(event.target.value)}
              />
              <button type="submit" className="glas-btn" disabled={!question.trim()}>
                Trimite
              </button>
            </form>
          </div>
        </section>

        <section
          className="glas-surface-card"
          aria-label="Deplasare și activitate interactivă"
        >
          <div className="glas-nav-header">
            <div>
              <h2>Deplasare și activitate la exponat</h2>
            </div>
            <div className="glas-nav-actions">
              <button
                type="button"
                className="glas-btn"
                onClick={visitArtifact}
                disabled={sendingDestination || navigationActive}
              >
                Du-mă la exponat
              </button>

              <button
                type="button"
                className="glas-btn glas-btn-outline"
                onClick={() => setShowChallengeManual((v) => !v)}
              >
                {profile === 'child'
                  ? isChallengeOpen
                    ? 'Ascunde jocul'
                    : 'Joc: Găsește diferențele'
                  : isChallengeOpen
                    ? 'Ascunde quiz-ul'
                    : 'Deschide quiz-ul grilă'}
              </button>

              {session.status !== 'idle' && (
                <button
                  type="button"
                  className="glas-btn glas-btn-secondary"
                  onClick={resetMission}
                >
                  Resetează traseul
                </button>
              )}
            </div>
          </div>

          <ol className="glas-stepper" aria-label="Etapele deplasării">
            {travelSteps.map((step) => (
              <li
                key={step.num}
                className="glas-step"
                data-step-state={step.state}
              >
                <span className="glas-step-num" aria-hidden="true">
                  {step.state === 'done' ? '✓' : step.num}
                </span>
                <div className="glas-step-copy">
                  <strong>{step.title}</strong>
                  <span>{step.label}</span>
                </div>
              </li>
            ))}
          </ol>

          <div
            className="glas-nav-status"
            data-status={session.status}
            role="status"
          >
            {session.status === 'idle' && (
              <p>
                Stare: În așteptare. Poți porni spre exponat sau deschide direct{' '}
                {profile === 'child'
                  ? 'jocul „Găsește diferențele”.'
                  : 'quiz-ul de evaluare.'}
              </p>
            )}
            {session.status === 'requested' && (
              <p>
                Stare: Comandă trimisă (#{session.commandId}). Roverul așteaptă
                confirmarea de pornire…
              </p>
            )}
            {session.status === 'in_transit' && (
              <p>
                Stare: În deplasare spre {currentExhibit.titlu} (#{session.commandId}).
                Camera roverului caută markerul stației.
              </p>
            )}
            {session.status === 'arrived' && (
              <p>
                Stare: Sosit la {currentExhibit.titlu} (#{session.commandId}). Activitatea
                este deschisă mai jos!
              </p>
            )}
            {session.status === 'error' && (
              <p>
                Stare: Eroare rover (#{session.commandId}):{' '}
                {session.error || 'Deplasarea a fost întreruptă.'}
              </p>
            )}
            {session.commandId > 0 && (
              <p className="glas-nav-meta">
                Stare tehnică: <code>{session.status}</code> · Destinație:{' '}
                <code>{session.destination || '—'}</code>
              </p>
            )}
            {(connectionError || navigationError) && (
              <p>
                {navigationError || 'Conexiunea cu serverul GLAS este indisponibilă.'}
              </p>
            )}
          </div>

          {isChallengeOpen && (
            <MissionChallenge
              key={`${profile}-${currentExhibit.id}-${session.commandId}`}
              profile={profile}
              exhibit={currentExhibit}
              lastAiReply={lastGlasMessage}
              onReset={resetMission}
            />
          )}
        </section>
      </main>
    </div>
  )
}

export default function App() {
  const [profile, setProfile] = useState(null)

  if (!profile) return <Welcome onContinue={setProfile} />

  return <Chat profile={profile} onBack={() => setProfile(null)} />
}