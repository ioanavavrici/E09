import { useCallback, useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import useGlasSession from './useGlasSession'
import './Rover.css'

const artifactId = 'cucuteni-vase'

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
  const [phase, setPhase] = useState('starting')
  const [errorText, setErrorText] = useState('')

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
        video: { facingMode: { ideal: 'environment' } },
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
    }
  }, [startCamera])

  useEffect(() => {
    const video = videoRef.current
    if (phase === 'live' && video && streamRef.current) {
      video.srcObject = streamRef.current
      video.play().catch(() => {})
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

      canvas.width = Math.min(video.videoWidth, 640)
      canvas.height = Math.round((canvas.width * video.videoHeight) / video.videoWidth)
      context.drawImage(video, 0, 0, canvas.width, canvas.height)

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
  }, [phase, session.commandId, session.destination, session.status, send])

  if (phase === 'live') {
    return (
      <main className="rover-fullscreen">
        <video
          ref={videoRef}
          className="rover-video"
          autoPlay
          muted
          playsInline
          aria-label="Imagine live din camera roverului"
        />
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
