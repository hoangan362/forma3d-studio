import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Line, RoundedBox, useCursor } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import * as T from 'three'
import type { ProductPart, Vec3 } from '@forma3d/shared'
import { current, patch, useStudioStore as useStudio } from '../../store/studioStore'

function artwork(id: string) {
  if (!['front-label', 'sapphire-glass'].includes(id)) return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const c = canvas.getContext('2d')!
  c.textAlign = 'center'
  const watch = id === 'sapphire-glass'
  c.fillStyle = watch ? '#10151b' : '#fff'
  c.fillRect(0, 0, 1024, 1024)
  function print(text: string, font: string, y: number, color = '#211d19') {
    c.fillStyle = color; c.font = font; c.fillText(text, 512, y)
  }
  if (watch) {
    for (let i = 0; i < 60; i++) {
      c.save();
      c.translate(512, 512);
      c.rotate(i * Math.PI / 30);
      c.fillStyle = i % 5 ? '#79808a' : '#ff8030';
      c.fillRect(-4, -450, 8, i % 5 ? 18 : 45);
      c.restore()
    }
    print('10:09', 'bold 230px Arial', 580, 'white')
    print('T H Ứ   H A I    0 9', '44px Arial', 345, '#ff8030')
    print('8 420  bước', '48px Arial', 720, 'white')
  } else {
    c.strokeStyle = '#ac8a53';
    c.lineWidth = 5;
    c.strokeRect(48, 48, 928, 928)
    print('P  A  R  I  S', '38px Arial', 190)
    print('LUMIÈRE', '161px Georgia', 455)
    print('Nº 09', 'italic 90px Georgia', 596)
    print('E A U   D E   P A R F U M', '40px Arial', 810)
    print('100 ml', '35px Georgia', 883)
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map
}
function Part({ part: p, image }: { part: ProductPart; image: T.Texture | null }) {
  const s = useStudio()
  const label = useMemo(() => s.blueprint.id.startsWith('sample-') ? artwork(p.id) : null, [p.id, s.blueprint.id])
  useEffect(() => () => label?.dispose(), [label])
  const mat = { ...p.material, ...s.partOverrides[p.id] }
  const glass = mat.finish === 'glass', gloss = mat.finish === 'glossy'
  const photo = p.textureRole !== 'solid' ? image : null
  const rounded = useRef<T.Mesh>(null)
  // Extruded boxes use world-space UVs. Fit each label to the front face.
  useLayoutEffect(() => {
    const geometry = rounded.current?.geometry
    if (!geometry || (!label && !photo)) return
    const { position, uv } = geometry.attributes
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, position.getX(i) / p.scale[0] + .5, position.getY(i) / p.scale[1] + .5)
    }
    uv.needsUpdate = true
  }, [p, label, photo])
  const hovered = p.id === s.hoveredPartId
  const material = <meshPhysicalMaterial map={photo || label} color={photo || label && p.id === 'sapphire-glass' ? 'white' : mat.color}
    wireframe={s.wireframe} transparent={glass || mat.opacity < 1} opacity={mat.opacity} depthWrite={mat.opacity === 1}
    transmission={glass ? .72 : 0} ior={1.48} thickness={glass ? .5 : 0} clearcoat={glass ? 1 : gloss ? .9 : 0} clearcoatRoughness={gloss ? .08 : 0}
    roughness={glass ? Math.min(.15, mat.roughness) : ['matte', 'leather', 'fabric'].includes(mat.finish) ? Math.max(.58, mat.roughness) : mat.roughness}
    metalness={mat.finish === 'metallic' ? Math.max(.85, mat.metalness) : mat.metalness}
    emissive="#ffb557" emissiveIntensity={hovered ? .1 : s.selectedPartId === p.id ? .035 : 0} />
  const arch = p.id === 'headband-arch'
  const geom = {
    cylinder: <cylinderGeometry args={[.5, .5, 1, 80]} />,
    sphere: <sphereGeometry args={[.5, 48, 32]} />,
    cone: <coneGeometry args={[.5, 1, 64]} />,
    capsule: <capsuleGeometry args={[.25, .5, 12, 32]} />,
    torus: <torusGeometry args={[1, p.id.includes('cushion') ? .26 : .085, 24, 100, arch ? Math.PI : Math.PI * 2]} />,
    reliefPlane: <boxGeometry args={[1, 1, 1]} />,
    roundedBox: null
  }[p.geometryType]
  return <group name={p.name} position={p.position} rotation={p.rotation}
    onPointerOver={e => { e.stopPropagation(); patch({ hoveredPartId: p.id }) }}
    onPointerOut={() => { if (current().hoveredPartId === p.id) patch({ hoveredPartId: null }) }}
    onClick={e => { e.stopPropagation(); if (e.delta < 5) s.selectPart(p.id) }}>
    {geom ? <mesh scale={p.scale}>{geom}{material}</mesh> : <RoundedBox ref={rounded} args={p.scale} radius={Math.min(...p.scale) * .13} smoothness={5}>
      {material}
    </RoundedBox>}
  </group>
}
export function ProceduralProductAssembly({ exportGroupRef }: { exportGroupRef: RefObject<T.Group | null> }) {
  const { blueprint, uploadedImageUrl, hoveredPartId, explodeProgress } = useStudio()
  const [image, setImage] = useState<T.Texture | null>(null)
  useCursor(!!hoveredPartId)
  useEffect(() => {
    setImage(null)
    if (!uploadedImageUrl) return
    let alive = true
    const texture = new T.TextureLoader().load(uploadedImageUrl, t => { t.colorSpace = T.SRGBColorSpace; if (alive) setImage(t) }, undefined, () => {
      if (alive) patch({ errorBanner: 'Không tải được ảnh bề mặt. Đang dùng màu gốc.' })
    })
    return () => { alive = false; texture.dispose() }
  }, [uploadedImageUrl])
  const direction = useRef(1)
  useFrame((_, dt) => {
    const s = current()
    if (s.isExplodeAnimating) {
      if (s.explodeProgress >= 1) direction.current = -1
      if (s.explodeProgress <= 0) direction.current = 1
      patch({ explodeProgress: T.MathUtils.clamp(s.explodeProgress + direction.current * dt * .38, 0, 1) })
    }
    exportGroupRef.current?.children.forEach((child, i) => {
      const p = blueprint.parts[i]
      if (p) for (let j = 0; j < 3; j++)child.position.setComponent(j, T.MathUtils.damp(child.position.getComponent(j), p.position[j] + p.explodeVector[j] * s.explodeProgress, 13, dt))
    })
  })
  return <><group ref={exportGroupRef}>
    {blueprint.parts.map(p => <Part key={p.id} part={p} image={image} />)}
  </group>
    {explodeProgress > .04 && blueprint.parts.map(p => <Line key={p.id} points={[p.position, p.position.map((x, i) => x + p.explodeVector[i] * explodeProgress) as Vec3]} dashed dashSize={.04} gapSize={.035} color="#e7bc85" transparent opacity={.55} />)}</>
}
