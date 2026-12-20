import { useFrame } from '@react-three/fiber'
import { X } from 'lucide-react'
import { useMemo } from 'react'
import { Vector3 } from 'three'
import { pinPosition, useStudioStore as useStudio } from '../../store/studioStore'
import { getVisibleProceduralParts } from './ProceduralProductAssembly'

const categories = {
  material: 'Chất liệu',
  dimension: 'Kích thước',
  craftsmanship: 'Gia công',
  feature: 'Tính năng',
} as const

const pinDomMap = new Map<string, HTMLElement>()
let measureDomEl: HTMLElement | null = null

export function HotspotProjector() {
  const vec = useMemo(() => new Vector3(), [])

  useFrame(({ camera, size }) => {
    const s = useStudio.getState()
    if (!s.blueprint) return
    const progress = s.renderSource === 'glb' ? 0 : s.explodeProgress

    if (s.showHotspots) {
      for (const h of s.blueprint.hotspots) {
        const el = pinDomMap.get(h.id)
        if (!el) continue
        const pos = pinPosition(s.blueprint, h.id, progress)
        if (!pos) continue
        vec.set(pos[0], pos[1], pos[2]).project(camera)
        const visible = vec.z >= -1 && vec.z <= 1
        if (!visible) {
          el.style.opacity = '0'
          el.style.pointerEvents = 'none'
          continue
        }
        const x = (vec.x * 0.5 + 0.5) * size.width
        const y = (-vec.y * 0.5 + 0.5) * size.height
        el.style.opacity = '1'
        el.style.pointerEvents = 'auto'
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`
      }
    }

    if (s.showDimensions && measureDomEl) {
      const { width, height, depth } = s.blueprint.dimensionsCm
      const scale = 2.2 / Math.max(width, height, depth)
      const visibleParts = getVisibleProceduralParts(s.blueprint)
      const floor =
        s.renderSource === 'glb' || !visibleParts.length
          ? -1.1
          : Math.min(
              ...visibleParts.map(
                (p) =>
                  p.position[1] +
                  p.explodeVector[1] * progress -
                  Math.max(p.scale[1], p.geometryType === 'torus' ? p.scale[2] : 0) * 0.5,
              ),
            )
      vec.set(0, floor + height * scale + 0.14, 0).project(camera)
      const x = (vec.x * 0.5 + 0.5) * size.width
      const y = (-vec.y * 0.5 + 0.5) * size.height
      measureDomEl.style.opacity = vec.z >= -1 && vec.z <= 1 ? '1' : '0'
      measureDomEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`
    }
  })

  return null
}

export function HotspotOverlay() {
  const s = useStudio()
  if (!s.blueprint) return null
  const { width, height, depth } = s.blueprint.dimensionsCm

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {s.showDimensions && (
        <div
          ref={(el) => {
            measureDomEl = el
          }}
          style={{ position: 'absolute', left: 0, top: 0, opacity: 0 }}
        >
          <code className="measure">
            Rộng × Cao × Sâu • {width} × {height} × {depth} cm
          </code>
        </div>
      )}

      {s.showHotspots &&
        s.blueprint.hotspots.map((h, i) => {
          const active = s.activeHotspotId === h.id
          return (
            <div
              key={h.id}
              ref={(el) => {
                if (el) pinDomMap.set(h.id, el)
                else pinDomMap.delete(h.id)
              }}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                zIndex: active ? 25 : 15,
                opacity: 0,
              }}
            >
              <button
                type="button"
                className="pin"
                title={h.title}
                aria-pressed={active}
                onClick={(e) => {
                  e.stopPropagation()
                  s.selectHotspot(active ? null : h.id)
                }}
              >
                {i + 1}
              </button>
              {active && (
                <article
                  className="glass spec"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="row">
                    <small>{categories[h.category]}</small>
                    <button
                      type="button"
                      title="Đóng chú thích"
                      onClick={() => s.selectHotspot(null)}
                    >
                      <X />
                    </button>
                  </div>
                  <h3>{h.title}</h3>
                  <code>{h.specValue}</code>
                  <p>{h.description}</p>
                </article>
              )}
            </div>
          )
        })}
    </div>
  )
}
