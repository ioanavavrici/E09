import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import MissionChallenge from './MissionChallenge'
import { addExhibits } from './museumExhibits'
import RoverArOverlay from './RoverArOverlay'
import bucovina from './data/patrimoniu-bucovina.json'
import './Museum.css'

const initialMuseumState = {
  perspective: 'room',
  selectedObject: 'cucuteni-vase',
}

async function requestJson(path, options) {
  const response = await fetch(path, options)
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(payload.error || `Cererea a eșuat (${response.status}).`)
  }
  return payload
}

function updateExhibitHighlight(exhibits, selectedObject) {
  exhibits.traverse((child) => {
    if (!child.isMesh || child.material.opacity === 0 || !('emissive' in child.material)) return
    const isSelected = child.userData.objectId === selectedObject
    child.material.emissive.set(isSelected ? 0x382415 : 0x000000)
    child.material.emissiveIntensity = isSelected ? 0.22 : 0
  })
}

function configureWebXR(renderer) {
  renderer.xr.enabled = true
  renderer.xr.setReferenceSpaceType('local')
}

async function enterImmersiveAR(renderer, session, sceneApi, selectedObject, onEnded, onPlaced) {
  configureWebXR(renderer)
  await renderer.xr.setSession(session)
  const api = sceneApi.current
  const activeScene = api?.scene
  const exhibits = api?.exhibits
  if (activeScene) activeScene.background = null
  if (!api || !exhibits || !activeScene) {
    await session.end()
    throw new Error('Scena 3D nu este pregătită pentru AR.')
  }
  renderer.setClearColor(0x000000, 0)

  api.room.visible = false
  api.exhibits.visible = true
  api.arPlaced = false
  api.arPlacementPending = false
  api.reticle.visible = false
  Object.entries(api.exhibitGroups).forEach(([id, group]) => {
    group.visible = id === selectedObject
    group.position.set(0, 0, 0)
  })
  exhibits.matrixAutoUpdate = false
  api.onPlaced = onPlaced
  session.addEventListener('select', () => {
    if (api.reticle.visible) api.arPlacementPending = true
  })
  session.addEventListener('end', () => {
    api.hitTestSource?.cancel()
    api.hitTestSource = null
    api.reticle.visible = false
    api.room.visible = true
    api.exhibits.matrixAutoUpdate = true
    api.exhibits.position.set(0, 0, 0)
    api.exhibits.quaternion.identity()
    api.exhibits.scale.set(1, 1, 1)
    Object.entries(api.exhibitGroups).forEach(([id, group]) => {
      group.visible = true
      group.position.copy(api.exhibitPositions[id])
    })
    api.arPlaced = false
    renderer.setClearColor(0xf4eee4, 1)
    activeScene.background = new THREE.Color(0xf4eee4)
    onEnded()
  }, { once: true })

  const hitTestSource = await session.requestHitTestSource({
    space: await session.requestReferenceSpace('viewer'),
  })
  if (!hitTestSource) throw new Error('Browserul nu a furnizat o sursă de mapare AR.')
  api.hitTestSource = hitTestSource
}

