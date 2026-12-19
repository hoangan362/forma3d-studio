import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, useState, type ComponentRef } from 'react'
import { PerspectiveCamera, Vector3 } from 'three'
import { useStudioStore as useStudio } from '../../store/studioStore'

const angles = { hero: [.48, .22, 1], front: [0, 0, 1], side: [1, 0, 0], top: [0, 1, .001], back: [0, 0, -1] }
export function CameraRig() {
  const { cameraPreset, cameraResetNonce, cameraFocusTarget, activeHotspotId, autoRotate, inspectorOpen, traceDrawerOpen, blueprint, explodeProgress, renderSource } = useStudio()
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const [moving, setMoving] = useState(true)
  const { camera, size } = useThree()
  const exploded = explodeProgress > .04 && renderSource === 'procedural'
  useEffect(() => {
    const cam = camera as PerspectiveCamera
    const offset = size.width > 900 ? ((inspectorOpen ? 168 : 0) - (traceDrawerOpen ? 195 : 0)) : 0
    cam.setViewOffset(size.width, size.height, offset, 0, size.width, size.height)
    setMoving(true)
  }, [camera, size, inspectorOpen, traceDrawerOpen, cameraPreset, cameraResetNonce, activeHotspotId, exploded, renderSource])
  const target = new Vector3(...(cameraFocusTarget ?? [0, renderSource === 'procedural' ? (blueprint.category === 'bottle' ? exploded ? .75 : .23 : blueprint.category === 'audio' ? .22 : 0) : 0, 0]))
  const distance = cameraFocusTarget ? 3.2 : Math.min(9, Math.max(blueprint.category === 'watch' ? 7 : 5.55, 4.2 * size.height / size.width) + (exploded ? 2.9 : 0))
  const end = new Vector3(...angles[cameraPreset]).normalize().multiplyScalar(distance).add(target)
  useFrame((_, dt) => {
    if (!moving || !controls.current) return
    const t = 1 - Math.exp(-7 * dt)
    camera.position.lerp(end, t)
    controls.current.target.lerp(target, t)
    camera.lookAt(controls.current.target)
    if (camera.position.distanceTo(end) < .006 && controls.current.target.distanceTo(target) < .006) setMoving(false)
  })
  return <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={.08} minDistance={1.6} maxDistance={9} autoRotate={autoRotate && !activeHotspotId && !moving} autoRotateSpeed={1.2} onStart={() => setMoving(false)} />
}
