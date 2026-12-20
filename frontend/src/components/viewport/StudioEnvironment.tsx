import { ContactShadows, Edges, Environment, Grid, Lightformer } from '@react-three/drei'
import { useStudioStore as useStudio } from '../../store/studioStore'
import { getVisibleProceduralParts } from './ProceduralProductAssembly'
const presets = {
  'studio-bright': ['#646971', '#ffffff', '#dbeaff', 2.4, 1.5, 1],
  'luxury-dark': ['#0b0c10', '#ffe4c7', '#adccff', 1, 3, .22],
  'warm-editorial': ['#151312', '#ffd9ad', '#fff3de', 1.7, 2, .52],
  'daylight-loft': ['#889ba7', '#eefaff', '#fff3dd', 2, 1.2, 1.4]
} as const
export function StudioEnvironment() {
  const { lightingPreset, backdropStyle, blueprint, showDimensions, explodeProgress, renderSource } = useStudio()
  const [bg, key, rim, a, b, c] = presets[lightingPreset]
  const progress = renderSource === 'glb' ? 0 : explodeProgress
  const visibleParts = blueprint ? getVisibleProceduralParts(blueprint) : []
  const floor = renderSource === 'glb' || !visibleParts.length ? -1.1 : Math.min(...visibleParts.map(p => p.position[1] + p.explodeVector[1] * progress - Math.max(p.scale[1], p.geometryType === 'torus' ? p.scale[2] : 0) * .5))
  const dims = blueprint?.dimensionsCm
  const size = dims ? 2.2 / Math.max(dims.width, dims.height, dims.depth) : 1
  return <>
    <color attach="background" args={[bg]} />
    <fog attach="fog" args={[bg, 6, 16]} />
    <ambientLight intensity={c} />
    <directionalLight position={[4, 5, 4]} color={key} intensity={a} />
    <directionalLight position={[-3, 4, -4]} color={rim} intensity={b} />
    <Environment key={lightingPreset} resolution={256} frames={1}>
      <Lightformer position={[-4, 1, 1]} rotation-y={Math.PI / 2} scale={[2, 7, 1]} color={key} intensity={a * 4} />
      <Lightformer position={[4, 1, -2]} rotation-y={-Math.PI / 2} scale={[1, 6, 1]} color={rim} intensity={b * 5} />
      <Lightformer position={[0, 5, 0]} rotation-x={Math.PI / 2} scale={[6, 5, 1]} intensity={3} />
      <Lightformer position={[0, 1, 5]} scale={[4, 3, 1]} intensity={c} />
    </Environment>
    <group position-y={floor}>
      <ContactShadows position-y={.005} scale={6} blur={2} far={3} opacity={.85} resolution={256} />
      {backdropStyle === 'pedestal' ? <>
        <mesh position-y={-.11}>
          <cylinderGeometry args={[1.69, 1.72, .22, 128]} />
          <meshStandardMaterial color="#353537" metalness={.64} roughness={.36} />
        </mesh>
        <mesh position-y={-.055}>
          <cylinderGeometry args={[1.704, 1.705, .009, 128]} />
          <meshStandardMaterial color="#c29a61" metalness={.84} roughness={.26} />
        </mesh>
        <mesh position-y={-.25}>
          <cylinderGeometry args={[1.64, 1.64, .07, 128]} />
          <meshStandardMaterial color="#111216" />
        </mesh>
      </> : backdropStyle === 'grid' ? <Grid args={[30, 30]} cellSize={.2} sectionSize={1} sectionColor="#928775" cellColor="#505054" fadeDistance={11} /> : <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color={bg} roughness={.32} metalness={.25} />
      </mesh>}
      {showDimensions && dims && <mesh position-y={dims.height * size / 2}>
        <boxGeometry args={[dims.width * size, dims.height * size, dims.depth * size]} />
        <meshBasicMaterial visible={false} />
        <Edges color="#f59e0b" />
      </mesh>}
    </group></>
}
