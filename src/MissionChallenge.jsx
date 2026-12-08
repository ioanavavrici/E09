import { useEffect, useRef, useState } from 'react'
import { getExhibitFactAudio, getExhibitFacts, glasPlaybackRate } from './child-museum-knowledge'

const roverImage = `${import.meta.env.BASE_URL}glas-rover.png`

const DEFAULT_PALETTES = {
  cat: { fill: 'rgb(138, 114, 92)', stroke: 'rgb(88, 70, 54)', detail: 'rgb(168, 144, 120)' },
  star: { fill: 'rgb(162, 146, 122)', stroke: 'rgb(104, 92, 74)', detail: 'rgb(190, 174, 148)' },
  car: { fill: 'rgb(124, 108, 92)', stroke: 'rgb(76, 64, 52)', detail: 'rgb(156, 138, 120)' },
}

function clampByte(val) {
  return Math.max(0, Math.min(255, Math.round(val)))
}

function sampleLocalPalette(ctx, width, height, xPercent, yPercent) {
  const cx = Math.floor((xPercent / 100) * width)
  const cy = Math.floor((yPercent / 100) * height)
  const radius = Math.max(8, Math.floor(Math.min(width, height) * 0.04))

  const x0 = Math.max(0, cx - radius)
  const y0 = Math.max(0, cy - radius)
  const w = Math.min(width - x0, radius * 2)
  const h = Math.min(height - y0, radius * 2)

  if (w <= 0 || h <= 0) return DEFAULT_PALETTES.cat

  const data = ctx.getImageData(x0, y0, w, h).data
  let r = 0
  let g = 0
  let b = 0
  let count = 0

  for (let i = 0; i < data.length; i += 16) {
    r += data[i]
    g += data[i + 1]
    b += data[i + 2]
    count += 1
  }

  if (!count) return DEFAULT_PALETTES.cat

  r /= count
  g /= count
  b /= count

  // Ajustăm ușor luminozitatea ca obiectul să păstreze exact nuanța fundalului,
  // dar să aibă suficient contur încât copilul să-l poată distinge la privire atentă
  const brightness = (r * 299 + g * 587 + b * 114) / 1000
  const shift = brightness > 130 ? -24 : 26
  const strokeShift = brightness > 130 ? -52 : -34
  const detailShift = brightness > 130 ? -10 : 42

  return {
    fill: `rgb(${clampByte(r + shift)}, ${clampByte(g + shift)}, ${clampByte(b + shift)})`,
    stroke: `rgb(${clampByte(r + strokeShift)}, ${clampByte(g + strokeShift)}, ${clampByte(b + strokeShift)})`,
    detail: `rgb(${clampByte(r + detailShift)}, ${clampByte(g + detailShift)}, ${clampByte(b + detailShift)})`,
  }
}

const differenceTypes = ['cat', 'star', 'car']

function choosePositions(previous = []) {
  const cells = [0, 1, 2, 3]
  for (let i = cells.length - 1; i > 0; i -= 1) {
    const swap = Math.floor(Math.random() * (i + 1))
    ;[cells[i], cells[swap]] = [cells[swap], cells[i]]
  }
  // Three objects and four cells guarantee a rotation that moves every object.
  const offset = cells.findIndex((_, shift) =>
    previous.every(({ cell }, index) => cell !== cells[(index + shift) % cells.length]),
  )
  return differenceTypes.map((_, index) => {
    const cell = cells[(index + offset) % cells.length]
    return { cell, x: 25 + (cell % 2) * 50 + (Math.random() - 0.5) * 8,
      y: 25 + Math.floor(cell / 2) * 50 + (Math.random() - 0.5) * 8 }
  })
}

