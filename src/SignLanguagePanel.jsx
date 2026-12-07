import { useEffect, useRef, useState } from 'react'
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'

const HANDS_ABSENT_COMMIT_MS = 1200 // trimite automat la 1.2s după ce cobori mâinile
const MAX_SIGN_DURATION_MS = 5000   // sau după 5s de semne continue
const MIN_SIGN_DURATION_MS = 700    // ignoră trecerile accidentale prin cadru (<0.7s)
const COOLDOWN_AFTER_SEND_MS = 2500 // pauză scurtă după trimitere

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
]

function classifyHandPose(lm) {
  if (!lm || lm.length < 21) return null

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  const indexUp = lm[8].y < lm[6].y
  const middleUp = lm[12].y < lm[10].y
  const ringUp = lm[16].y < lm[14].y
  const pinkyUp = lm[20].y < lm[18].y
  const thumbUp = lm[4].y < lm[3].y && lm[4].y < lm[6].y
  const pinchDist = dist(lm[4], lm[8])

  if (pinchDist < 0.06 && middleUp && ringUp && pinkyUp) {
    return 'Semn OK / Bine'
  }
  if (thumbUp && !indexUp && !middleUp && !ringUp && !pinkyUp) {
    return 'Deget mare sus (Da / Mulțumesc / Bine)'
  }
  if (indexUp && !middleUp && !ringUp && !pinkyUp) {
    return 'Arătător ridicat (Direcție / Du-mă la vas / Întrebare)'
  }
  if (indexUp && middleUp && !ringUp && !pinkyUp) {
    return 'Două degete (V / Ce / De ce)'
  }
  if (indexUp && middleUp && ringUp && pinkyUp) {
    return 'Palmă deschisă (Salut / Bună ziua)'
  }
  if (!indexUp && !middleUp && !ringUp && !pinkyUp) {
    return 'Pumn strâns'
  }
  return 'Gest în mișcare'
}

function captureFrameBase64(video) {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = Math.round((320 * video.videoHeight) / (video.videoWidth || 640)) || 240
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
  const dataUrl = canvas.toDataURL('image/jpeg', 0.7)
  return dataUrl.split(',')[1] || null
}

function drawLandmarks(canvas, video, landmarksList) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
    canvas.width = video.videoWidth || 640
    canvas.height = video.videoHeight || 480
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height)
  if (!landmarksList || landmarksList.length === 0) return

  for (const landmarks of landmarksList) {
    ctx.strokeStyle = '#00e5a8'
    ctx.lineWidth = 3
    for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
      const start = landmarks[startIdx]
      const end = landmarks[endIdx]
      if (!start || !end) continue
      ctx.beginPath()
      ctx.moveTo(start.x * canvas.width, start.y * canvas.height)
      ctx.lineTo(end.x * canvas.width, end.y * canvas.height)
      ctx.stroke()
    }

    for (let i = 0; i < landmarks.length; i += 1) {
      const pt = landmarks[i]
      ctx.beginPath()
      ctx.arc(pt.x * canvas.width, pt.y * canvas.height, i === 0 ? 6 : 4, 0, 2 * Math.PI)
      ctx.fillStyle = i % 4 === 0 ? '#ff6b9d' : '#ffffff'
      ctx.fill()
    }
  }
}

