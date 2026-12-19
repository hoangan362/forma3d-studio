import { Component, Suspense, useMemo, type ReactNode } from 'react'
import { Html, useGLTF } from '@react-three/drei'
import { Box3, Vector3, Mesh } from 'three'
import { patch, useStudioStore } from '../../store/studioStore'
class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() {
    patch({ renderSource: 'procedural', errorBanner: 'Không mở được tệp GLB. Đã chuyển về mô hình dựng sẵn.' })
  }
  render() { return this.state.failed ? null : this.props.children }
}
function Model({ url }: { url: string }) {
  const { scene } = useGLTF(url)
  const wireframe = useStudioStore(s => s.wireframe)
  const model = useMemo(() => {
    const copy = scene.clone(true)
    const box = new Box3().setFromObject(copy)
    const dims = box.getSize(new Vector3())
    const scale = 2.2 / Math.max(dims.x, dims.y, dims.z)
    if (!Number.isFinite(scale)) throw Error()
    copy.position.sub(box.getCenter(new Vector3())).multiplyScalar(scale)
    copy.scale.multiplyScalar(scale)
    copy.traverse(obj => {
      if (obj instanceof Mesh) {
        const clone = (m: import('three').Material) => Object.assign(m.clone(), { wireframe })
        obj.material = Array.isArray(obj.material) ? obj.material.map(clone) : clone(obj.material)
      }
    })
    return copy
  }, [scene, wireframe])
  return <primitive object={model} />
}
export function GlbProductLoader({ url }: { url: string }) {
  return <Boundary key={url}>
    <Suspense fallback={<Html center><code className="measure">Đang tải mô hình…</code></Html>}>
      <Model url={url} />
    </Suspense>
  </Boundary>
}
