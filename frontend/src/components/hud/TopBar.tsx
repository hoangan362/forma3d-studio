import { Box, Camera, Download, Sparkles, Upload } from 'lucide-react'
import { patch, useStudioStore } from '../../store/studioStore'
import { sceneActions } from '../viewport/sceneActions'

export function TopBar() {
  const s = useStudioStore()
  return <header className="glass">
    <button type="button" className="logo-btn" title="Về trang chủ danh mục sản phẩm" onClick={() => s.clearProduct()}>
      <strong className="logo"><Box />Forma3D <span>Studio</span></strong>
    </button>
    <div className="product">
      <h3>{s.blueprint?.productName ?? 'Mô phỏng 3D Sản Phẩm TMĐT'}</h3>
      <small>{s.blueprint?.brandStyle ?? 'Chọn sản phẩm mẫu bên dưới hoặc tải 1–4 ảnh của bạn'}</small>
    </div>
    {s.glbUrl && <div className="segment">
      {(['procedural', 'glb'] as const).map(source => <button key={source} aria-pressed={s.renderSource === source} onClick={() => {
        s.selectHotspot(null)
        patch({ renderSource: source, isExplodeAnimating: false })
      }}>
        {source === 'glb' ? 'GLB' : 'Dựng hình'}
      </button>)}
    </div>}
    <button title="Tinh chỉnh AI & Cài đặt" aria-label="Tinh chỉnh AI" aria-pressed={s.traceDrawerOpen} onClick={() => patch({ traceDrawerOpen: !s.traceDrawerOpen })}>
      <Sparkles />
    </button>
    <button title="Chụp PNG" disabled={!s.blueprint && !s.glbUrl} onClick={() => sceneActions.capturePng?.()}>
      <Camera />
      <span>Chụp PNG</span>
    </button>
    <button title="Xuất .GLB" disabled={!s.blueprint && !s.glbUrl} onClick={() => sceneActions.exportGlb?.()}>
      <Download />
      <span>Xuất .GLB</span>
    </button>
    <button className="primary" title="Tải ảnh sản phẩm" disabled={s.isProcessing || s.isRefining} onClick={() => patch({ uploadModalOpen: true })}>
      <Upload />
      <span>Tải ảnh sản phẩm</span>
    </button>
  </header>
}
