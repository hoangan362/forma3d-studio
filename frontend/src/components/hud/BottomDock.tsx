import { Boxes, Layers3, MapPin, Orbit, Headphones, Watch, Amphora, Keyboard, Footprints, ShoppingBag } from 'lucide-react'
import { patch, useStudioStore } from '../../store/studioStore'

function categoryIcon(cat: string) {
  if (cat === 'audio') return Headphones
  if (cat === 'watch') return Watch
  if (cat === 'electronics') return Keyboard
  if (cat === 'footwear') return Footprints
  if (cat === 'bag') return ShoppingBag
  return Amphora
}

export function BottomDock() {
  const s = useStudioStore()
  return <footer className="glass">
    {s.sampleDrawerOpen && <div className="glass samples list">
      {s.samples.map(b => {
        const Icon = categoryIcon(b.category)
        return <button key={b.id} aria-pressed={s.blueprint?.id === b.id} onClick={() => s.selectSample(b.id)}>
          <Icon />
          {b.productName}
        </button>
      })}
    </div>}
    <button title="Sản phẩm mẫu" disabled={s.isProcessing || s.isRefining} aria-pressed={s.sampleDrawerOpen} onClick={() => patch({ sampleDrawerOpen: !s.sampleDrawerOpen })}>
      <Boxes />
      <span>Sản phẩm mẫu</span>
    </button>
    <div className="angles">
      {(['hero', 'front', 'side', 'top', 'back'] as const).map((k, i) => <button key={k} aria-pressed={s.cameraPreset === k && !s.autoRotate} onClick={() => s.setCameraPreset(k)}>
        {['3/4', 'Trước', 'Bên', 'Trên', 'Sau'][i]}
      </button>)}
    </div>
    <button title="Tự xoay" aria-pressed={s.autoRotate} onClick={() => patch({ autoRotate: !s.autoRotate })}>
      <Orbit />
    </button>
    <button title="Tách lớp" disabled={!s.blueprint || s.renderSource === 'glb'} aria-pressed={s.explodeProgress > 0} onClick={() => s.setExplodeProgress(s.explodeProgress > 0 ? 0 : 1)}>
      <Layers3 />
      <span>Tách lớp</span>
    </button>
    <button title="Chú thích" disabled={!s.blueprint} aria-pressed={s.showHotspots} onClick={() => { s.selectHotspot(null); patch({ showHotspots: !s.showHotspots }) }}>
      <MapPin />
      <span>Chú thích</span>
    </button>
  </footer>
}