export default function SignLanguagePanel({ onTranslated, disabled }) {
  const videoRef = useRef(null)
  const overlayCanvasRef = useRef(null)
  const streamRef = useRef(null)
  const rafRef = useRef(null)

  const onTranslatedRef = useRef(onTranslated)
  const disabledRef = useRef(disabled)
  const pausedRef = useRef(false)

  useEffect(() => {
    onTranslatedRef.current = onTranslated
  }, [onTranslated])

  useEffect(() => {
    disabledRef.current = disabled
  }, [disabled])

  const [mpReady, setMpReady] = useState(false)
  const [liveGesture, setLiveGesture] = useState('')
  const [paused, setPaused] = useState(false)
  const [phase, setPhase] = useState('listening') // 'listening' | 'signing' | 'translating' | 'paused'
  const [statusText, setStatusText] = useState('Pornește camera și MediaPipe Hands…')

  function togglePause() {
    const next = !pausedRef.current
    pausedRef.current = next
    setPaused(next)
    setPhase(next ? 'paused' : 'listening')
    setStatusText(
      next
        ? 'Traducere continuă în pauză. Apasă „Reia” când vrei să comunici.'
        : 'Mod continuu activ · Ridică mâinile în cadru pentru a vorbi prin semne.',
    )
  }

  useEffect(() => {
    let active = true
    let lastVideoTime = -1
    let landmarker = null

    // Starea sesiunii curente de semne (în memorie, fără re-randări inutile)
    let isSigning = false
    let isTranslating = false
    let signStartedAt = 0
    let lastHandsSeenAt = 0
    let cooldownUntil = 0
    let lastSampleAt = 0
    let capturedFrame = null
    let gestureSequence = []

    async function commitSequence(frameToSend, gesturesToSend) {
      if (!frameToSend || isTranslating) return
      isTranslating = true
      setPhase('translating')
      setStatusText('Ollama interpretează semnele…')

      try {
        const response = await fetch('/api/sign-translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            frames: [frameToSend],
            detectedGestures: gesturesToSend,
          }),
        })

        const payload = await response.json()

        if (!response.ok) {
          throw new Error(payload.error || 'Eroare la interpretare.')
        }

        if (!payload.text || payload.intent === 'none') {
          setStatusText('Nu am deslușit semnele. Ridică mâinile din nou pentru a încerca.')
        } else {
          setStatusText(`Tradus: „${payload.text}”`)
          onTranslatedRef.current?.(payload)
        }
      } catch (err) {
        setStatusText(err?.message || 'Nu am putut interpreta semnele.')
      } finally {
        isTranslating = false
        cooldownUntil = Date.now() + COOLDOWN_AFTER_SEND_MS
        if (!pausedRef.current && active) {
          setPhase('listening')
        }
      }
    }

    async function initCameraAndMediaPipe() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        })

        if (!active) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }

        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
        }

        setStatusText('Se încarcă MediaPipe HandLandmarker…')

        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm',
        )
        landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        })

        if (!active) {
          landmarker.close()
          return
        }

        setMpReady(true)
        setStatusText('Mod continuu activ · Ridică mâinile în cadru pentru a comunica.')

        const detectLoop = () => {
          if (!active) return
          const video = videoRef.current
          const canvas = overlayCanvasRef.current

          if (video && canvas && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
            lastVideoTime = video.currentTime
            const now = Date.now()
            const results = landmarker.detectForVideo(video, performance.now())
            const detected = results?.landmarks || []
            drawLandmarks(canvas, video, detected)

            const hasHands = detected.length > 0
            const pose = hasHands ? classifyHandPose(detected[0]) : ''
            setLiveGesture(pose || '')

            // Dacă nu suntem în pauză, nu traducem deja și nu suntem în cooldown
            if (!pausedRef.current && !isTranslating && !disabledRef.current && now >= cooldownUntil) {
              if (hasHands) {
                lastHandsSeenAt = now

                if (!isSigning) {
                  isSigning = true
                  signStartedAt = now
                  gestureSequence = []
                  capturedFrame = null
                  setPhase('signing')
                  setStatusText('● Te urmăresc… Coboară mâinile când ai terminat.')
                }

                // Salvăm periodic gestul și cel mai recent cadru clar cu mâinile în imagine
                if (now - lastSampleAt >= 350) {
                  lastSampleAt = now
                  capturedFrame = captureFrameBase64(video)
                  if (pose && gestureSequence[gestureSequence.length - 1] !== pose) {
                    gestureSequence.push(pose)
                  }
                }

                // Dacă face semne continuu peste 5s, trimitem automat propoziția curentă
                if (now - signStartedAt >= MAX_SIGN_DURATION_MS && capturedFrame) {
                  const frameCopy = capturedFrame
                  const gesturesCopy = [...gestureSequence]
                  isSigning = false
                  void commitSequence(frameCopy, gesturesCopy)
                }
              } else if (isSigning) {
                // Mâinile au ieșit din cadru: dacă au stat ridicate suficient, trimitem după 1.2s
                const silenceDuration = now - lastHandsSeenAt
                const totalSignDuration = lastHandsSeenAt - signStartedAt

                if (silenceDuration >= HANDS_ABSENT_COMMIT_MS) {
                  isSigning = false
                  if (totalSignDuration >= MIN_SIGN_DURATION_MS && capturedFrame) {
                    const frameCopy = capturedFrame
                    const gesturesCopy = [...gestureSequence]
                    void commitSequence(frameCopy, gesturesCopy)
                  } else {
                    setPhase('listening')
                    setStatusText('Mod continuu activ · Ridică mâinile în cadru pentru a comunica.')
                  }
                }
              }
            }
          }

          rafRef.current = requestAnimationFrame(detectLoop)
        }

        rafRef.current = requestAnimationFrame(detectLoop)
      } catch {
        if (active) {
          setStatusText('Nu am putut porni camera sau MediaPipe. Verifică permisiunile.')
        }
      }
    }

    initCameraAndMediaPipe()

    return () => {
      active = false
      cancelAnimationFrame(rafRef.current)
      landmarker?.close()
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  return (
    <div className="glas-sign-box">
      <div className="glas-sign-stage">
        <video ref={videoRef} className="glas-sign-video" muted playsInline />
        <canvas ref={overlayCanvasRef} className="glas-sign-canvas" />

        <div className="glas-sign-badge">
          {mpReady
            ? liveGesture
              ? `MediaPipe: ${liveGesture}`
              : paused
                ? 'Pauză'
                : 'Continuu · Aștept semne…'
            : 'Se încarcă MediaPipe…'}
        </div>

        {phase === 'signing' && (
          <div className="glas-sign-overlay">
            <strong>● Te urmăresc… Coboară mâinile pentru a trimite</strong>
          </div>
        )}

        {phase === 'translating' && (
          <div className="glas-sign-overlay">
            <strong>Ollama interpretează semnele…</strong>
          </div>
        )}
      </div>

      <div className="glas-sign-controls">
        <button
          type="button"
          className="glas-btn glas-btn-secondary"
          onClick={togglePause}
          disabled={!mpReady || phase === 'translating'}
        >
          {paused ? '▶️ Reia traducerea continuă' : '⏸️ Pauză semne'}
        </button>

        <span className="glas-mic-status" role="status">
          {statusText}
        </span>
      </div>
    </div>
  )
}