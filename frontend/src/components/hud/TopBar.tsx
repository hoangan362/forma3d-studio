import { Box, Camera, Download, Settings2, Upload, Activity } from 'lucide-react'
import { patch, useStudioStore } from '../../store/studioStore'
import { sceneActions } from '../viewport/sceneActions'

export function TopBar() {
  const s = useStudioStore()
  const health = s.health
  const status = (ok?: boolean) => ok ? 'sẵn sàng' : ok === false ? 'không khả dụng' : 'chưa kết nối'
  return <header className="glass">
    <strong className="logo"><Box />Forma3D <span>Studio</span></strong>
    <div className="product">
      <h3>{s.blueprint.productName}</h3>
      <small>{s.blueprint.brandStyle}</small>
    </div>
    {s.glbUrl && <div className="segment">
      {(['procedural', 'glb'] as const).map(source => <button key={source} aria-pressed={s.renderSource === source} onClick={() => {
        s.selectHotspot(null);
        patch({ renderSource: source, isExplodeAnimating: false })
      }}>
        {source === 'glb' ? 'GLB' : 'Dựng hình'}
      </button>)}
    </div>}
    <button className="health" title={'Codex ' + status(health?.codexAvailable) + ' • DeepSeek Harness ' + status(health?.dshAvailable)} aria-label="Nhật ký AI" aria-pressed={s.traceDrawerOpen} onClick={() => patch({ traceDrawerOpen: !s.traceDrawerOpen })}>
      <Activity />
      <span><i data-on={health?.codexAvailable} />Codex</span>
      <span><i data-on={health?.dshAvailable} />DeepSeek</span>
    </button>
    <button title="Chụp PNG" onClick={() => sceneActions.capturePng?.()}>
      <Camera />
      <span>Chụp PNG</span>
    </button>
    <button title="Xuất .GLB" onClick={() => sceneActions.exportGlb?.()}>
      <Download />
      <span>Xuất .GLB</span>
    </button>
    <button title="Cài đặt API" onClick={() => patch({ settingsModalOpen: true })}><Settings2 /></button>
    <button className="primary" title="Tải ảnh sản phẩm" disabled={s.isProcessing || s.isRefining} onClick={() => patch({ uploadModalOpen: true })}>
      <Upload />
      <span>Tải ảnh sản phẩm</span>
    </button>
  </header>
}
