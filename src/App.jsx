import { useEffect, useRef, useState } from 'react'
import MissionChallenge from './MissionChallenge'
import Welcome from './Welcome'
import useGlasSession from './useGlasSession'
import './Chat.css'
import SignLanguagePanel from './SignLanguagePanel'

const roverImage = `${import.meta.env.BASE_URL}glas-rover.png`

const profileLabels = {
  child: 'Mod: Copil',
  teen: 'Mod: Adolescent',
  adult: 'Mod: Adult',
  sign: 'Mod: Limbajul semnelor',
}

const prompts = ['Din ce e făcut vasul?', 'Ce decor are vasul?']
const activation = /\bhei[\s,.-]+glas\b/i

function getReply(question, profile) {
  const text = question.toLocaleLowerCase('ro-RO')
  const facts = []

  if (/material|făcut|facut|lut|ceramic/.test(text)) {
    facts.push('Vasul din misiunea noastră este făcut din lut.')
  }

  if (/decor|spiral|model|motiv/.test(text)) {
    facts.push('Pe vasul din misiunea noastră apare o spirală repetată.')
if (/du-mă|du-ma|mergem|unde|arat|arăta|arata|ghideaz/.test(text)) {
  return 'Vasul Cucuteni este la stația principală. Pornesc acum spre el!'
}
if (/salut|bună|buna/.test(text)) {
  return 'Salut! Mă bucur să comunicăm. Întreabă-mă despre Vasul Cucuteni sau arată-mi dacă vrei să mergem la el.'
}
if (/mulțumesc|multumesc/.test(text)) {
  return 'Cu mare drag! Sunt aici ori de câte ori ai nevoie.'
} }

  if (!facts.length) {
    return 'Poți să mă întrebi despre materialul sau decorul vasului.'
  }

  const answer = facts.join(' ')

  if (profile === 'child') {
    return `${answer} Încearcă să urmărești forma cu degetul!`
  }

  if (profile === 'teen') {
    return `Indiciu pentru dosar: ${answer}`
  }

  return answer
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
  const [question, setQuestion] = useState('')
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [voiceNote, setVoiceNote] = useState('')
  const [armed, setArmed] = useState(false)
  const [micStatus, setMicStatus] = useState('Microfon oprit')
  const [navigationError, setNavigationError] = useState('')
  const [sendingDestination, setSendingDestination] = useState(false)
  const [messages, setMessages] = useState([
    { id: 0, role: 'GLAS', text: 'Salut! Ce vrei să afli despre vasul Cucuteni?' },
  ])

  const microphone = useRef({
    recognition: null,
    armed: false,
    speaking: false,
    waitingUntil: 0,
    timer: null,
  })

  const audioPlayback = useRef({
    element: null,
    objectUrl: null,
    abortController: null,
    sequence: 0,
  })

  const voice = useRef(true)
  const nextMessageId = useRef(1)
  const Recognition =
    window.SpeechRecognition || window.webkitSpeechRecognition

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

    if (audio.objectUrl) {
      URL.revokeObjectURL(audio.objectUrl)
      audio.objectUrl = null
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

      audio.sequence += 1
      audio.abortController?.abort()
      if (audio.element) {
        audio.element.onended = null
        audio.element.onerror = null
        audio.element.pause()
      }
      if (audio.objectUrl) {
        URL.revokeObjectURL(audio.objectUrl)
      }
    }
  }, [])

  async function speakAnswer(answer) {
  stopAudioPlayback()
  if (!voice.current) {
    resumeMicAfterSpeech()
    return
  }

  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(answer)
    utterance.lang = 'ro-RO'
    utterance.rate = 0.96
    utterance.onend = () => resumeMicAfterSpeech()
    utterance.onerror = () => resumeMicAfterSpeech()
    pauseMicForSpeech()
    window.speechSynthesis.speak(utterance)
  } else {
    resumeMicAfterSpeech()
  }
}

  async function sendQuestion(rawQuestion) {
  const question = rawQuestion.trim()
  if (!question || !profile) return

  const userMsg = { id: Date.now(), role: 'user', text: question }
  const updatedHistory = [...messages, userMsg]
  setMessages(updatedHistory)

  let answer = ''
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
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
    answer = getReply(question, profile)
  }

  setMessages((current) => [...current, { id: Date.now() + 1, role: 'glas', text: answer }])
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
      stopAudioPlayback()
      resumeMicAfterSpeech()
    }
  }

  const navigationActive =
    session.status === 'requested' || session.status === 'in_transit'
  const travelSteps = getTravelSteps(session.status)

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
                <p>Misiunea: Vasul Cucuteni</p>
              </div>
            </div>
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
          {profile === 'sign' && (
  <SignLanguagePanel
    onTranslated={handleSignTranslated}
    disabled={sendingDestination}
  />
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

          <div className="glas-messages" role="log" aria-label="Mesaje">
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
              {prompts.map((prompt) => (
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
                placeholder="Scrie o întrebare despre Vasul Cucuteni…"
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
          aria-label="Deplasare către exponat"
        >
          <div className="glas-nav-header">
            <div>
              <h2>Deplasare spre exponat</h2>
            </div>
            <div className="glas-nav-actions">
              <button
                type="button"
                className="glas-btn"
                onClick={visitArtifact}
                disabled={sendingDestination || navigationActive}
              >
                Du-mă la vas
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
              <p>Stare: În așteptare. Apasă „Du-mă la vas” pentru a porni.</p>
            )}
            {session.status === 'requested' && (
              <p>
                Stare: Comandă trimisă (#{session.commandId}). Roverul așteaptă
                confirmarea de pornire…
              </p>
            )}
            {session.status === 'in_transit' && (
              <p>
                Stare: În deplasare spre Vasul Cucuteni (#{session.commandId}).
                Camera roverului caută markerul stației.
              </p>
            )}
            {session.status === 'arrived' && (
              <p>
                Stare: Sosit la Vasul Cucuteni (#{session.commandId}). Provocarea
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

          {session.status === 'arrived' && (
            <MissionChallenge
              key={`${profile}-${session.commandId}`}
              profile={profile}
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
