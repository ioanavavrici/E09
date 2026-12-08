import * as THREE from 'three'

export function addExhibits(scene, selectedObject, includeRoom = true) {
  const exhibits = new THREE.Group()
  const room = new THREE.Group()
  const clickable = []
  const materials = {
    floor: new THREE.MeshStandardMaterial({ color: 0xe9dfd0, roughness: 0.9 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xf8f2e8, roughness: 0.95 }),
    plinth: new THREE.MeshStandardMaterial({ color: 0xfaf8f3, roughness: 0.65 }),
    clay: new THREE.MeshStandardMaterial({ color: 0xb75c3c, roughness: 0.76 }),
    darkClay: new THREE.MeshStandardMaterial({ color: 0x803e32, roughness: 0.65 }),
    robot: new THREE.MeshStandardMaterial({ color: 0x2d3e48, roughness: 0.55 }),
    wheel: new THREE.MeshStandardMaterial({ color: 0x171b1c, roughness: 0.85 }),
    accent: new THREE.MeshStandardMaterial({ color: 0x4cae89, roughness: 0.48 }),
    orb: new THREE.MeshStandardMaterial({ color: 0x75b9b3, metalness: 0.16, roughness: 0.35 }),
  }

  if (includeRoom) {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 10), materials.floor)
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.035
    room.add(floor)

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(12, 3.2, 0.12), materials.wall)
    backWall.position.set(0, 1.55, -4.5)
    room.add(backWall)
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.2, 9), materials.wall)
    leftWall.position.set(-5.95, 1.55, 0)
    room.add(leftWall)

    const grid = new THREE.GridHelper(12, 24, 0xc3b7a5, 0xd7ccbd)
    grid.position.y = -0.025
    room.add(grid)
  }

  const vaseGroup = new THREE.Group()
  vaseGroup.position.set(-2.25, 0, -0.6)
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.9, 0.18, 40), materials.plinth)
  plinth.position.y = 0.09
  vaseGroup.add(plinth)
  const profile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.31, 0),
    new THREE.Vector2(0.47, 0.15),
    new THREE.Vector2(0.58, 0.45),
    new THREE.Vector2(0.54, 0.72),
    new THREE.Vector2(0.38, 0.98),
    new THREE.Vector2(0.3, 1.08),
    new THREE.Vector2(0.32, 1.19),
    new THREE.Vector2(0.25, 1.22),
    new THREE.Vector2(0.22, 1.08),
    new THREE.Vector2(0.3, 0.94),
    new THREE.Vector2(0.44, 0.68),
    new THREE.Vector2(0.47, 0.45),
    new THREE.Vector2(0.37, 0.19),
    new THREE.Vector2(0, 0.14),
  ]
  const vase = new THREE.Mesh(new THREE.LatheGeometry(profile, 40), materials.clay)
  vase.position.y = 0.18
  vase.userData.objectId = 'cucuteni-vase'
  vaseGroup.add(vase)
  for (let index = 0; index < 3; index += 1) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.48 - index * 0.035, 0.018, 8, 48),
      materials.darkClay,
    )
    band.rotation.x = Math.PI / 2
    band.position.y = 0.58 + index * 0.12
    vaseGroup.add(band)
  }
  const vaseMarker = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 16, 16),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }),
  )
  vaseMarker.position.y = 0.72
  vaseMarker.userData.objectId = 'cucuteni-vase'
  vaseGroup.add(vaseMarker)
  clickable.push(vase, vaseMarker)
  exhibits.add(vaseGroup)

  const robot = new THREE.Group()
  robot.position.set(2.15, 0, -0.4)
  robot.userData.objectId = 'museum-robot'
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.22, 0.72), materials.robot)
  chassis.position.y = 0.38
  chassis.userData.objectId = 'museum-robot'
  robot.add(chassis)
  const phoneMount = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.58, 0.12), materials.accent)
  phoneMount.position.set(0, 0.77, -0.08)
  phoneMount.userData.objectId = 'museum-robot'
  robot.add(phoneMount)
  const camera = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), materials.plinth)
  camera.position.set(0, 0.84, 0.02)
  camera.userData.objectId = 'museum-robot'
  robot.add(camera)
  for (const x of [-0.48, 0.48]) {
    for (const z of [-0.38, 0.38]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.12, 20), materials.wheel)
      wheel.rotation.z = Math.PI / 2
      wheel.position.set(x, 0.21, z)
      wheel.userData.objectId = 'museum-robot'
      robot.add(wheel)
    }
  }
  clickable.push(...robot.children)
  exhibits.add(robot)

  const orbGroup = new THREE.Group()
  orbGroup.position.set(0, 0, -1.65)
  const orbPlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.76, 0.16, 32), materials.plinth)
  orbPlinth.position.y = 0.08
  orbGroup.add(orbPlinth)
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.48, 1), materials.orb)
  orb.position.y = 0.76
  orb.userData.objectId = 'artifact-orb'
  orbGroup.add(orb)
  const orbMarker = new THREE.Mesh(
    new THREE.SphereGeometry(0.56, 16, 12),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }),
  )
  orbMarker.position.y = 0.76
  orbMarker.userData.objectId = 'artifact-orb'
  orbGroup.add(orbMarker)
  clickable.push(orb, orbMarker)
  exhibits.add(orbGroup)

  const exhibitGroups = {
    'cucuteni-vase': vaseGroup,
    'museum-robot': robot,
    'artifact-orb': orbGroup,
  }
  Object.entries(exhibitGroups).forEach(([id, group]) => {
    group.traverse((child) => {
      if (!child.isMesh || child.material.opacity === 0) return
      const material = child.material
      if ('emissive' in material) {
        material.emissive.set(id === selectedObject ? 0x382415 : 0x000000)
        material.emissiveIntensity = id === selectedObject ? 0.22 : 0
      }
    })
  })

  if (includeRoom) scene.add(room)
  scene.add(exhibits)
  return { room, exhibits, clickable, robot, exhibitGroups }
}
