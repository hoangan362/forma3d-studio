import { Check, ChevronRight, Layers3, Pause, Play, RotateCcw, SlidersHorizontal } from 'lucide-react'
import type { MaterialFinish } from '@forma3d/shared'
import { patch, useStudioStore } from '../../store/studioStore'
import { getVisibleProceduralParts } from '../viewport/ProceduralProductAssembly'
const finishes: Record<MaterialFinish, string> = {
  matte: 'Lì',
  satin: 'Bán bóng',
  glossy: 'Bóng',
  metallic: 'Kim loại',
  glass: 'Thủy tinh',
  leather: 'Da',
  fabric: 'Vải'
}
const lights = {
  'studio-bright': 'Studio sáng',
  'luxury-dark': 'Tối sang trọng',
  'warm-editorial': 'Ánh sáng ấm',
  'daylight-loft': 'Ánh sáng tự nhiên'
}
const panels = { materials: 'Chất liệu', structure: 'Cấu tạo', studio: 'Studio' }
const keys = <T extends object>(o: T) => Object.keys(o) as (keyof T)[]
function Slider({ label, v, change }: { label: string; v: number; change: (n: number) => void }) {
  return <label className="slider">
    <span className="row">{label}<code>{Math.round(v * 100)}%</code></span>
    <input type="range" value={v} min={0} max={1} step={.01} style={{ background: 'linear-gradient(90deg,#f59e0b ' + v * 100 + '%,#404146 ' + v * 100 + '%)' }} onChange={e => change(+e.target.value)} />
  </label>
}
export function InspectorPanel() {
  const s = useStudioStore()
  if (!s.blueprint) return null
  if (!s.inspectorOpen) return <button className="glass reopen" title="Mở bảng tùy chỉnh" onClick={() => patch({ inspectorOpen: true })}>
    <SlidersHorizontal />
  </button>
  const { colorVariants, hotspots } = s.blueprint
  const parts = getVisibleProceduralParts(s.blueprint)
  const part = parts.find(p => p.id === s.selectedPartId) ?? parts[0]
  const m = { ...part.material, ...s.partOverrides[part.id] }
  const tab = s.activeInspectorTab
  const options = { autoRotate: 'Tự xoay', showHotspots: 'Chú thích', showDimensions: 'Kích thước', wireframe: 'Khung lưới' }
  return <aside className="glass inspector w-80">
    <div className="row">
      <h2><SlidersHorizontal />Tùy chỉnh</h2>
      <button title="Thu gọn" onClick={() => patch({ inspectorOpen: false })}><ChevronRight /></button>
    </div>
    <nav className="segment">
      {keys(panels).map(k => <button key={k} aria-pressed={tab === k} onClick={() => patch({ activeInspectorTab: k })}>
        {panels[k]}
      </button>)}
    </nav>
    {tab !== 'studio' && s.renderSource === 'glb' ? <section>
      <p>Chuyển sang mô hình dựng hình để chỉnh từng bộ phận.</p>
      <button onClick={() => patch({ renderSource: 'procedural' })}>Chỉnh mô hình</button>
    </section> : <>
      {tab === 'materials' && <>
        <section>
          <div className="row">
            <h3>Phối màu</h3>
            <button title="Khôi phục chất liệu" onClick={s.resetMaterials}><RotateCcw /></button>
          </div>
          <div className="swatches">
            {colorVariants.map(v => <button title={v.name} aria-pressed={v.id === s.activeVariantId} key={v.id} style={{ backgroundColor: v.swatchHex }} onClick={() => s.applyColorVariant(v.id)}>
              {v.id === s.activeVariantId && <Check />}
            </button>)}
          </div>
          <p>{colorVariants.find(v => v.id === s.activeVariantId)?.name ?? 'Màu tùy chỉnh'}</p>
        </section>
        <section>
          <h3>Bộ phận</h3>
          <select aria-label="Chọn bộ phận" value={part.id} onChange={e => s.selectPart(e.target.value)}>
            {parts.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <label className="row">Màu bề mặt
            <span className="color">
              <code>{m.color.toUpperCase()}</code>
              <input type="color" value={m.color} onChange={e => s.updatePartMaterial(part.id, { color: e.target.value })} />
            </span>
          </label>
          <div className="finishes">
            {keys(finishes).map(k => <button key={k} aria-pressed={m.finish === k} onClick={() => s.updatePartMaterial(part.id, { finish: k })}>
              {finishes[k]}
            </button>)}
          </div>
          {(['metalness', 'roughness', 'opacity'] as const).map(k => <Slider key={k} label={{ metalness: 'Độ kim loại', roughness: 'Độ nhám', opacity: 'Độ đục' }[k]} v={m[k]} change={v => s.updatePartMaterial(part.id, { [k]: k === 'opacity' ? Math.max(.05, v) : v })} />)}
        </section></>}
      {tab === 'structure' && <>
        <section>
          <div className="row">
            <h3><Layers3 />Tách lớp</h3>
            <div className="actions">
              <button title={s.isExplodeAnimating ? 'Tạm dừng' : 'Phát'} onClick={s.toggleExplodeAnimation}>
                {s.isExplodeAnimating ? <Pause /> : <Play />}
              </button>
              <button title="Lắp lại" onClick={() => s.setExplodeProgress(0)}><RotateCcw /></button>
            </div>
          </div>
          <Slider label="Khoảng cách" v={s.explodeProgress} change={s.setExplodeProgress} />
        </section>
        <section className="list">
          <h3>Bộ phận ({parts.length})</h3>
          {parts.map(p => <button key={p.id} aria-pressed={p.id === s.selectedPartId} onClick={() => s.selectPart(p.id)}>
            <i style={{ background: s.partOverrides[p.id]?.color ?? p.material.color }} />
            {p.name}
          </button>)}
        </section>
        <section className="list">
          <h3>Chú thích</h3>
          {hotspots.map((h, i) => <button key={h.id} onClick={() => { s.selectHotspot(h.id); if (innerWidth < 901) patch({ inspectorOpen: false }) }}>
            <code>{i + 1}</code>
            {h.title}
          </button>)}
        </section></>}
      {tab === 'studio' && <>
        <section className="list">
          <h3>Ánh sáng</h3>
          {keys(lights).map((k, i) => <button key={k} aria-pressed={s.lightingPreset === k} onClick={() => patch({ lightingPreset: k })}>
            <b style={{ background: 'radial-gradient(at 30% 20%,' + ['white', '#8290a0', '#ffd397', '#cff2ff'][i] + ',#15161a)' }} />
            {lights[k]}
          </button>)}
        </section>
        <section>
          <h3>Phông nền</h3>
          <div className="segment">
            {(['pedestal', 'cyclorama', 'grid'] as const).map((k, i) => <button key={k} aria-pressed={s.backdropStyle === k} onClick={() => patch({ backdropStyle: k })}>
              {['Bục tròn', 'Vô cực', 'Lưới'][i]}
            </button>)}
          </div>
        </section>
        <section>
          {keys(options).map(k => <button key={k} className="row toggle" role="switch" aria-checked={s[k]} onClick={() => { if (k === 'showHotspots') s.selectHotspot(null); patch({ [k]: !s[k] }) }}>
            {options[k]}
            <b />
          </button>)}
        </section></>}
    </>}
  </aside>
}
