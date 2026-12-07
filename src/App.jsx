import { useEffect, useRef, useState } from 'react'
import SignLanguagePanel from './SignLanguagePanel'
import referenceExamples from './lsr-reference-examples.json'
import headReferences from './lsr-head-references.json'
import { summarizeHeadRelation } from './lsr-head'
import { prepareSignExample, readSignExamples, recognizeCameraSign, saveSignExamples } from './lsr-demo'
import { findMuseumReply } from './cucuteni-knowledge'
import MissionChallenge from './MissionChallenge'
import Welcome from './Welcome'
import useGlasSession from './useGlasSession'
import './Chat.css'

const roverImage = `${import.meta.env.BASE_URL}glas-rover.png`

const starterVocabulary = Object.keys(referenceExamples)

const profileLabels = {
  child: 'Mod: Copil',
  teen: 'Mod: Adolescent',
  adult: 'Mod: Adult',
  sign: 'Mod: Gesturi',
}

const prompts = ['Din ce e făcut vasul?', 'Ce decor are vasul?', 'Unde este muzeul?', 'Ce expoziție pot vedea?']
const basicMessages = ['Bună ziua!', 'Mulțumesc!', 'Nu am înțeles.', 'Am nevoie de ajutor.']
const activation = /\bhei[\s,.-]+glas\b/i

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
  const [personalSignExamples, setPersonalSignExamples] = useState(() => {
    if (profile !== 'sign') return {}
    return readSignExamples(window.localStorage, referenceExamples)
  })
  const [selectedSign, setSelectedSign] = useState(starterVocabulary[0])
  const [newSignLabel, setNewSignLabel] = useState('')
  const [exampleLabel, setExampleLabel] = useState(null)
  const [signStatus, setSignStatus] = useState('')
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
    setVoiceNote('')

    if (!voice.current) {
      resumeMicAfterSpeech()
      return
    }

    const audio = audioPlayback.current
    const sequence = audio.sequence
    const controller = new AbortController()
    audio.abortController = controller

    try {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: answer }),
        signal: controller.signal,
      })

      if (!response.ok) {
        throw new Error(`TTS HTTP ${response.status}`)
      }

      const blob = await response.blob()
      if (audio.sequence !== sequence || !voice.current) {
        resumeMicAfterSpeech()
        return
      }

      const objectUrl = URL.createObjectURL(blob)
      const element = new Audio(objectUrl)
      audio.objectUrl = objectUrl
      audio.element = element

      const finishPlayback = (hadError = false) => {
        if (audio.sequence === sequence) {
          stopAudioPlayback()
        } else {
          URL.revokeObjectURL(objectUrl)
        }
        if (hadError) {
          setVoiceNote('Audio indisponibil — conversația continuă în scris.')
        }
        resumeMicAfterSpeech()
      }

      element.onended = () => finishPlayback(false)
      element.onerror = () => finishPlayback(true)

      pauseMicForSpeech()
      await element.play()
    } catch (error) {
      if (error?.name === 'AbortError') {
        resumeMicAfterSpeech()
        return
      }
      if (audio.sequence === sequence) {
        stopAudioPlayback()
      }
      setVoiceNote('Audio indisponibil — conversația continuă în scris.')
      resumeMicAfterSpeech()
    }
  }

  const chatController = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    chatController.current = controller
    return () => controller.abort()
  }, [])

  async function sendQuestion(value) {
    const text = value.trim()
    if (!text) return

    const signal = chatController.current.signal
    const userId = nextMessageId.current++
    const botId = nextMessageId.current++

    // Display text immediately in chat before generating audio
    setMessages((previous) => [
      ...previous,
      { id: userId, role: 'Tu', text },
      { id: botId, role: 'GLAS', text: 'Pregătesc răspunsul…' },
    ])
    setQuestion('')

    let answer = findMuseumReply(text)
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: text, profile }),
        signal,
      })
      if (response.ok) answer = (await response.json()).reply || answer
    } catch {
      // Fișa locală rămâne disponibilă dacă serverul sau Ollama nu răspund.
    }

    if (signal.aborted) return
    setMessages((current) => current.map((item) =>
      item.id === botId ? { ...item, text: answer } : item,
    ))
    if (profile !== 'sign') void speakAnswer(answer)
  }

  function showLocalMessage(text, role = 'Tu') {
    const visitor = { id: nextMessageId.current++, role, text }
    const reply = { id: nextMessageId.current++, role: 'GLAS', text: findMuseumReply(text) }
    setMessages((current) => [...current, visitor, reply])
  }

  const vocabulary = [...new Set([...starterVocabulary, ...Object.keys(personalSignExamples)])]
  const signExamples = Object.fromEntries(vocabulary.map((label) => [label, [
    ...(Object.hasOwn(referenceExamples, label) ? referenceExamples[label] : []),
    ...(Object.hasOwn(personalSignExamples, label) ? personalSignExamples[label] : []),
  ]]))
  const readySigns = Object.values(signExamples).filter((samples) => samples.length >= 2).length

  function addSignLabel(event) {
    event.preventDefault()
    const label = newSignLabel.trim().replace(/\s+/g, ' ')
    if (!label || exampleLabel) return
    const matchingLabel = vocabulary.find((word) => word.localeCompare(label, 'ro', { sensitivity: 'accent' }) === 0)
    setSelectedSign(matchingLabel ?? label)
    setNewSignLabel('')
    if (matchingLabel) return
    const updated = { ...personalSignExamples, [label]: [] }
    setPersonalSignExamples(updated)
    const persisted = saveSignExamples(window.localStorage, updated)
    setSignStatus(persisted ? 'Cuvânt adăugat. Înregistrează două exemple.' :
      'Cuvânt adăugat pentru sesiunea curentă. Browserul nu a putut salva vocabularul.')
  }

  function recognizeSequence(samples, headSamples) {
    const example = prepareSignExample(samples)
    if (!example) {
      setSignStatus('Nu am prins suficient din semn. Repetă cu mâinile în cadru.')
      return
    }
    if (exampleLabel) {
      const previous = Object.hasOwn(personalSignExamples, exampleLabel) ? personalSignExamples[exampleLabel] : []
      const examples = [...previous, example].slice(-6)
      const updated = { ...personalSignExamples, [exampleLabel]: examples }
      setPersonalSignExamples(updated)
      setExampleLabel(null)
      const persisted = saveSignExamples(window.localStorage, updated)
      setSignStatus(exampleLabel + ' · ' + examples.length + ' exemple personale.' +
        (persisted ? '' : ' Exemplele nu s-au putut păstra după reîncărcare.'))
      return
    }

    const head = summarizeHeadRelation(headSamples)
    const label = recognizeCameraSign(samples, example, signExamples, { head, references: headReferences })
    if (!label) {
      setSignStatus(head
        ? 'MediaPipe a urmărit semnul, dar GLAS nu l-a putut identifica dintre variantele cunoscute.'
        : 'Am urmărit mâinile, dar nu am avut un reper clar al feței pentru a confirma semnul.')
      return
    }
    setSignStatus('Recunoscut: ' + label)
    showLocalMessage(label, 'LSR · demo')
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
            <>
              <SignLanguagePanel onDetected={recognizeSequence} />
              <details>
                <summary>Vocabular și exemple suplimentare</summary>
              <div className="glas-sign-controls">
                <label>
                  Semn LSR pentru exemple
                  <select value={selectedSign} disabled={Boolean(exampleLabel)}
                    onChange={(event) => setSelectedSign(event.target.value)}>
                    {vocabulary.map((label) => (
                      <option key={label} value={label}>{label} ({Object.hasOwn(signExamples, label) ? signExamples[label].length : 0} exemple)</option>
                    ))}
                  </select>
                </label>
                <button type="button" className="glas-btn glas-btn-secondary"
                  onClick={() => {
                    setExampleLabel(exampleLabel ? null : selectedSign)
                    setSignStatus(exampleLabel ? '' : 'Fă semnul „' + selectedSign + '”, apoi coboară mâinile.')
                  }}>
                  {exampleLabel ? 'Anulează înregistrarea' : 'Înregistrează exemplu'}
                </button>
              </div>
              <form className="glas-sign-controls" onSubmit={addSignLabel}>
                <label>
                  Cuvânt nou
                  <input value={newSignLabel} maxLength={60} disabled={Boolean(exampleLabel)}
                    onChange={(event) => setNewSignLabel(event.target.value)} />
                </label>
                <button type="submit" className="glas-btn glas-btn-secondary"
                  disabled={Boolean(exampleLabel) || !newSignLabel.trim()}>
                  Adaugă cuvânt
                </button>
              </form>
              <p className="glas-mic-status">{readySigns} din {vocabulary.length} cuvinte cu exemple suficiente</p>
              </details>
              <p className="glas-mic-status" role="status">{signStatus ||
                (readySigns + ' semne gata de încercat. Deschide Vocabular pentru lista completă.')}</p>
            </>
          )}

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
            {profile === 'sign' && (
              <div className="glas-suggestions" role="group" aria-label="Mesaje rapide">
                {basicMessages.map((message) => (
                  <button key={message} type="button" className="glas-btn glas-btn-secondary"
                    onClick={() => showLocalMessage(message)}>
                    {message}
                  </button>
                ))}
              </div>
            )}
            <div className="glas-suggestions" aria-label="Întrebări sugerate">
              {prompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="glas-btn glas-chip-btn"
                  onClick={() => {
                    if (profile === 'sign') showLocalMessage(prompt)
                    else void sendQuestion(prompt)
                  }}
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