export default function Museum({ onBack, profile = 'adult' }) {
  const canvasRef = useRef(null)
  const sceneApi = useRef(null)
  const onSelectRef = useRef(null)
  const selectedObjectRef = useRef(initialMuseumState.selectedObject)
  const perspectiveRef = useRef(initialMuseumState.perspective)
  const [museumState, setMuseumState] = useState(initialMuseumState)
  const [telemetry, setTelemetry] = useState({ sensors: {}, frameUpdatedAt: 0, updatedAt: 0 })
  const [serviceError, setServiceError] = useState('')
  const [sceneError, setSceneError] = useState('')
  const [arSupported, setArSupported] = useState(false)
  const [arStatus, setArStatus] = useState('')
  const [sceneReady, setSceneReady] = useState(false)
  const [quickLookModel, setQuickLookModel] = useState(null)
  const [quickLookBusy, setQuickLookBusy] = useState(false)
  const [quickLookStatus, setQuickLookStatus] = useState('')
  const [cameraArEnabled, setCameraArEnabled] = useState(false)
  const [selectedExhibit, setSelectedExhibit] = useState(bucovina.exponate[0])
  const [bucovinaChallengeOpen, setBucovinaChallengeOpen] = useState(false)
  const isAppleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

  selectedObjectRef.current = museumState.selectedObject

  useEffect(() => {
    const url = quickLookModel?.url
    if (!url) return undefined
    return () => URL.revokeObjectURL(url)
  }, [quickLookModel?.url])

  useEffect(() => {
    setQuickLookModel(null)
    setQuickLookStatus('')
  }, [museumState.selectedObject])

  useEffect(() => {
    perspectiveRef.current = museumState.perspective
  }, [museumState.perspective])

  const updateMuseumState = useCallback(async (patch) => {
    try {
      const nextState = await requestJson('/api/museum/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
      setMuseumState(nextState)
      setServiceError('')
    } catch (error) {
      setServiceError(error.message)
    }
  }, [])

  useEffect(() => {
    let active = true
    let stateRequestInFlight = false
    async function refresh() {
      if (stateRequestInFlight) return
      stateRequestInFlight = true
      try {
        const [nextState, nextTelemetry] = await Promise.all([
          requestJson('/api/museum/state'),
          requestJson('/api/rover/telemetry'),
        ])
        if (!active) return
        setMuseumState(nextState)
        setTelemetry(nextTelemetry)
        setServiceError('')
      } catch {
        if (active) setServiceError('Serverul Python GLAS nu răspunde. Pornește server.py pe laptop.')
      } finally {
        stateRequestInFlight = false
      }
    }
    void refresh()
    const timer = setInterval(refresh, 125)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    let active = true
    async function detectAR() {
      try {
        if (navigator.xr && await navigator.xr.isSessionSupported('immersive-ar') && active) {
          setArSupported(true)
        }
      } catch {
        if (active) setArSupported(false)
      }
    }
    void detectAR()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined

    let renderer
    let errorFrame = null
    let animationError = false
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
      renderer.shadowMap.enabled = true
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.setClearColor(0xf4eee4, 1)

      const scene = new THREE.Scene()
      scene.background = new THREE.Color(0xf4eee4)
      const camera = new THREE.PerspectiveCamera(42, canvas.clientWidth / canvas.clientHeight, 0.1, 100)
      camera.position.set(6.7, 5.2, 8.5)
      camera.lookAt(0, 0.5, -0.8)
      scene.add(new THREE.HemisphereLight(0xfff8ec, 0x66736d, 2))
      const sunlight = new THREE.DirectionalLight(0xfff0d8, 3)
      sunlight.position.set(-4, 8, 5)
      sunlight.castShadow = true
      scene.add(sunlight)
      const { room, exhibits, clickable, robot, exhibitGroups } =
        addExhibits(scene, museumState.selectedObject)
      const reticleGeometry = new THREE.RingGeometry(0.1, 0.14, 32)
      reticleGeometry.rotateX(-Math.PI / 2)
      const reticle = new THREE.Mesh(
        reticleGeometry,
        new THREE.MeshBasicMaterial({ color: 0x00e5a8, side: THREE.DoubleSide }),
      )
      reticle.matrixAutoUpdate = false
      reticle.visible = false
      scene.add(reticle)
      const raycaster = new THREE.Raycaster()
      const pointer = new THREE.Vector2()

      function handlePick(event) {
        if (renderer.xr.isPresenting) return
        const rect = canvas.getBoundingClientRect()
        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
        pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
        raycaster.setFromCamera(pointer, camera)
        const hit = raycaster.intersectObjects(clickable, false)[0]
        const objectId = hit?.object.userData.objectId
        if (objectId) onSelectRef.current?.(objectId)
      }

      canvas.addEventListener('pointerup', handlePick)
      renderer.setAnimationLoop((_, frame) => {
        try {
          const api = sceneApi.current
          if (renderer.xr.isPresenting && frame && api?.hitTestSource) {
            const hit = frame.getHitTestResults(api.hitTestSource)[0]
            const pose = hit?.getPose(renderer.xr.getReferenceSpace())
            if (pose) {
              api.reticle.visible = !api.arPlaced
              api.reticle.matrix.fromArray(pose.transform.matrix)
              api.reticle.matrixWorldNeedsUpdate = true
              if (api.arPlacementPending) {
                api.exhibits.matrix.copy(api.reticle.matrix)
                api.exhibits.matrixWorldNeedsUpdate = true
                api.arPlaced = true
                api.arPlacementPending = false
                api.reticle.visible = false
                api.onPlaced?.()
              }
            } else if (!api.arPlaced) {
              api.reticle.visible = false
            }
          }
          if (perspectiveRef.current === 'robot' && !renderer.xr.isPresenting) {
            camera.position.lerp(new THREE.Vector3(3.2, 1.65, 3.8), 0.035)
            camera.lookAt(2.15, 0.55, -0.4)
          } else if (!renderer.xr.isPresenting) {
            camera.position.lerp(new THREE.Vector3(6.7, 5.2, 8.5), 0.035)
            camera.lookAt(0, 0.5, -0.8)
          }
          robot.rotation.y = Math.sin(Date.now() * 0.00045) * 0.035
          renderer.render(scene, camera)
        } catch {
          if (!animationError) {
            animationError = true
            setSceneError('Randarea muzeului 3D s-a oprit.')
          }
        }
      })

      const resizeObserver = new ResizeObserver(() => {
        const width = canvas.clientWidth
        const height = canvas.clientHeight
        if (!width || !height) return
        camera.aspect = width / height
        camera.updateProjectionMatrix()
        renderer.setSize(width, height, false)
      })
      resizeObserver.observe(canvas)

      sceneApi.current = {
        renderer,
        scene,
        room,
        exhibits,
        exhibitGroups,
        exhibitPositions: Object.fromEntries(
          Object.entries(exhibitGroups).map(([id, group]) => [id, group.position.clone()]),
        ),
        reticle,
        hitTestSource: null,
        arPlaced: false,
        arPlacementPending: false,
        clickable,
        handlePick,
        resizeObserver,
      }
      setSceneReady(true)
    } catch (error) {
      const message = error.message || 'WebGL nu este disponibil pe acest dispozitiv.'
      errorFrame = requestAnimationFrame(() => setSceneError(message))
    }

    return () => {
      setSceneReady(false)
      if (errorFrame !== null) cancelAnimationFrame(errorFrame)
      if (!sceneApi.current) {
        renderer?.xr.getSession()?.end()
        renderer?.dispose()
        return
      }
      sceneApi.current.renderer.xr.getSession()?.end()
      sceneApi.current.renderer.setAnimationLoop(null)
      sceneApi.current.renderer.domElement.removeEventListener('pointerup', sceneApi.current.handlePick)
      sceneApi.current.resizeObserver.disconnect()
      sceneApi.current.reticle.geometry.dispose()
      sceneApi.current.reticle.material.dispose()
      sceneApi.current.room.traverse((child) => {
        if (!child.isMesh) return
        child.geometry.dispose()
        if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose())
        else child.material.dispose()
      })
      sceneApi.current.exhibits.traverse((child) => {
        if (!child.isMesh) return
        child.geometry.dispose()
        if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose())
        else child.material.dispose()
      })
      sceneApi.current.renderer.dispose()
      sceneApi.current = null
    }
  // Scene construction is intentionally one-time; shared state is applied below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    onSelectRef.current = (objectId) => {
      void updateMuseumState({
        selectedObject: objectId,
        perspective: objectId === 'museum-robot' ? 'robot' : 'room',
      })
    }
  }, [updateMuseumState])

  useEffect(() => {
    const api = sceneApi.current
    if (!api) return
    updateExhibitHighlight(api.exhibits, museumState.selectedObject)
  }, [museumState.selectedObject])

  async function enterAR() {
    const renderer = sceneApi.current?.renderer
    if (!renderer || !navigator.xr) return
    setArStatus('Se pornește modul AR…')
    try {
      const session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['local-floor'],
      })
      await enterImmersiveAR(
        renderer,
        session,
        sceneApi,
        museumState.selectedObject,
        () => setArStatus(''),
        () => setArStatus('Exponatul a fost plasat pe suprafața detectată.'),
      )
      setArStatus('Mișcă telefonul pentru a mapa suprafața. Când apare reticulul, atinge ecranul pentru a plasa exponatul.')
    } catch (error) {
      const session = sceneApi.current?.renderer.xr.getSession()
      if (session) await session.end()
      setArStatus(error?.name === 'NotSupportedError'
        ? 'Tableta/browserul nu acceptă maparea suprafețelor (WebXR hit-test). Actualizează Chrome și serviciile Google Play pentru AR; dacă dispozitivul nu oferă hit-test, AR cu mapare nu poate porni.'
        : error.message || 'Nu am putut porni WebXR AR.')
    }
  }

  async function prepareQuickLook() {
    const objectId = museumState.selectedObject
    const group = sceneApi.current?.exhibitGroups[objectId]
    if (!group) {
      setQuickLookStatus('Scena 3D nu este pregătită.')
      return
    }

    setQuickLookBusy(true)
    setQuickLookStatus('Pregătesc modelul AR pentru iPhone…')
    try {
      const { USDZExporter } = await import('three/addons/exporters/USDZExporter.js')
      const model = group.clone(true)
      model.position.set(0, 0, 0)
      model.rotation.set(0, 0, 0)
      model.scale.set(1, 1, 1)
      model.traverse((child) => {
        if (child.isMesh && child.material.opacity === 0) child.visible = false
      })
      model.updateMatrixWorld(true)

      const data = await new USDZExporter().parseAsync(model, {
        quickLookCompatible: true,
      })
      if (selectedObjectRef.current !== objectId) return

      const blob = new Blob([data], { type: 'model/vnd.usdz+zip' })
      const url = URL.createObjectURL(blob)
      setQuickLookModel({ objectId, url })
      setQuickLookStatus('Model pregătit. Apasă „Deschide în AR” ca să îl plasezi în cameră.')
    } catch (error) {
      setQuickLookStatus(`Nu am putut pregăti modelul USDZ: ${error.message}`)
    } finally {
      setQuickLookBusy(false)
    }
  }

  return (
    <main className="museum-page">
      <header className="museum-header">
        <div>
          <p className="museum-eyebrow">GLAS · muzeu digital</p>
          <h1>Muzeul AR</h1>
          <p>Alege un exponat 3D sau selectează roverul pentru perspectiva lui. AR folosește camera tabletei; fluxul camerei roverului este doar previzualizare.</p>
          <p className="museum-ar-guidance">
            {isAppleMobile
              ? 'Pe iPhone, AR se deschide în Apple Quick Look și folosește camera acestui telefon.'
              : arSupported
                ? 'Mișcă dispozitivul pentru maparea suprafeței, apoi atinge ecranul când apare reticulul.'
                : 'Maparea AR necesită un dispozitiv și un browser cu WebXR AR și hit-test.'}
          </p>
        </div>
        <div className="museum-header-actions">
          <button type="button" className="glas-btn glas-btn-secondary" onClick={onBack}>
            ← Înapoi la GLAS
          </button>
          {isAppleMobile ? (
            quickLookModel?.objectId === museumState.selectedObject ? (
              <div className="museum-quicklook-launch">
                <a
                  className="glas-btn museum-quicklook-link"
                  href={quickLookModel.url}
                  rel="ar"
                >
                  <img
                    src={`${import.meta.env.BASE_URL}glas-rover.png`}
                    alt="Deschide exponatul în Apple AR"
                  />
                </a>
                <span>Deschide în Apple AR Quick Look</span>
              </div>
            ) : (
              <button
                type="button"
                className="glas-btn"
                onClick={prepareQuickLook}
                disabled={!sceneReady || quickLookBusy}
              >
                {quickLookBusy ? 'Pregătesc modelul…' : 'Pregătește AR pentru iPhone'}
              </button>
            )
          ) : (
            <button type="button" className="glas-btn" onClick={enterAR} disabled={!arSupported}>
              Mapează suprafața în AR
            </button>
          )}
        </div>
      </header>

      {serviceError && <p className="museum-alert" role="status">{serviceError}</p>}
      {sceneError && <p className="museum-alert" role="alert">{sceneError}</p>}
      {arStatus && <p className="museum-status" role="status">{arStatus}</p>}
      {quickLookStatus && <p className="museum-status" role="status">{quickLookStatus}</p>}

      <section className="museum-layout">
        <div className="museum-view-card">
          <div className="museum-view-toolbar">
            <strong>{museumState.perspective === 'robot' ? 'Perspectiva roverului' : 'Vederea încăperii'}</strong>
            <span>Atinge un exponat sau roverul pentru a-l selecta</span>
          </div>
          <canvas ref={canvasRef} className="museum-canvas" aria-label="Muzeu 3D interactiv" />
          <div className="museum-scene-legend">
            <span><i className="museum-dot museum-dot-clay" /> Exponat 3D</span>
            <span><i className="museum-dot museum-dot-robot" /> Rover GLAS</span>
            <span><i className="museum-dot museum-dot-orb" /> Obiect demonstrativ</span>
          </div>
          <div className="museum-view-actions">
            <button
              type="button"
              className="glas-btn glas-btn-secondary"
              onClick={() => void updateMuseumState({
                perspective: museumState.perspective === 'robot' ? 'room' : 'robot',
                selectedObject: museumState.perspective === 'robot' ? 'cucuteni-vase' : 'museum-robot',
              })}
            >
              {museumState.perspective === 'robot' ? 'Vederea încăperii' : 'Preiau controlul roverului'}
            </button>
            <span className="museum-sync-label">Perspectiva selectată se sincronizează prin serverul GLAS.</span>
          </div>
        </div>

        <aside className="museum-side-panel">
          <section className="museum-side-card">
            <h2>{bucovina.colectie.titlu}</h2>
            <p>{bucovina.colectie.descriere}</p>
            <p className="museum-camera-note">{bucovina.colectie.locatie}</p>
            <label htmlFor="bucovina-exhibit">Alege un exponat</label>
            <select
              id="bucovina-exhibit"
              className="museum-exhibit-select"
              value={selectedExhibit.id}
              onChange={(event) => {
                const next = bucovina.exponate.find((item) => item.id === event.target.value)
                if (next) setSelectedExhibit(next)
                setBucovinaChallengeOpen(false)
              }}
            >
              {bucovina.exponate.map((item) => (
                <option key={item.id} value={item.id}>{item.titlu}</option>
              ))}
            </select>
            <figure className="museum-exhibit-figure">
              <img
                src={`${import.meta.env.BASE_URL}${selectedExhibit.imagine}`}
                alt={selectedExhibit.titlu}
              />
              <figcaption>
                {selectedExhibit.categorie} · {selectedExhibit.perioada}
              </figcaption>
            </figure>
            <p>
              {selectedExhibit[
                profile === 'child'
                  ? 'rezumatCopil'
                  : profile === 'teen'
                    ? 'rezumatAdolescent'
                    : 'rezumatAdult'
              ]}
            </p>
            <details>
              <summary>Vezi indicii și detalii</summary>
              <ul className="museum-exhibit-clues">
                {selectedExhibit.indicii.map((clue) => <li key={clue}>{clue}</li>)}
              </ul>
              <p>{selectedExhibit.detalii.elementDistinctiv}</p>
            </details>
            {profile !== 'adult' && (
              <>
                <button
                  type="button"
                  className="glas-btn"
                  onClick={() => setBucovinaChallengeOpen((open) => !open)}
                >
                  {bucovinaChallengeOpen ? 'Închide jocul' : 'Joacă misiunea Bucovina'}
                </button>
                {bucovinaChallengeOpen && (
                  <MissionChallenge
                    key={`${profile}-${selectedExhibit.id}`}
                    profile={profile}
                    exhibit={selectedExhibit}
                    onReset={profile === 'child' ? undefined : () => setBucovinaChallengeOpen(false)}
                  />
                )}
              </>
            )}
          </section>

          <section className="museum-side-card">
            <h2>Camera roverului</h2>
            <button
              type="button"
              className="glas-btn"
              onClick={() => setCameraArEnabled((enabled) => !enabled)}
              aria-pressed={cameraArEnabled}
            >
              {cameraArEnabled ? 'Oprește suprapunerea AR' : 'Suprapune obiectul selectat'}
            </button>
            <p className="museum-camera-note">
              Suprapunerea este fixă pe imagine; nu urmărește suprafețele când camera se mișcă.
            </p>
            {telemetry.frameUpdatedAt ? (
              <div className="museum-camera-stage">
                <img
                  className="museum-camera-frame"
                  src={`/api/rover/frame?updatedAt=${telemetry.frameUpdatedAt}`}
                  alt="Ultimul cadru primit de la camera roverului"
                />
                {cameraArEnabled && <RoverArOverlay objectId={museumState.selectedObject} />}
              </div>
            ) : (
              <div className="museum-camera-placeholder">
                <span aria-hidden="true">◉</span>
                <p>Pornește camera de pe telefonul montat pe rover pentru a trimite cadre aici.</p>
              </div>
            )}
            <p className="museum-camera-note">
              {telemetry.updatedAt
                ? `Ultima actualizare: ${new Date(telemetry.updatedAt).toLocaleTimeString('ro-RO')}`
                : 'Aștept date de la telefonul roverului'}
            </p>
          </section>

          <section className="museum-side-card">
            <h2>Senzori rover</h2>
            <dl className="museum-sensor-list">
              {[
                ['accelerationX', 'Accelerație X', 'm/s²'],
                ['accelerationY', 'Accelerație Y', 'm/s²'],
                ['accelerationZ', 'Accelerație Z', 'm/s²'],
                ['rotationAlpha', 'Giroscop α', '°'],
                ['rotationBeta', 'Giroscop β', '°'],
                ['rotationGamma', 'Giroscop γ', '°'],
                ['latitude', 'Latitudine', ''],
                ['longitude', 'Longitudine', ''],
              ].map(([key, label, unit]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{typeof telemetry.sensors?.[key] === 'number'
                    ? `${telemetry.sensors[key].toFixed(2)} ${unit}`
                    : '—'}</dd>
                </div>
              ))}
            </dl>
          </section>
        </aside>
      </section>

      <p className="museum-footnote">
        În AR, mută camera până apare reticulul, apoi atinge ecranul pentru a plasa exponatul pe suprafața detectată.
      </p>
    </main>
  )
}
