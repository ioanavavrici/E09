import { lazy, Suspense, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { findMuseumReply } from './cucuteni-knowledge'
import Welcome from './Welcome'
import MissionChallenge from './MissionChallenge'
import bucovina from './data/patrimoniu-bucovina.json'
import { childGreeting, childMuseumFallback, childMuseumPrompts, findChildMuseumReply, getChildReplyAudio, glasPlaybackRate } from './child-museum-knowledge'
import './Chat.css'

const Museum = lazy(() => import('./Museum.jsx'))
const SignLanguagePanel = lazy(() => import('./SignLanguagePanel.jsx'))
const roverImage = `${import.meta.env.BASE_URL}glas-rover.png`

const childGreetingAudio = import.meta.env.BASE_URL + 'glas-salut-copil.mp3'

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
const activation = /\bhei[\s,.-]+glas\b/i

function Chat({ profile, onBack, onOpenMuseum }) {
  const isChild = profile === 'child'
  const [question, setQuestion] = useState('')
  const [gameExhibit, setGameExhibit] = useState(bucovina.exponate[0])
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
  const [messages, setMessages] = useState([
    {
      id: 0,
      role: 'GLAS',
      text: isChild ? childGreeting
        : profile === 'sign' ? 'Poți comunica prin gesturi sau poți scrie o întrebare despre muzeu.'
          : 'Salut! Ce vrei să afli despre muzeu?',
    },
  ])
  const chatController = useRef(null)
  const messageLog = useRef(null)

  useLayoutEffect(() => {
    const log = messageLog.current
    if (log) log.scrollTop = log.scrollHeight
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
    if (mic.armed || isChild) setMicStatus('GLAS vorbește…')
  }

  function resumeMicAfterSpeech() {
    const mic = microphone.current
    if (!mic.speaking) return
    mic.speaking = false
    if (isChild) setMicStatus(mic.armed ? 'Te ascult…' : 'Microfon oprit')
    else if (mic.armed) setMicStatus('Aștept „Hei, GLAS”')
    restartListening()
  }

  useEffect(() => {
    const mic = microphone.current
    const audio = audioPlayback.current
    const chatRequest = new AbortController()
    chatController.current = chatRequest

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

  async function speakAnswer(answer, audioSource) {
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
      let objectUrl = null
      if (!audioSource) {
        const response = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: answer }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        })
        if (!response.ok) throw new Error(String(response.status))
        const blob = await response.blob()
        if (audio.sequence !== sequence || !voice.current) return
        objectUrl = URL.createObjectURL(blob)
      }
      const element = new Audio(audioSource ?? objectUrl)
      if (audioSource !== childGreetingAudio) element.playbackRate = glasPlaybackRate
      audio.objectUrl = objectUrl
      audio.element = element

      const finishPlayback = (hadError = false) => {
        if (audio.sequence === sequence) {
          stopAudioPlayback()
        } else if (objectUrl) {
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
      if (error?.name === 'AbortError' || audio.sequence !== sequence) return
      stopAudioPlayback()
      setVoiceNote('Audio indisponibil — conversația continuă în scris.')
      resumeMicAfterSpeech()
    }
  }

  function stopFactSpeech() {
    if (!audioPlayback.current.element?.src.includes('/glas-voice/fact-')) return
    stopAudioPlayback()
    resumeMicAfterSpeech()
  }

  const playGreeting = useEffectEvent(() => {
    void speakAnswer(childGreeting, childGreetingAudio)
  })

  useEffect(() => {
    if (!isChild) return undefined
    const timer = setTimeout(() => playGreeting(), 0)
    return () => clearTimeout(timer)
  }, [isChild])

  async function sendQuestion(value) {
    const text = value.trim()
    if (!text) return

    const userId = nextMessageId.current++
    const botId = nextMessageId.current++
    const exhibitAnswer = isChild ? findChildMuseumReply(text) : undefined
    const localAnswer = isChild ? exhibitAnswer ?? childMuseumFallback : findMuseumReply(text)
    const signal = chatController.current.signal

    setMessages((previous) => [
      ...previous,
      { id: userId, role: 'Tu', text },
      { id: botId, role: 'GLAS', text: 'Pregătesc răspunsul…', pending: true },
    ])
    setQuestion('')
    function showAnswer(text, pending = false) {
      if (signal.aborted) return
      setMessages((previous) => previous.map((message) =>
        message.id === botId ? { ...message, text, pending } : message,
      ))
    }
    if (exhibitAnswer) {
      setChatNote('')
      if (voice.current) {
        showAnswer('Pregătesc vocea…', true)
        const path = getChildReplyAudio(exhibitAnswer)
        await speakAnswer(exhibitAnswer, path && import.meta.env.BASE_URL + path)
      }
      showAnswer(exhibitAnswer)
      return
    }

    let answer = localAnswer
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          question: text,
          profile,
          history: messages.filter((message) => !message.pending).slice(-8).map((message) => ({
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
      if (signal.aborted || error?.name === 'AbortError') return
      if (!isChild) setChatNote(`Folosesc răspunsul local: ${error.message}`)
    }

    if (signal.aborted) return
    if (profile !== 'sign' && voice.current) {
      showAnswer('Pregătesc vocea…', true)
      await speakAnswer(answer)
    }
    showAnswer(answer)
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
    setSignStatus(`Am salvat gestul „${label}” pe acest dispozitiv.`)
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
      setSignStatus(label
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
      if (!mic.speaking) setMicStatus(isChild ? 'Te ascult…' : 'Aștept „Hei, GLAS”')
    }

    recognition.onresult = (event) => {
      if (!mic.armed || mic.speaking) return

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index]
        if (!result.isFinal) continue

        const transcript = result[0].transcript.trim()
        if (isChild && transcript) {
          void sendQuestion(transcript)
          return
        }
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

    if (mic.speaking) return
    try {
      recognition.start()
    } catch {
      stopListening()
      setMicStatus('Microfonul nu a pornit. Poți scrie întrebarea.')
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
      <main className={isChild ? 'glas-chat glas-chat-with-game' : 'glas-chat'}>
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
            {isChild && (
              <a className="glas-btn glas-btn-secondary glas-game-link" href="#glas-child-game">
                Joc de observație
              </a>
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
                <h1>Conversație cu GLAS</h1>
              </div>
            </div>
          </header>

          <div className="glas-audio-bar">
            {Recognition && (
              <button
                type="button"
                className="glas-btn"
                aria-pressed={armed}
                onClick={armed ? stopListening : startListening}
              >
                {armed ? 'Oprește microfonul' : isChild ? 'Vorbește cu GLAS' : 'Activează microfonul'}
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
              {Recognition || !isChild || micStatus === 'GLAS vorbește…' ? micStatus : 'Poți scrie întrebarea mai jos.'}
            </span>

            {voiceNote && (
              <span className="glas-voice-note" role="status">
                {voiceNote}
                {isChild && voiceEnabled && (
                  <button type="button" className="glas-btn glas-btn-secondary glas-replay-greeting"
                    onClick={() => void speakAnswer(childGreeting, childGreetingAudio)}>
                    Redă salutul
                  </button>
                )}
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
              <h2>Comunicare prin gesturi</h2>
              <p>
                Detectarea rulează în browser. Gesturile personalizate sunt salvate doar pe acest dispozitiv.
              </p>
              <Suspense fallback={<p role="status">Se încarcă detecția gesturilor…</p>}>
                <SignLanguagePanel onDetected={recognizeSequence} />
              </Suspense>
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
              {signStatus && <p role="status">{signStatus}</p>}
            </section>
          )}

          <div ref={messageLog} className="glas-messages" role="log" aria-label="Mesaje">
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
              {(isChild ? childMuseumPrompts : prompts).map((prompt) => (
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
                placeholder="Scrie o întrebare despre muzeu…"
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
        {isChild && (
          <section id="glas-child-game" className="glas-surface-card glas-child-game" aria-label="Joc de observație">
            <label className="glas-game-exhibit">
              Alege imaginea pentru joc
              <select value={gameExhibit.id} onChange={(event) => {
                const exhibit = bucovina.exponate.find((item) => item.id === event.target.value)
                if (exhibit) {
                  stopAudioPlayback()
                  resumeMicAfterSpeech()
                  setGameExhibit(exhibit)
                }
              }}>
                {bucovina.exponate.map((exhibit) => (
                  <option key={exhibit.id} value={exhibit.id}>{exhibit.titlu}</option>
                ))}
              </select>
            </label>
            <MissionChallenge key={gameExhibit.id} profile="child" exhibit={gameExhibit}
              onSpeakFact={speakAnswer} onStopFact={stopFactSpeech} />
          </section>
        )}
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
