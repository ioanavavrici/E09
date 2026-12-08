import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { addExhibits } from './museumExhibits'

export default function RoverArOverlay({ objectId }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined

    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
    })
    renderer.setClearColor(0x000000, 0)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))

    const scene = new THREE.Scene()
    scene.add(new THREE.AmbientLight(0xffffff, 1.8))
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2)
    keyLight.position.set(-3, 5, 6)
    scene.add(keyLight)

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50)
    camera.position.set(0, 0.72, 4.2)
    camera.lookAt(0, 0.72, 0)

    const { room, exhibitGroups } = addExhibits(scene, objectId, false)
    room.traverse((child) => {
      if (child.geometry) child.geometry.dispose()
      if (child.material) {
        for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
          material.dispose()
        }
      }
    })
    scene.remove(room)

    Object.entries(exhibitGroups).forEach(([id, group]) => {
      group.visible = id === objectId
      group.position.set(0, 0, 0)
    })
    const selectedGroup = exhibitGroups[objectId]

    function resize() {
      const { width, height } = canvas.getBoundingClientRect()
      if (!width || !height) return
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }

    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(canvas)
    resize()

    let animationFrame = 0
    function animate() {
      animationFrame = requestAnimationFrame(animate)
      if (selectedGroup) selectedGroup.rotation.y += 0.003
      renderer.render(scene, camera)
    }
    animate()

    return () => {
      cancelAnimationFrame(animationFrame)
      resizeObserver.disconnect()
      scene.traverse((child) => {
        if (child.geometry) child.geometry.dispose()
        if (child.material) {
          for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
            material.dispose()
          }
        }
      })
      renderer.dispose()
    }
  }, [objectId])

  return <canvas ref={canvasRef} className="rover-ar-overlay" aria-hidden="true" />
}
