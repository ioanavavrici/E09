import { lazy, Suspense, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { findMuseumReply } from './cucuteni-knowledge'
import { adultGreeting, adultMuseumFallback, adultMuseumPrompts, adultMuseumRedirect, findAdultMuseumReply,
  getAdultExhibitStory, getAdultReplyAudio, getAdultStoryAudio, isAdultMuseumQuestion } from './adult-museum-knowledge'
import Welcome from './Welcome'
import MissionChallenge from './MissionChallenge'
import bucovina from './data/patrimoniu-bucovina.json'
import { childGreeting, childMuseumFallback, childMuseumPrompts, findChildMuseumReply, getChildReplyAudio, glasPlaybackRate } from './child-museum-knowledge'
import './Chat.css'

const Museum = lazy(() => import('./Museum.jsx'))
const SignLanguagePanel = lazy(() => import('./SignLanguagePanel.jsx'))
const roverImage = `${import.meta.env.BASE_URL}glas-rover.png`

const childGreetingAudio = import.meta.env.BASE_URL + 'glas-salut-copil.mp3'
const adultGreetingAudio = import.meta.env.BASE_URL + 'glas-voice/adult-greeting.mp3'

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
  const isAdult = profile === 'adult'
  const hasGame = isChild || isAdult
  const greeting = isChild ? childGreeting : adultGreeting
  const greetingAudio = isChild ? childGreetingAudio : adultGreetingAudio
  const gameId = isChild ? 'glas-child-game' : 'glas-adult-game'
  const gameName = isChild ? 'Joc de observație' : 'Quiz despre exponate'
  const suggestedQuestions = isChild ? childMuseumPrompts : isAdult ? adultMuseumPrompts : prompts
  const [question, setQuestion] = useState('')
  const [gameExhibit, setGameExhibit] = useState(bucovina.exponate[0])
  const [adultQuizStarted, setAdultQuizStarted] = useState(false)
  const [storyPlaying, setStoryPlaying] = useState(false)
  const storyRequest = useRef(0)
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [voiceNote, setVoiceNote] = useState('')
  const [chatNote, setChatNote] = useState('')
  const [armed, setArmed] = useState(false)
  const [micStatus, setMicStatus] = useState('Microfon oprit')
  const [messages, setMessages] = useState([
    {
      id: 0,
      role: 'GLAS',
      text: profile === 'sign'
        ? 'Poți comunica prin gesturi sau poți scrie o întrebare despre muzeu.'
        : greeting,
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
    onStop: null,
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
    const onStop = audio.onStop
    audio.onStop = null
    onStop?.()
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

  async function speakAnswer(answer, audioSource, onStop) {
    stopAudioPlayback()
    setVoiceNote('')

    if (!voice.current) {
      resumeMicAfterSpeech()
      onStop?.()
      return
    }

    const audio = audioPlayback.current
    const sequence = audio.sequence
    const controller = new AbortController()
    audio.abortController = controller
    audio.onStop = onStop ?? null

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
      element.playbackRate = isAdult ? 0.92 : glasPlaybackRate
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

  function playAdultStory(exhibit = gameExhibit) {
    const story = getAdultExhibitStory(exhibit.id)
    if (!voice.current || !story) return
    const request = ++storyRequest.current
    setStoryPlaying(true)
    void speakAnswer(story, import.meta.env.BASE_URL + getAdultStoryAudio(exhibit.id), () => {
      if (request === storyRequest.current) setStoryPlaying(false)
    })
  }

  const playGreeting = useEffectEvent(() => {
    void speakAnswer(greeting, greetingAudio)
  })

  useEffect(() => {
    if (!hasGame) return undefined
    const timer = setTimeout(() => playGreeting(), 0)
    return () => clearTimeout(timer)
  }, [hasGame])

  async function sendQuestion(value) {
    const text = value.trim()
    if (!text) return

    const userId = nextMessageId.current++
    const botId = nextMessageId.current++
    const previousQuestions = messages.filter((message) => message.role === 'Tu').slice(-2).map((message) => message.text)
    const exhibitAnswer = isChild ? findChildMuseumReply(text) : isAdult
      ? (isAdultMuseumQuestion(text, previousQuestions) ? findAdultMuseumReply(text) : adultMuseumRedirect)
      : undefined
    const localAnswer = exhibitAnswer ?? (isChild ? childMuseumFallback : isAdult ? adultMuseumFallback : findMuseumReply(text))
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
        const path = isChild ? getChildReplyAudio(exhibitAnswer) : getAdultReplyAudio(exhibitAnswer)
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

  return (
    <div className="glas-chat-page" data-profile={profile}>
      <main className={hasGame ? 'glas-chat glas-chat-with-game' : 'glas-chat'}>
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
            {hasGame && (
              <a className="glas-btn glas-btn-secondary glas-game-link" href={'#' + gameId}
                onClick={isAdult && !adultQuizStarted && !storyPlaying ? () => playAdultStory() : undefined}>
                {gameName}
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
                {hasGame && voiceEnabled && (
                  <button type="button" className="glas-btn glas-btn-secondary glas-replay-greeting"
                    onClick={() => void speakAnswer(greeting, greetingAudio)}>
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
              <Suspense fallback={<p role="status">Se încarcă detecția gesturilor…</p>}>
                <SignLanguagePanel onTranslated={({ text }) => void sendQuestion(text)} />
              </Suspense>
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
              {suggestedQuestions.map((prompt) => (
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
        {hasGame && (
          <section id={gameId} className="glas-surface-card" aria-label={gameName}>
            <label className="glas-game-exhibit">
              {isChild ? 'Alege imaginea pentru joc' : 'Alege exponatul pentru quiz'}
              <select value={gameExhibit.id} onChange={(event) => {
                const exhibit = bucovina.exponate.find((item) => item.id === event.target.value)
                if (exhibit) {
                  stopAudioPlayback()
                  resumeMicAfterSpeech()
                  setAdultQuizStarted(false)
                  setGameExhibit(exhibit)
                  if (isAdult) playAdultStory(exhibit)
                }
              }}>
                {bucovina.exponate.map((exhibit) => (
                  <option key={exhibit.id} value={exhibit.id}>{exhibit.titlu}</option>
                ))}
              </select>
            </label>
            {isAdult && !adultQuizStarted ? (
              <div className="glas-quiz-story">
                <figure>
                  <img src={import.meta.env.BASE_URL + gameExhibit.imagine} alt={gameExhibit.titlu} />
                  <figcaption>{gameExhibit.titlu}</figcaption>
                </figure>
                <h2>Povestea lucrării</h2>
                <p>{getAdultExhibitStory(gameExhibit.id)}</p>
                <div className="glas-quiz-story-actions">
                  <button type="button" className="glas-btn glas-btn-secondary"
                    disabled={!voiceEnabled || storyPlaying} onClick={() => playAdultStory()}>
                    {storyPlaying ? 'GLAS povestește…' : 'Ascultă povestea'}
                  </button>
                  <button type="button" className="glas-btn" disabled={storyPlaying}
                    onClick={() => setAdultQuizStarted(true)}>
                    Începe quizul
                  </button>
                </div>
              </div>
            ) : (
              <MissionChallenge key={gameExhibit.id} profile={profile} exhibit={gameExhibit}
                onSpeakFact={speakAnswer} onStopFact={stopFactSpeech}
                onReset={isAdult ? () => setAdultQuizStarted(false) : undefined} />
            )}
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
