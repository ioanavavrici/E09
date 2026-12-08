import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import useGlasSession from './useGlasSession'
import './Rover.css'

const artifactId = 'cucuteni-vase'
const RoverArOverlay = lazy(() => import('./RoverArOverlay'))
const arObjects = [
  { id: 'cucuteni-vase', label: 'Vas Cucuteni' },
  { id: 'museum-robot', label: 'Rover GLAS' },
  { id: 'artifact-orb', label: 'Obiect demonstrativ' },
]

function drawCameraFrame(canvas, context, video, rotate, maxWidth) {
  if (rotate) {
    canvas.width = Math.min(video.videoHeight, maxWidth)
    canvas.height = Math.round((canvas.width * video.videoWidth) / video.videoHeight)
    context.save()
    context.translate(canvas.width / 2, canvas.height / 2)
    context.rotate(Math.PI / 2)
    context.drawImage(video, -canvas.height / 2, -canvas.width / 2, canvas.height, canvas.width)
    context.restore()
    return
  }

  canvas.width = Math.min(video.videoWidth, maxWidth)
  canvas.height = Math.round((canvas.width * video.videoHeight) / video.videoWidth)
  context.drawImage(video, 0, 0, canvas.width, canvas.height)
}

async function getCameraPermissionState() {
  try {
    if (!navigator.permissions?.query) return null
    const status = await navigator.permissions.query({ name: 'camera' })
    return status.state
  } catch {
    return null
  }
}