function getChildDifferences(exhibit, positions) {
  const title = exhibit?.titlu || 'exponat'
  return [
    {
      id: 'diff-cat',
      type: 'cat',
      ...positions[0],
      title: 'Pisicuța camuflată',
      hint: `Bravo! Ai observat pisicuța ascunsă în culorile lucrării „${title}”!`,
    },
    {
      id: 'diff-star',
      type: 'star',
      ...positions[1],
      title: 'Steaua camuflată',
      hint: 'Excelent! Steaua se confunda cu fundalul, dar ai găsit-o!',
    },
    {
      id: 'diff-car',
      type: 'car',
      ...positions[2],
      title: 'Mașinuța camuflată',
      hint: 'Super ochi de detectiv! Ai găsit și mașinuța camuflată.',
    },
  ]
}

function DifferenceSticker({ type, palette }) {
  const colors = palette || DEFAULT_PALETTES[type] || DEFAULT_PALETTES.cat

  if (type === 'cat') {
    return (
      <svg viewBox="0 0 64 64" className="glas-diff-svg" aria-hidden="true">
        <polygon points="18,24 22,10 30,20" fill={colors.fill} stroke={colors.stroke} strokeWidth="2.2" />
        <polygon points="46,24 42,10 34,20" fill={colors.fill} stroke={colors.stroke} strokeWidth="2.2" />
        <ellipse cx="32" cy="43" rx="15" ry="13" fill={colors.fill} stroke={colors.stroke} strokeWidth="2.2" />
        <circle cx="32" cy="25" r="12" fill={colors.detail} stroke={colors.stroke} strokeWidth="2.2" />
        <path
          d="M46,47 C55,45 56,34 49,33"
          fill="none"
          stroke={colors.stroke}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="28" cy="24" r="1.6" fill={colors.stroke} />
        <circle cx="36" cy="24" r="1.6" fill={colors.stroke} />
        <polygon points="30,28 34,28 32,30" fill={colors.stroke} />
      </svg>
    )
  }

  if (type === 'car') {
    return (
      <svg viewBox="0 0 64 64" className="glas-diff-svg" aria-hidden="true">
        <path
          d="M16,36 L22,24 L42,24 L48,36 L54,38 L54,46 L10,46 L10,38 Z"
          fill={colors.fill}
          stroke={colors.stroke}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <polygon points="24,27 31,27 31,35 19,35" fill={colors.detail} stroke={colors.stroke} strokeWidth="1.2" />
        <polygon points="34,27 40,27 45,35 34,35" fill={colors.detail} stroke={colors.stroke} strokeWidth="1.2" />
        <circle cx="21" cy="47" r="5.5" fill={colors.stroke} stroke={colors.detail} strokeWidth="1.8" />
        <circle cx="44" cy="47" r="5.5" fill={colors.stroke} stroke={colors.detail} strokeWidth="1.8" />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 64 64" className="glas-diff-svg" aria-hidden="true">
      <polygon
        points="32,10 38,24 53,26 42,36 45,51 32,43 19,51 22,36 11,26 26,24"
        fill={colors.fill}
        stroke={colors.stroke}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function getAdultQuestions(exhibit) {
  const title = exhibit?.titlu || 'acest exponat'
  const place = exhibit?.autorSauLoc || 'patrimoniul Bucovinei'
  const period = exhibit?.perioada || 'epoca medievală'
  const distinct =
    exhibit?.detalii?.elementDistinctiv ||
    'cromatica minerală și compoziția narativă'
  const indiciu =
    exhibit?.indicii?.[0] ||
    'integrarea armonioasă între arhitectură și pictura murală'

  return [
    {
      id: 'q1',
      question: `1. Care este originea și datarea documentată pentru lucrarea „${title}”?`,
      options: [
        `${place} (${period})`,
        'Școala venețiană de pictură de șevalet (secolul al XIX-lea)',
        'Atelierul de ceramică neolitică de la Cucuteni (mileniul IV î.Hr.)',
      ],
      correctIndex: 0,
      explanation: `Corect! Lucrarea aparține ansamblului ${place} și este datată în ${period}.`,
    },
    {
      id: 'q2',
      question: `2. Ce element iconografic sau tehnic distinge în mod special „${title}”?`,
      options: [
        'Utilizarea exclusivă a gravurii în metal fără pigmenți naturali',
        distinct,
        'Absența completă a personajelor sau a simbolurilor narative',
      ],
      correctIndex: 1,
      explanation: `Exact! Elementul definitoriu al acestei lucrări este: ${distinct}.`,
    },
    {
      id: 'q3',
      question: '3. Ce rol are observația comparativă în analiza patrimoniului vizual din Bucovina?',
      options: [
        'Permite corelarea detaliilor stilistice, a pigmenților și a mesajului istoric cu contextul epocii',
        'Servește doar la măsurarea dimensiunii ramei exterioare',
        'Înlocuiește complet cercetarea arhivistică și conservarea preventivă',
      ],
      correctIndex: 0,
      explanation: `Corect! Analiza vizuală evidențiază ${indiciu}.`,
    },
  ]
}

export default function MissionChallenge({ profile, exhibit, onReset, onSpeakFact, onStopFact }) {
  const isChild = profile === 'child'
  const imageSrc = exhibit?.imagine
    ? `${import.meta.env.BASE_URL}${exhibit.imagine}`
    : roverImage

  const [positions, setPositions] = useState(choosePositions)
  const differences = getChildDifferences(exhibit, positions)
  const facts = getExhibitFacts(exhibit?.id)
  const factCursor = useRef(0)
  const factAudio = useRef(null)
  const factRequest = useRef(0)
  const preparedFactAudio = useRef([])
  const [factText, setFactText] = useState('')
  const [factPending, setFactPending] = useState(false)

  useEffect(() => {
    if (!isChild || !exhibit?.id) return undefined
    const audio = facts.map((_, index) => {
      const element = new Audio()
      element.preload = 'auto'
      element.src = import.meta.env.BASE_URL + getExhibitFactAudio(exhibit.id, index)
      return element
    })
    preparedFactAudio.current = audio
    return () => {
      factRequest.current += 1
      for (const element of audio) element.pause()
      factAudio.current = null
      preparedFactAudio.current = []
    }
  }, [exhibit?.id, facts, isChild])
  const [palettes, setPalettes] = useState(DEFAULT_PALETTES)
  const [foundIds, setFoundIds] = useState([])
  const [childFeedback, setChildFeedback] = useState(
    'Privește atent! Cele 3 obiecte au exact culoarea locului în care sunt ascunse.',
  )

  const questions = getAdultQuestions(exhibit)
  const [answers, setAnswers] = useState({})
  const [submitted, setSubmitted] = useState(false)

  // Extragem automat culoarea reală din locul fiecărui obiect
  useEffect(() => {
    if (!isChild || !imageSrc) return
    let cancelled = false

    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (cancelled) return
      try {
        const canvas = document.createElement('canvas')
        const w = 240
        const h = 180
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return
        const cropWidth = Math.min(img.naturalWidth, img.naturalHeight * w / h)
        const cropHeight = Math.min(img.naturalHeight, img.naturalWidth * h / w)
        ctx.drawImage(img, (img.naturalWidth - cropWidth) / 2, (img.naturalHeight - cropHeight) / 2,
          cropWidth, cropHeight, 0, 0, w, h)
        setPalettes(Object.fromEntries(positions.map(({ x, y }, index) =>
          [differenceTypes[index], sampleLocalPalette(ctx, w, h, x, y)],
        )))
      } catch {
        // păstrăm paleta implicită dacă imaginea e blocată CORS
      }
    }
    img.src = imageSrc

    return () => {
      cancelled = true
    }
  }, [imageSrc, isChild, positions])

  async function playNextFact() {
    if (!facts.length) return
    const index = factCursor.current % facts.length
    const fact = facts[index]
    const request = ++factRequest.current
    factCursor.current += 1
    setFactPending(true)
    try {
      if (onSpeakFact) {
        await onSpeakFact(fact, import.meta.env.BASE_URL + getExhibitFactAudio(exhibit.id, index))
      } else {
        factAudio.current?.pause()
        const audio = preparedFactAudio.current[index]
        audio.currentTime = 0
        audio.playbackRate = glasPlaybackRate
        factAudio.current = audio
        await audio.play()
      }
    } catch {
      // Keep the written fact available if playback fails.
    } finally {
      if (factRequest.current === request) {
        setFactPending(false)
        setFactText(fact)
      }
    }
  }

  function handleSpotDifference(diff) {
    if (foundIds.includes(diff.id)) return
    const next = [...foundIds, diff.id]
    setFoundIds(next)
    setChildFeedback(diff.hint)
    if (next.length <= facts.length && factCursor.current < next.length) playNextFact()
  }

  const allFound = foundIds.length === differences.length
  const answeredCount = Object.keys(answers).length
  const correctCount = questions.reduce(
    (acc, q, idx) => (answers[idx] === q.correctIndex ? acc + 1 : acc),
    0,
  )

  if (isChild) {
    return (
      <section className="glas-mission" data-variant="child" aria-label="Joc găsește diferențele">
        <div className="glas-mission-head">
          <span className="glas-pill glas-mission-badge">Joc de observație · Copil</span>
          <span className="glas-mission-progress">
            Găsite: {foundIds.length} / {differences.length}
          </span>
        </div>

        <h2>Găsește cele 3 obiecte camuflate!</h2>
        <p className="glas-mission-intro">
          Compară cele două imagini ale exponatului{' '}
          <strong>„{exhibit?.titlu}”</strong>. În imaginea din dreapta sunt ascunse{' '}
          <strong>o pisicuță, o stea și o mașinuță</strong> în aceleași culori cu pictura. Atinge-le!
        </p>

        {facts.length > 0 && (
          <div className="glas-exhibit-facts">
            <button type="button" className="glas-btn glas-btn-secondary" onClick={playNextFact}>
              {factText ? 'Ascultă încă o curiozitate' : 'Ascultă o curiozitate'}
            </button>
            {(factPending || factText) && <p role="status">{factPending ? 'Pregătesc vocea…' : factText}</p>}
          </div>
        )}

        <div className="glas-diff-board">
          <figure className="glas-diff-card">
            <div className="glas-diff-img-wrap">
              <img src={imageSrc} alt={`Original: ${exhibit?.titlu}`} />
            </div>
            <figcaption>1. Tabloul original</figcaption>
          </figure>

          <figure className="glas-diff-card">
            <div className="glas-diff-img-wrap glas-diff-interactive">
              <img
                src={imageSrc}
                alt={`Imagine cu 3 obiecte camuflate: ${exhibit?.titlu}`}
                className="glas-diff-modified-base"
              />
              {differences.map((diff) => {
                const isFound = foundIds.includes(diff.id)
                return (
                  <button
                    key={diff.id}
                    type="button"
                    aria-label={diff.title}
                    className="glas-diff-hotspot"
                    data-found={isFound ? 'true' : 'false'}
                    style={{ top: `${diff.y}%`, left: `${diff.x}%` }}
                    onClick={() => handleSpotDifference(diff)}
                  >
                    <DifferenceSticker type={diff.type} palette={palettes[diff.type]} />
                    {isFound && <span className="glas-diff-check">✓</span>}
                  </button>
                )
              })}
            </div>
            <figcaption>2. Atinge obiectele camuflate aici</figcaption>
          </figure>
        </div>

        <p className="glas-challenge-feedback" role="status">
          {childFeedback}
        </p>

        {allFound && (
          <div className="glas-mission-reward" role="status">
            <img
              src={roverImage}
              alt="Mascota GLAS te felicită"
              className="glas-reward-mascot"
            />
            <div className="glas-reward-copy">
              <span className="glas-pill glas-reward-pill">Insigna „Ochi de Vultur”</span>
              <h3>Felicitări! Ai găsit toate cele 3 obiecte!</h3>
              <p>
                Ai observat cu atenție fiecare colț din lucrarea{' '}
                <strong>„{exhibit?.titlu}”</strong>.
              </p>
            </div>
          </div>
        )}

        <div className="glas-mission-footer">
          <button
            type="button"
            className="glas-btn glas-btn-secondary"
            onClick={() => {
              setFoundIds([])
              setPositions(choosePositions)
              factRequest.current += 1
              setFactPending(false)
              factCursor.current = 0
              factAudio.current?.pause()
              factAudio.current = null
              onStopFact?.()
              setFactText('')
              setChildFeedback('Joc resetat! Caută din nou pisicuța, steaua și mașinuța camuflate.')
              onReset?.()
            }}
          >
            Joacă din nou
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="glas-mission" data-variant="adult" aria-label="Quiz grilă exponat">
      <div className="glas-mission-head">
        <span className="glas-pill glas-mission-badge">Quiz de evaluare · Grilă</span>
        <span className="glas-mission-progress">
          Răspunsuri: {answeredCount} / {questions.length}
        </span>
      </div>

      <h2>Fișă de verificare: {exhibit?.titlu}</h2>
      <p className="glas-mission-intro">
        Selectează varianta corectă pentru fiecare întrebare, apoi apasă{' '}
        <strong>Verifică răspunsurile</strong>.
      </p>

      <div className="glas-context-box">
        <strong>Fișă exponat:</strong> {exhibit?.rezumatAdult}
      </div>

      <div className="glas-forms-list">
        {questions.map((q, qIndex) => {
          const selected = answers[qIndex]
          return (
            <fieldset key={q.id} className="glas-forms-card">
              <legend className="glas-forms-question">{q.question}</legend>
              <div className="glas-forms-options">
                {q.options.map((option, optIndex) => {
                  const isSelected = selected === optIndex
                  const isCorrect = q.correctIndex === optIndex
                  let state = 'default'
                  if (submitted) {
                    if (isCorrect) state = 'correct'
                    else if (isSelected && !isCorrect) state = 'wrong'
                  } else if (isSelected) {
                    state = 'selected'
                  }

                  return (
                    <label
                      key={option}
                      className="glas-forms-option"
                      data-state={state}
                    >
                      <input
                        type="radio"
                        name={q.id}
                        checked={isSelected}
                        disabled={submitted}
                        onChange={() =>
                          setAnswers((prev) => ({ ...prev, [qIndex]: optIndex }))
                        }
                      />
                      <span className="glas-forms-radio-dot" aria-hidden="true" />
                      <span className="glas-forms-option-text">{option}</span>
                    </label>
                  )
                })}
              </div>

              {submitted && (
                <p
                  className="glas-forms-explanation"
                  data-correct={selected === q.correctIndex ? 'true' : 'false'}
                >
                  {q.explanation}
                </p>
              )}
            </fieldset>
          )
        })}
      </div>

      <div className="glas-mission-footer" style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        {!submitted ? (
          <button
            type="button"
            className="glas-btn"
            disabled={answeredCount < questions.length}
            onClick={() => setSubmitted(true)}
          >
            Verifică răspunsurile
          </button>
        ) : (
          <button
            type="button"
            className="glas-btn glas-btn-secondary"
            onClick={() => {
              setAnswers({})
              setSubmitted(false)
              if (profile === 'adult') onReset?.()
            }}
          >
            Reia quizul
          </button>
        )}
      </div>

      {submitted && (
        <div className="glas-mission-reward" role="status">
          <img
            src={roverImage}
            alt="Mascota GLAS"
            className="glas-reward-mascot"
          />
          <div className="glas-reward-copy">
            <span className="glas-pill glas-reward-pill">
              Scor: {correctCount} / {questions.length}
            </span>
            <h3>
              {correctCount === questions.length
                ? 'Excelent! Ai răspuns corect la toate întrebările.'
                : 'Quiz finalizat!'}
            </h3>
            <p>
              Ai parcurs fișa de evaluare pentru <strong>„{exhibit?.titlu}”</strong>.
              Poți alege o altă lucrare din lista de exponate.
            </p>
          </div>
        </div>
      )}
    </section>
  )
}