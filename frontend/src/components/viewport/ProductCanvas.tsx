import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Group } from 'three'
import { current, patch, useStudioStore } from '../../store/studioStore'
import { sceneActions } from './sceneActions'
import { StudioEnvironment } from './StudioEnvironment'
import { GlbProductLoader } from './GlbProductLoader'
import { ProceduralProductAssembly } from './ProceduralProductAssembly'
import { CameraRig } from './CameraRig'
import { HotspotOverlay, HotspotProjector } from './HotspotPins'

function download(blob: Blob, ext: string) {
  const a = document.createElement('a')
  const name = current().blueprint?.productName || 'studio'
  const slug = name.normalize('NFD').toLowerCase().replace(/đ/g, 'd').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  a.href = URL.createObjectURL(blob)
  a.download = 'forma3d-' + slug + '.' + ext
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
function Scene() {
  const ref = useRef<Group>(null)
  const { gl, scene, camera } = useThree()
  const blueprint = useStudioStore(s => s.blueprint)
  const source = useStudioStore(s => s.renderSource === 'glb' ? s.glbUrl : null)
  useEffect(() => {
    sceneActions.capturePng = () => {
      gl.render(scene, camera)
      gl.domElement.toBlob(blob => blob ? download(blob, 'png') : patch({ errorBanner: 'Không chụp được ảnh' }))
    }
    sceneActions.exportGlb = async () => {
      try {
        const group = ref.current
        if (!group?.children.length) throw Error()
        group.updateMatrixWorld(true)
        const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js')
        const data = await new GLTFExporter().parseAsync(group, { binary: true })
        download(new Blob([data as ArrayBuffer], { type: 'model/gltf-binary' }), 'glb')
      } catch {
        patch({ errorBanner: 'Chưa thể xuất mô hình. Hãy đợi mô hình tải xong rồi thử lại.' })
      }
    }
    return () => { delete sceneActions.capturePng; delete sceneActions.exportGlb }
  }, [gl, scene, camera])
  return <><StudioEnvironment />{source ? <group ref={ref}><GlbProductLoader url={source} /></group> : blueprint ? <ProceduralProductAssembly exportGroupRef={ref} /> : null}{blueprint && <HotspotProjector />}<CameraRig /></>
}
export function ProductCanvas() {
  return <>
    <Canvas camera={{ position: [2.38, 1.3, 4.94], fov: 40, near: .03, far: 100 }} dpr={[1, 1.75]} gl={{ antialias: true }} onPointerMissed={() => current().selectHotspot(null)} fallback={<p>Trình duyệt cần hỗ trợ WebGL để xem mô hình.</p>}>
      <Scene />
    </Canvas>
    <HotspotOverlay />
  </>
}
