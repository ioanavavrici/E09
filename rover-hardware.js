/**
 * Hardware transport adapter for the GLAS rover.
 *
 * React components never talk to the rover hardware directly; they only send
 * destinations to `/api/glas` and render the returned session state.
 *
 * Modes (configured via `GLAS_HARDWARE_MODE`):
 * - `simulator` (default): simulates motor startup by transitioning `requested`
 *   to `in_transit` after a short delay. Arrival is still confirmed by the
 *   phone camera scanning the station QR code on `/rover`.
 * - `external`: disables the built-in simulator so the physical rover (or a
 *   serial/Wi-Fi bridge) polls `GET /api/rover/command` and pushes updates to
 *   `POST /api/rover/state`.
 * - `webhook`: forwards movement commands to `GLAS_ROVER_URL` via HTTP POST
 *   while still expecting status updates via `POST /api/rover/state`.
 */
export function createRoverHardware({
  mode = process.env.GLAS_HARDWARE_MODE || 'simulator',
  roverUrl = process.env.GLAS_ROVER_URL || '',
  startupDelayMs = 1200,
  onStateChange,
} = {}) {
  const normalizedMode = ['simulator', 'external', 'webhook'].includes(mode)
    ? mode
    : 'simulator'

  let pendingTimer = null

  function cancelMove() {
    if (pendingTimer) {
      clearTimeout(pendingTimer)
      pendingTimer = null
    }
  }

  function dispatchMove(command) {
    cancelMove()

    if (normalizedMode === 'simulator') {
      // Simulation only: marks movement started (`in_transit`) after a short delay.
      pendingTimer = setTimeout(() => {
        pendingTimer = null
        onStateChange?.({
          commandId: command.commandId,
          status: 'in_transit',
        })
      }, startupDelayMs)
      return
    }

    if (normalizedMode === 'webhook' && roverUrl) {
      fetch(roverUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commandId: command.commandId,
          destination: command.destination,
        }),
      }).catch((error) => {
        onStateChange?.({
          commandId: command.commandId,
          status: 'error',
          error: error?.message || 'Roverul nu a răspuns la comandă.',
        })
      })
    }
  }

  return {
    mode: normalizedMode,
    isSimulation: normalizedMode === 'simulator',
    dispatchMove,
    cancelMove,
    dispose: cancelMove,
  }
}
