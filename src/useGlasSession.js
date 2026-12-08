import { useCallback, useEffect, useState } from 'react'

const initialSession = {
  commandId: 0,
  destination: null,
  status: 'idle',
  error: null,
  hardwareMode: 'simulator',
  isSimulation: true,
  updatedAt: 0,
}

export default function useGlasSession() {
  const [session, setSession] = useState(initialSession)
  const [connectionError, setConnectionError] = useState(false)

  useEffect(() => {
    let active = true
    const controller = new AbortController()

    async function refresh() {
      try {
        const response = await fetch('/api/glas', {
          signal: controller.signal,
          cache: 'no-store',
        })

        if (!response.ok) throw new Error()

        const next = await response.json()

        if (active && !controller.signal.aborted) {
          setSession(next)
          setConnectionError(false)
        }
      } catch (error) {
        if (error?.name === 'AbortError') return
        if (active) setConnectionError(true)
      }
    }

    refresh()

    return () => {
      active = false
      controller.abort()
    }
  }, [])

  const send = useCallback(async (action, target, extra = {}) => {
    const response = await fetch('/api/glas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, target, ...extra }),
    })

    const payload = await response.json().catch(() => ({}))

    if (!response.ok) {
      throw new Error(payload.error || 'Comanda nu a fost confirmată.')
    }

    setSession(payload)
    setConnectionError(false)
    return payload
  }, [])

  return { session, connectionError, send }
}