import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { PerspectiveCamera, Vector3 } from 'three'
import type { ProductPart } from '@forma3d/shared'
import { useStudioStore as useStudio } from '../../store/studioStore'
import { getVisibleProceduralParts } from './ProceduralProductAssembly'

const angles = { hero: [.48, .2, 1], front: [0, 0, 1], side: [1, 0, 0], top: [0, 1, .001], back: [0, 0, -1] }

function computeBounds(parts: ProductPart[], progress: number) {
  if (!parts.length) {
    return { centerY: 0, width: 2.2, height: 2.2, depth: 2.2 }
  }
  let minX = Infinity, maxX = -Infinity
  let minY = Infinity, maxY = -Infinity
  let minZ = Infinity, maxZ = -Infinity

  for (const p of parts) {
    const cx = p.position[0] + p.explodeVector[0] * progress
    const cy = p.position[1] + p.explodeVector[1] * progress
    const cz = p.position[2] + p.explodeVector[2] * progress
    // Conservative half-extents accounting for possible rotations (e.g. rotated torus/cylinder)
    const rotated = p.rotation.some(r => Math.abs(r) > 0.05)
    const maxDim = Math.max(p.scale[0], p.scale[1], p.scale[2])
    const hx = (rotated ? maxDim : p.scale[0]) * 0.5
    const hy = (rotated ? Math.max(p.scale[1], p.geometryType === 'torus' ? p.scale[2] : p.scale[1]) : p.scale[1]) * 0.5
    const hz = (rotated ? maxDim : p.scale[2]) * 0.5

    minX = Math.min(minX, cx - hx)
    maxX = Math.max(maxX, cx + hx)
    minY = Math.min(minY, cy - hy)
    maxY = Math.max(maxY, cy + hy)
    minZ = Math.min(minZ, cz - hz)
    maxZ = Math.max(maxZ, cz + hz)
  }

  // Include studio pedestal top margin below minY so the bottom edge never clips behind BottomDock
  const paddedMinY = minY - 0.28
  const paddedMaxY = maxY + 0.14
  return {
    centerY: (paddedMinY + paddedMaxY) * 0.5,
    width: Math.max(1.2, maxX - minX),
    height: Math.max(1.4, paddedMaxY - paddedMinY),
    depth: Math.max(1.2, maxZ - minZ),
  }
}

export function CameraRig() {
  const { cameraPreset, cameraResetNonce, cameraFocusTarget, activeHotspotId, autoRotate, inspectorOpen, traceDrawerOpen, blueprint, explodeProgress, renderSource } = useStudio()
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const [moving, setMoving] = useState(true)
  const { camera, size } = useThree()
  const exploded = explodeProgress > .04 && renderSource === 'procedural'

  const bounds = useMemo(() => {
    if (renderSource === 'glb' || !blueprint) {
      return { centerY: -0.05, width: 2.2, height: 2.5, depth: 2.2 }
    }
    const visibleParts = getVisibleProceduralParts(blueprint)
    return computeBounds(visibleParts, exploded ? Math.max(explodeProgress, 0.85) : 0)
  }, [blueprint, exploded, explodeProgress, renderSource])

  useEffect(() => {
    const cam = camera as PerspectiveCamera
    const offsetX = size.width > 900 ? ((inspectorOpen ? 168 : 0) - (traceDrawerOpen ? 195 : 0)) : 0
    cam.setViewOffset(size.width, size.height, offsetX, 0, size.width, size.height)
    setMoving(true)
  }, [camera, size, inspectorOpen, traceDrawerOpen, cameraPreset, cameraResetNonce, activeHotspotId, exploded, renderSource, blueprint?.id])

  const cam = camera as PerspectiveCamera
  const vFovRad = ((cam.fov || 40) * Math.PI) / 180
  // Reserve vertical space for TopBar + BottomDock (~26% total padding)
  const usableHeightRatio = 0.68
  const effectiveWidthPx = Math.max(360, size.width - (size.width > 900 ? (inspectorOpen ? 336 : 0) + (traceDrawerOpen ? 390 : 0) : 0))
  const effectiveAspect = effectiveWidthPx / Math.max(320, size.height)
  const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * effectiveAspect)

  const horizontalSpan = Math.max(bounds.width, bounds.depth)
  const distV = (bounds.height * 0.5) / (Math.tan(vFovRad / 2) * usableHeightRatio)
  const distH = (horizontalSpan * 0.5) / (Math.tan(hFovRad / 2) * 0.72)
  const fitDistance = Math.min(13.5, Math.max(4.6, distV, distH) + bounds.depth * 0.35)

  const target = new Vector3(...(cameraFocusTarget ?? [0, bounds.centerY, 0]))
  const distance = cameraFocusTarget ? 3.2 : fitDistance
  const end = new Vector3(...angles[cameraPreset]).normalize().multiplyScalar(distance).add(target)

  useFrame((_, dt) => {
    if (!moving || !controls.current) return
    const t = 1 - Math.exp(-7 * dt)
    camera.position.lerp(end, t)
    controls.current.target.lerp(target, t)
    camera.lookAt(controls.current.target)
    if (camera.position.distanceTo(end) < .006 && controls.current.target.distanceTo(target) < .006) setMoving(false)
  })
  return <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={.08} minDistance={1.6} maxDistance={14} autoRotate={autoRotate && !activeHotspotId && !moving} autoRotateSpeed={1.2} onStart={() => setMoving(false)} />
}
