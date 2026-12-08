import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import CucuteniChallenge from './CucuteniChallenge'
import { findMuseumReply } from './cucuteni-knowledge'
import Welcome from './Welcome'
import useGlasSession from './useGlasSession'
import './Chat.css'

const Museum = lazy(() => import('./Museum.jsx'))
const SignLanguagePanel = lazy(() => import('./SignLanguagePanel.jsx'))
const roverImage = `${import.meta.env.BASE_URL}glas-rover.png`

const profileLabels = {
  child: 'Mod: Copil',
  teen: 'Mod: Adolescent',
  adult: 'Mod: Adult',
  sign: 'Mod: Gesturi',
}

const prompts = [
  'Din ce e făcut vasul?',
  'Ce decor are vasul?',
  'Ce pot vedea în colecția Bucovina?',
  'Unde este Muzeul de Istorie?',
]
const basicMessages = ['Bună ziua!', 'Mulțumesc!', 'Nu am înțeles.', 'Am nevoie de ajutor.']
const beginnerSignLabels = ['Da', 'Nu', 'Mulțumesc!']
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

function Chat({ profile, onBack, onOpenMuseum }) {
  const { session, connectionError, send } = useGlasSession()
  const [question, setQuestion] = useState('')
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [voiceNote, setVoiceNote] = useState('')
  const [chatNote, setChatNote] = useState('')
  const [signStatus, setSignStatus] = useState('')
  const [signResources, setSignResources] = useState(null)
  const [personalSignExamples, setPersonalSignExamples] = useState({})
  const [selectedSign, setSelectedSign] = useState('')
  const [newSignLabel, setNewSignLabel] = useState('')
  const [exampleLabel, setExampleLabel] = useState(null)
  const [armed, setArmed] = useState(false)
  const [micStatus, setMicStatus] = useState('Microfon oprit')
  const [navigationError, setNavigationError] = useState('')
  const [sendingDestination, setSendingDestination] = useState(false)
  const [messages, setMessages] = useState([
    {
      id: 0,
      role: 'GLAS',
      text: profile === 'sign'
        ? 'Poți comunica prin gesturi sau poți scrie o întrebare despre muzeu.'
        : 'Salut! Ce vrei să afli despre vasul Cucuteni?',
    },
  ])
  const chatController = useRef(new AbortController())
  const messagesRef = useRef(null)

  useEffect(() => {
    const container = messagesRef.current
    if (!container) return
    container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' })
  }, [messages])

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

  useEffect(() => {
    if (profile !== 'sign') return undefined
    let active = true

    Promise.all([
      import('./lsr-reference-examples.json'),
      import('./lsr-head-references.json'),
      import('./lsr-demo.js'),
      import('./lsr-head.js'),
    ]).then(([references, headReferences, demo, head]) => {
      if (!active) return
      const resources = {
        referenceExamples: references.default,
        headReferences: headReferences.default,
        ...demo,
        ...head,
      }
      setSignResources(resources)
      setPersonalSignExamples(
        resources.readSignExamples(window.localStorage, resources.referenceExamples),
      )
      setSelectedSign(Object.keys(resources.referenceExamples)[0] || '')
    }).catch(() => {
      if (active) setSignStatus('Nu am putut încărca vocabularul LSR.')
    })

    return () => {
      active = false
    }
  }, [profile])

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
    const chatRequest = chatController.current

    return () => {
      chatRequest.abort()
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

  async function sendQuestion(value) {
    const text = value.trim()
    if (!text) return

    const userId = nextMessageId.current++
    const botId = nextMessageId.current++
    const localAnswer = findMuseumReply(text)

    setMessages((previous) => [
      ...previous,
      { id: userId, role: 'Tu', text },
      { id: botId, role: 'GLAS', text: 'Caut în informațiile muzeului…' },
    ])
    setQuestion('')

    let answer = localAnswer
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: chatController.current.signal,
        body: JSON.stringify({
          question: text,
          profile,
          history: messages.slice(-8).map((message) => ({
            role: message.role === 'Tu' ? 'user' : 'assistant',
            text: message.text,
          })),
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(payload.error || `Chat HTTP ${response.status}`)
      }
      if (typeof payload.reply !== 'string' || !payload.reply.trim()) {
        throw new Error('Serverul nu a returnat un răspuns.')
      }
      answer = payload.reply
      setChatNote('')
    } catch (error) {
      if (error?.name === 'AbortError') return
      setChatNote(`Folosesc răspunsul local: ${error.message}`)
    }

    setMessages((previous) => previous.map((message) =>
      message.id === botId ? { ...message, text: answer } : message,
    ))
    if (profile !== 'sign') void speakAnswer(answer)
  }

  function addSignLabel() {
    const label = newSignLabel.trim()
    if (!label || !signResources) return

    const example = signResources.prepareSignExample(exampleLabel?.samples || [])
    if (!example) {
      setSignStatus('Nu am putut salva gestul. Înregistrează o secvență clară și încearcă din nou.')
      return
    }

    const updated = {
      ...personalSignExamples,
      [label]: [...(personalSignExamples[label] || []), example].slice(-6),
    }
    if (!signResources.saveSignExamples(window.localStorage, updated)) {
      setSignStatus('Nu am putut salva gestul în memoria acestui dispozitiv.')
      return
    }

    setPersonalSignExamples(updated)
    setSelectedSign(label)
    setNewSignLabel('')
    setExampleLabel(null)
    const savedCount = updated[label].length
    setSignStatus(beginnerSignLabels.includes(label)
      ? `Am salvat exemplul pentru „${label}” (${Math.min(savedCount, 3)}/3). Repetă semnul pentru calibrare.`
      : `Am salvat gestul „${label}” pe acest dispozitiv.`)
  }

  function startBeginnerSignTraining(label) {
    setSelectedSign(label)
    setNewSignLabel(label)
    setExampleLabel({ samples: [], headSamples: [], targetLabel: label })
    setSignStatus(`Înregistrează semnul „${label}”; după ce termini, apasă „Salvează gestul”.`)
  }

  function recognizeSequence(samples, headSamples) {
    if (!signResources) return

    const input = signResources.prepareSignExample(samples)
    const headContext = {
      head: signResources.summarizeHeadRelation(headSamples),
      references: signResources.headReferences,
    }
    const label = signResources.recognizeCameraSign(samples, input, signExamples, headContext)

    if (exampleLabel) {
      setExampleLabel({ ...exampleLabel, samples, headSamples })
      setSignStatus(exampleLabel.targetLabel
        ? `Secvență capturată pentru „${exampleLabel.targetLabel}”. Apasă „Salvează gestul” pentru a o adăuga.`
        : label
          ? `Gest detectat: „${label}”. Îl poți eticheta și salva mai jos.`
          : 'Secvență înregistrată. Introdu-i o etichetă pentru a o salva.')
      return
    }

    if (label) {
      setSelectedSign(label)
      setSignStatus(`Gest recunoscut: „${label}”.`)
      void sendQuestion(label)
    } else {
      setSignStatus('Nu am recunoscut gestul. Încearcă din nou sau salvează-l cu o etichetă.')
    }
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
  const signVocabulary = signResources
    ? [...new Set([
      ...Object.keys(signResources.referenceExamples),
      ...Object.keys(personalSignExamples),
    ])]
    : []
  const signExamples = Object.fromEntries(signVocabulary.map((label) => [
    label,
    [
      ...(signResources?.referenceExamples[label] || []),
      ...(personalSignExamples[label] || []),
    ],
  ]))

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
            <button type="button" className="glas-btn glas-btn-secondary" onClick={onOpenMuseum}>
              Muzeu AR
            </button>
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
            {chatNote && (
              <span className="glas-voice-note" role="status">
                {chatNote}
              </span>
            )}
          </div>

          {profile === 'sign' && (
            <section className="glas-sign-panel" aria-label="Comunicare prin gesturi">
              <h2>Conversație LSR</h2>
              <p>Semnează în fața camerei sau scrie mesajul mai jos.</p>
              <Suspense fallback={<p role="status">Se încarcă detecția gesturilor…</p>}>
                <SignLanguagePanel onDetected={recognizeSequence} />
              </Suspense>
              <details className="glas-sign-tools">
                <summary>Vocabular și antrenare</summary>
                <div className="glas-sign-tools-content">
                  <div className="glas-sign-training">
                    <p>
                      Înregistrează 3 exemple personale pentru fiecare semn. Ține fața și mâinile în cadru.
                    </p>
                    <div className="glas-sign-actions" aria-label="Calibrare vocabular de bază">
                      {beginnerSignLabels.map((label) => {
                        const count = personalSignExamples[label]?.length || 0
                        return (
                          <button
                            key={label}
                            type="button"
                            className="glas-btn glas-btn-secondary"
                            onClick={() => startBeginnerSignTraining(label)}
                            disabled={!signResources}
                          >
                            Antrenează „{label}” · {Math.min(count, 3)}/3
                          </button>
                        )
                      })}
                    </div>
                  </div>
                  <div className="glas-sign-actions">
                    <label htmlFor="sign-vocabulary">Gest cunoscut</label>
                    <select
                      id="sign-vocabulary"
                      value={selectedSign}
                      onChange={(event) => setSelectedSign(event.target.value)}
                      disabled={!signVocabulary.length}
                    >
                      {signVocabulary.map((label) => (
                        <option key={label} value={label}>{label}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="glas-btn"
                      onClick={() => selectedSign && void sendQuestion(selectedSign)}
                      disabled={!selectedSign}
                    >
                      Trimite gestul selectat
                    </button>
                    <button
                      type="button"
                      className="glas-btn glas-btn-secondary"
                      onClick={() => {
                        setExampleLabel({ samples: [], headSamples: [] })
                        setSignStatus('Semnează gestul nou, apoi coboară mâinile pentru înregistrare.')
                      }}
                      disabled={!signResources}
                    >
                      Învață un gest nou
                    </button>
                  </div>
                  {exampleLabel && (
                    <div className="glas-sign-actions">
                      <label htmlFor="new-sign-label">Eticheta gestului</label>
                      <input
                        id="new-sign-label"
                        value={newSignLabel}
                        maxLength={60}
                        onChange={(event) => setNewSignLabel(event.target.value)}
                        placeholder="De exemplu: vreau apă"
                      />
                      <button
                        type="button"
                        className="glas-btn"
                        onClick={addSignLabel}
                        disabled={!newSignLabel.trim()}
                      >
                        Salvează gestul
                      </button>
                      <button
                        type="button"
                        className="glas-btn glas-btn-secondary"
                        onClick={() => setExampleLabel(null)}
                      >
                        Anulează
                      </button>
                    </div>
                  )}
                  <div className="glas-sign-actions" aria-label="Mesaje rapide">
                    <strong>Mesaje rapide:</strong>
                    {basicMessages.map((text) => (
                      <button
                        key={text}
                        type="button"
                        className="glas-btn glas-btn-secondary"
                        onClick={() => void sendQuestion(text)}
                      >
                        {text}
                      </button>
                    ))}
                  </div>
                </div>
              </details>
              {signStatus && <p role="status">{signStatus}</p>}
            </section>
          )}

          <div
            ref={messagesRef}
            className="glas-messages"
            role="log"
            aria-label="Mesaje"
            tabIndex={0}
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
            <CucuteniChallenge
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
  const [museumOpen, setMuseumOpen] = useState(false)

  if (museumOpen) {
    return (
      <Suspense fallback={<main className="museum-page">Se încarcă muzeul 3D…</main>}>
        <Museum profile={profile} onBack={() => setMuseumOpen(false)} />
      </Suspense>
    )
  }
  if (!profile) return <Welcome onContinue={setProfile} />

  return (
    <Chat
      profile={profile}
      onBack={() => setProfile(null)}
      onOpenMuseum={() => setMuseumOpen(true)}
    />
  )
}