export default function Rover() {
  const { session, send } = useGlasSession()
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const requestId = useRef(0)
  const arrivalPending = useRef(false)
  const telemetrySensors = useRef({})
  const gpsWatchId = useRef(null)
  const [phase, setPhase] = useState('starting')
  const [errorText, setErrorText] = useState('')
  const [sensorActive, setSensorActive] = useState(false)
  const [telemetryNote, setTelemetryNote] = useState('Camera locală activă')
  const [arOverlayEnabled, setArOverlayEnabled] = useState(false)
  const [arObjectId, setArObjectId] = useState(artifactId)
  const [rotateCameraFrame, setRotateCameraFrame] = useState(false)

  const startCamera = useCallback(async ({ auto = false } = {}) => {
    const currentRequest = ++requestId.current

    if (!navigator.mediaDevices?.getUserMedia) {
      await Promise.resolve()
      if (requestId.current !== currentRequest) return
      setErrorText('Camera necesită conexiune HTTPS.')
      setPhase('denied')
      return
    }

    const permission = await getCameraPermissionState()
    if (requestId.current !== currentRequest) return
    if (permission === 'denied') {
      setErrorText('Accesul la cameră este refuzat.')
      setPhase('denied')
      return
    }

    if (!auto) setPhase('starting')

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: false,
      })

      if (requestId.current !== currentRequest) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }

      streamRef.current = stream
      setPhase('live')
    } catch {
      if (requestId.current !== currentRequest) return

      const afterState = await getCameraPermissionState()
      if (auto && afterState !== 'denied') {
        setPhase('prompt')
        return
      }

      setErrorText('Accesul la cameră a fost refuzat.')
      setPhase('denied')
    }
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      startCamera({ auto: true })
    }, 0)

    return () => {
      clearTimeout(timer)
      requestId.current += 1
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      if (gpsWatchId.current !== null) {
        navigator.geolocation?.clearWatch(gpsWatchId.current)
      }
    }
  }, [startCamera])

  useEffect(() => {
    if (!sensorActive) return undefined

    function updateMotion(event) {
      const acceleration = event.accelerationIncludingGravity || event.acceleration
      if (acceleration) {
        telemetrySensors.current.accelerationX = acceleration.x
        telemetrySensors.current.accelerationY = acceleration.y
        telemetrySensors.current.accelerationZ = acceleration.z
      }
      if (event.rotationRate) {
        telemetrySensors.current.rotationAlpha = event.rotationRate.alpha
        telemetrySensors.current.rotationBeta = event.rotationRate.beta
        telemetrySensors.current.rotationGamma = event.rotationRate.gamma
      }
    }

    function updateOrientation(event) {
      telemetrySensors.current.heading = event.alpha
      telemetrySensors.current.rotationBeta = event.beta
      telemetrySensors.current.rotationGamma = event.gamma
    }

    window.addEventListener('devicemotion', updateMotion)
    window.addEventListener('deviceorientation', updateOrientation)
    return () => {
      window.removeEventListener('devicemotion', updateMotion)
      window.removeEventListener('deviceorientation', updateOrientation)
    }
  }, [sensorActive])

  useEffect(() => {
    if (phase !== 'live') return undefined
    let active = true
    let sending = false
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')

    const timer = setInterval(async () => {
      const video = videoRef.current
      if (!active || sending || !context || !video?.videoWidth || video.readyState < 2) return

      sending = true
      drawCameraFrame(canvas, context, video, rotateCameraFrame, 320)
      const frame = await new Promise((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', 0.42)
      })
      if (!frame || !active) {
        sending = false
        return
      }
      try {
        const response = await fetch('/api/rover/frame', {
          method: 'POST',
          headers: { 'Content-Type': 'image/jpeg' },
          body: frame,
        })
        if (!response.ok) {
          const result = await response.json().catch(() => ({}))
          throw new Error(result.error || `Serverul rover a răspuns ${response.status}.`)
        }
        if (active) setTelemetryNote('Camera și datele roverului sunt partajate')
      } catch {
        if (active) setTelemetryNote('Server Python indisponibil · camera rămâne locală')
      } finally {
        sending = false
      }
    }, 125)

    return () => {
      active = false
      clearInterval(timer)
    }
  }, [phase, rotateCameraFrame])

  useEffect(() => {
    if (phase !== 'live' || !sensorActive) return undefined
    let active = true

    const timer = setInterval(async () => {
      try {
        const response = await fetch('/api/rover/telemetry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sensors: telemetrySensors.current }),
        })
        if (!response.ok) throw new Error(`Serverul rover a răspuns ${response.status}.`)
      } catch {
        if (active) setTelemetryNote('Server Python indisponibil · senzorii rămân locali')
      }
    }, 500)

    return () => {
      active = false
      clearInterval(timer)
    }
  }, [phase, sensorActive])

  async function enableSensors() {
    let gpsEnabled = false
    if (navigator.geolocation) {
      try {
        gpsWatchId.current = navigator.geolocation.watchPosition(
          (position) => {
            telemetrySensors.current.latitude = position.coords.latitude
            telemetrySensors.current.longitude = position.coords.longitude
            telemetrySensors.current.accuracy = position.coords.accuracy
            telemetrySensors.current.speed = position.coords.speed ?? 0
          },
          (error) => setTelemetryNote(`GPS indisponibil: ${error.message}`),
          { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 },
        )
        gpsEnabled = true
      } catch (error) {
        setTelemetryNote(error.message || 'Nu am putut activa GPS-ul.')
      }
    }

    try {
      const motionPermission = window.DeviceMotionEvent?.requestPermission
      if (typeof motionPermission === 'function') {
        const result = await motionPermission.call(window.DeviceMotionEvent)
        if (result !== 'granted') {
          setTelemetryNote(`Senzorii de mișcare au fost refuzați${gpsEnabled ? '; GPS activ.' : '.'}`)
          return
        }
      }
      setSensorActive(true)
      setTelemetryNote(gpsEnabled
        ? 'Senzorii de mișcare și GPS sunt activi'
        : 'Senzorii de mișcare sunt activi; GPS indisponibil')
    } catch (error) {
      setTelemetryNote(error.message || 'Nu am putut activa senzorii.')
    }
  }

  useEffect(() => {
    const video = videoRef.current
    if (phase === 'live' && video && streamRef.current) {
      video.srcObject = streamRef.current
      video.play().catch(() => {})
    }
  }, [phase])

  useEffect(() => {
    const video = videoRef.current
    if (phase !== 'live' || !video) return undefined

    function updateOrientation() {
      if (!video.videoWidth || !video.videoHeight) return
      const viewportLandscape = window.matchMedia('(orientation: landscape)').matches
      const cameraLandscape = video.videoWidth > video.videoHeight
      setRotateCameraFrame(viewportLandscape !== cameraLandscape)
    }

    video.addEventListener('loadedmetadata', updateOrientation)
    window.addEventListener('resize', updateOrientation)
    window.addEventListener('orientationchange', updateOrientation)
    window.screen.orientation?.addEventListener('change', updateOrientation)
    updateOrientation()

    return () => {
      video.removeEventListener('loadedmetadata', updateOrientation)
      window.removeEventListener('resize', updateOrientation)
      window.removeEventListener('orientationchange', updateOrientation)
      window.screen.orientation?.removeEventListener('change', updateOrientation)
    }
  }, [phase])

  useEffect(() => {
    const canConfirmArrival =
      phase === 'live' &&
      session.destination === artifactId &&
      (session.status === 'requested' || session.status === 'in_transit')

    if (!canConfirmArrival) return

    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return

    const activeCommandId = session.commandId
    const activeDestination = session.destination

    const timer = setInterval(async () => {
      const video = videoRef.current

      if (!video?.videoWidth || video.readyState < 2 || arrivalPending.current) {
        return
      }

      drawCameraFrame(canvas, context, video, rotateCameraFrame, 640)

      const image = context.getImageData(0, 0, canvas.width, canvas.height)
      const qr = jsQR(image.data, image.width, image.height)

      if (!qr) return

      const scanned = qr.data.trim()
      if (!scanned || scanned !== activeDestination) return

      arrivalPending.current = true

      try {
        await send('arrived', activeDestination, { commandId: activeCommandId })
      } catch {
        // Retry on next scan tick while command remains active
      } finally {
        arrivalPending.current = false
      }
    }, 300)

    return () => clearInterval(timer)
  }, [phase, rotateCameraFrame, session.commandId, session.destination, session.status, send])

  if (phase === 'live') {
    return (
      <main className="rover-fullscreen">
        <video
          ref={videoRef}
          className={`rover-video${rotateCameraFrame ? ' rover-video-rotated' : ''}`}
          autoPlay
          muted
          playsInline
          aria-label="Imagine live din camera roverului"
        />
        {arOverlayEnabled && (
          <Suspense fallback={null}>
            <RoverArOverlay objectId={arObjectId} />
          </Suspense>
        )}
        <div className="rover-hud">
          <span className="rover-hud-status" role="status">{telemetryNote}</span>
          <div className="rover-hud-controls">
            <label className="rover-ar-select-label">
              Obiect AR
              <select
                className="rover-ar-select"
                value={arObjectId}
                onChange={(event) => setArObjectId(event.target.value)}
              >
                {arObjects.map((object) => (
                  <option key={object.id} value={object.id}>{object.label}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="glas-btn rover-hud-button"
              onClick={() => setArOverlayEnabled((enabled) => !enabled)}
              aria-pressed={arOverlayEnabled}
            >
              {arOverlayEnabled ? 'Oprește suprapunerea AR' : 'Pornește suprapunerea AR'}
            </button>
            <button
              type="button"
              className="glas-btn rover-hud-button"
              onClick={enableSensors}
              disabled={sensorActive}
            >
              {sensorActive ? 'Senzori activi' : 'Activează senzorii și GPS'}
            </button>
          </div>
          {arOverlayEnabled && (
            <span className="rover-ar-note">
              Model 3D suprapus fix pe imagine; nu este ancorat de suprafață.
            </span>
          )}
        </div>
      </main>
    )
  }

  return (
    <main className="rover-fullscreen rover-gate">
      {phase === 'prompt' && (
        <button
          type="button"
          className="glas-btn rover-gate-btn"
          onClick={() => startCamera({ auto: false })}
        >
          Pornește camera
        </button>
      )}

      {phase === 'denied' && (
        <div className="rover-denied" role="alert">
          <p>{errorText || 'Accesul la cameră a fost refuzat.'}</p>
          <button
            type="button"
            className="glas-btn rover-gate-btn"
            onClick={() => startCamera({ auto: false })}
          >
            Reîncearcă
          </button>
        </div>
      )}
    </main>
  )
}
