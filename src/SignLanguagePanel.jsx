import { useEffect, useRef, useState } from 'react'
import { FaceDetector, FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import { sampleHands } from './lsr-demo'
import { measureHeadRelation } from './lsr-head'

const HANDS_ABSENT_COMMIT_MS = 2500
const SAMPLE_INTERVAL_MS = 65
const FACE_INTERVAL_MS = 130
const FACE_OCCLUSION_MS = 650
const MAX_SAMPLES = 120
const WAITING_TEXT = 'Ține fața în cadru și ridică mâinile când începi să semnezi.'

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
    return 'Deget mare sus'
  }
  if (indexUp && !middleUp && !ringUp && !pinkyUp) {
    return 'Arătător ridicat'
  }
  if (indexUp && middleUp && !ringUp && !pinkyUp) {
    return 'Două degete în V'
  }
  if (indexUp && middleUp && ringUp && pinkyUp) {
    return 'Palmă deschisă'
  }
  if (!indexUp && !middleUp && !ringUp && !pinkyUp) {
    return 'Pumn strâns'
  }
  return 'Gest în mișcare'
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

export default function SignLanguagePanel({ onDetected }) {
  const videoRef = useRef(null)
  const overlayCanvasRef = useRef(null)
  const streamRef = useRef(null)
  const rafRef = useRef(null)

  const onDetectedRef = useRef(onDetected)
  const pausedRef = useRef(false)

  useEffect(() => {
    onDetectedRef.current = onDetected
  }, [onDetected])

  const [mpReady, setMpReady] = useState(false)
  const [liveGesture, setLiveGesture] = useState('')
  const [paused, setPaused] = useState(false)
  const [recording, setRecording] = useState(false)
  const [statusText, setStatusText] = useState('Pornește camera și MediaPipe Hands…')

  function togglePause() {
    const next = !pausedRef.current
    pausedRef.current = next
    setPaused(next)
    setRecording(false)
    setStatusText(
      next
        ? 'Detectarea este în pauză.'
        : WAITING_TEXT,
    )
  }

  useEffect(() => {
    let active = true
    let lastVideoTime = -1
    let landmarker = null
    let faceDetector = null

    let sequence = null
    let lastFace = null
    let lastFaceCheckAt = -Infinity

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

        setStatusText('Se încarcă detecția mâinilor și a feței…')

        const vision = await FilesetResolver.forVisionTasks(
          import.meta.env.BASE_URL + 'mediapipe/wasm',
        )
        landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              import.meta.env.BASE_URL + 'mediapipe/hand_landmarker.task',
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

        faceDetector = await FaceDetector.createFromOptions(vision, {
          baseOptions: { modelAssetPath: import.meta.env.BASE_URL + 'mediapipe/blaze_face_short_range.tflite' },
          runningMode: 'VIDEO',
          minDetectionConfidence: 0.5,
        })
        if (!active) {
          faceDetector.close()
          return
        }

        setMpReady(true)
        setStatusText(WAITING_TEXT)

        const detectLoop = () => {
          if (!active) return
          const video = videoRef.current
          const canvas = overlayCanvasRef.current

          if (video && canvas && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
            lastVideoTime = video.currentTime
            const now = performance.now()
            const results = landmarker.detectForVideo(video, now)
            const detected = results?.landmarks || []
            drawLandmarks(canvas, video, detected)

            const hasHands = detected.length > 0
            const pose = detected.map(classifyHandPose).filter(Boolean).sort().join(' + ')
            setLiveGesture(pose || '')

            if (!pausedRef.current && now - lastFaceCheckAt >= FACE_INTERVAL_MS) {
              lastFaceCheckAt = now
              const { detections } = faceDetector.detectForVideo(video, now)
              if (detections.length === 1) lastFace = { points: detections[0].keypoints, time: now }
              else if (detections.length > 1) lastFace = null
            }

            if (pausedRef.current) {
              sequence = null
              lastFace = null
            } else {
              if (sequence && now - sequence.lastSeenAt >= HANDS_ABSENT_COMMIT_MS) {
                const { samples, headSamples } = sequence
                sequence = null
                setRecording(false)
                setStatusText(WAITING_TEXT)
                onDetectedRef.current?.(samples, headSamples)
              }

              if (hasHands) {
                if (!sequence) {
                  sequence = { lastSeenAt: now, lastSampleAt: -Infinity, samples: [], headSamples: [] }
                  setRecording(true)
                  setStatusText('Înregistrez. Coboară mâinile ca să închei secvența.')
                }

                sequence.lastSeenAt = now
                if (now - sequence.lastSampleAt >= SAMPLE_INTERVAL_MS) {
                  sequence.lastSampleAt = now
                  const aspect = video.videoWidth / video.videoHeight
                  sequence.samples.push(sampleHands(detected, results.handedness, aspect))
                  const fingers = detected.map((hand) => [0, 4, 8, 12, 16, 20].map((index) => hand[index]))
                  const head = lastFace && now - lastFace.time <= FACE_OCCLUSION_MS
                    ? measureHeadRelation(fingers, lastFace.points, aspect)
                    : null
                  if (head) sequence.headSamples.push(head)
                  if (sequence.samples.length > MAX_SAMPLES) sequence.samples.shift()
                  if (sequence.headSamples.length > MAX_SAMPLES) sequence.headSamples.shift()
                }
              }
            }
          }

          rafRef.current = requestAnimationFrame(detectLoop)
        }

        rafRef.current = requestAnimationFrame(detectLoop)
      } catch {
        streamRef.current?.getTracks().forEach((track) => track.stop())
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
      faceDetector?.close()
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

        {recording && (
          <div className="glas-sign-overlay">
            <strong>Rezultatul apare după 2,5 secunde fără mâini în cadru.</strong>
          </div>
        )}

      </div>

      <div className="glas-sign-controls">
        <button
          type="button"
          className="glas-btn glas-btn-secondary"
          onClick={togglePause}
          disabled={!mpReady}
        >
          {paused ? 'Reia detectarea' : 'Pauză'}
        </button>

        <span className="glas-mic-status" role="status">
          {statusText}
        </span>
      </div>
    </div>
  )
}