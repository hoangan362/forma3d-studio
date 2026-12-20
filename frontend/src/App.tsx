import { useEffect } from 'react'
import { Footprints, Headphones, Info, Keyboard, LoaderCircle, ShoppingBag, Sparkles, Upload, Watch, X } from 'lucide-react'
import { fetchHealth, fetchSamples } from './api/client'
import { patch, current, useStudioStore } from './store/studioStore'
import { ProductCanvas } from './components/viewport/ProductCanvas'
import { TopBar } from './components/hud/TopBar'
import { InspectorPanel } from './components/hud/InspectorPanel'
import { BottomDock } from './components/hud/BottomDock'
import { AgentTraceDrawer } from './components/hud/AgentTraceDrawer'
import { SettingsModal } from './components/hud/SettingsModal'
import { UploadModal } from './components/hud/UploadModal'

const categoryMeta: Record<string, { label: string; Icon: typeof Keyboard }> = {
  electronics: { label: 'Bàn phím cơ', Icon: Keyboard },
  footwear: { label: 'Giày thể thao', Icon: Footprints },
  audio: { label: 'Tai nghe ANC', Icon: Headphones },
  watch: { label: 'Đồng hồ', Icon: Watch },
  bag: { label: 'Túi xách da', Icon: ShoppingBag },
}

export function App() {
  const s = useStudioStore()
  useEffect(() => {
    if (innerWidth <= 900) patch({ inspectorOpen: false })
    const refresh = () => fetchHealth().then(health => patch({ health })).catch(() => patch({ health: null }))
    refresh()
    const timer = setInterval(refresh, 30000)
    fetchSamples().then(samples => { if (samples?.length) patch({ samples }) }).catch(() => { })
    function key(e: KeyboardEvent) {
      const state = current()
      if (e.key === 'Escape') {
        if (state.settingsModalOpen || state.uploadModalOpen) patch({ settingsModalOpen: false, uploadModalOpen: false })
        else if (state.activeHotspotId) state.selectHotspot(null)
        else patch({ sampleDrawerOpen: false, traceDrawerOpen: false, errorBanner: null })
      }
      if (e.code === 'Space' && !e.repeat && !state.settingsModalOpen && !state.uploadModalOpen && !(e.target as HTMLElement).closest('input,select,textarea,button,summary,[contenteditable]')) {
        e.preventDefault(); patch({ autoRotate: !state.autoRotate })
      }
    }
    window.addEventListener('keydown', key)
    return () => { clearInterval(timer); window.removeEventListener('keydown', key) }
  }, [])
  const d = s.blueprint?.dimensionsCm
  return <main data-inspector={s.inspectorOpen && !!s.blueprint} data-trace={s.traceDrawerOpen}>
    <ProductCanvas />
    <TopBar />
    <InspectorPanel />
    <AgentTraceDrawer />
    <BottomDock />
    {!s.blueprint && !s.glbUrl && !s.isProcessing && !s.uploadModalOpen && !s.settingsModalOpen && <section className="glass empty-stage">
      <div className="empty-header">
        <span className="empty-badge"><Sparkles />Mô phỏng 3D Sản Phẩm Thương Mại Điện Tử</span>
        <h2>Biến ảnh sản phẩm thành mô hình 3D tương tác</h2>
        <p>Tải 1–4 ảnh (Chính diện, Mặt sau, Cạnh trái/phải) hoặc dán <code>Ctrl + V</code> — hoặc chọn nhanh một danh mục bên dưới để trải nghiệm xoay 360°, tách lớp và đổi chất liệu.</p>
        <div className="empty-actions">
          <button className="primary" onClick={() => patch({ uploadModalOpen: true })}>
            <Upload />
            Tải ảnh sản phẩm của bạn
          </button>
        </div>
      </div>
      <div className="catalog-grid">
        {s.samples.map(item => {
          const meta = categoryMeta[item.category] ?? { label: 'Sản phẩm 3D', Icon: Sparkles }
          const Icon = meta.Icon
          const swatch = item.colorVariants[0]?.swatchHex || '#f59e0b'
          return <button key={item.id} type="button" className="catalog-card" onClick={() => s.selectSample(item.id)}>
            <div className="row">
              <span className="catalog-icon"><Icon /></span>
              <i style={{ background: swatch }} />
            </div>
            <strong>{meta.label}</strong>
            <small>{item.productName.split(' — ')[0]}</small>
            <code>{item.dimensionsCm.width} × {item.dimensionsCm.height} cm</code>
          </button>
        })}
      </div>
    </section>}
    {s.isProcessing && !s.blueprint && !s.glbUrl && <section className="glass loading-stage" role="status" aria-live="polite">
      <div className="empty-icon"><LoaderCircle className="spin" /></div>
      <h2>Đang hoàn thành mô phỏng 3D…</h2>
      <p>Hệ thống đang tạo mô hình 3D tương tác từ ảnh sản phẩm của bạn, vui lòng đợi trong giây lát.</p>
      <div className="progress-bar"><span /></div>
    </section>}
    {s.blueprint && d && <details className="glass summary-chip">
      <summary>
        <Info />
        {s.blueprint.productName.split(' — ')[0]}
        <code>{d.width} × {d.height} × {d.depth} cm</code>
      </summary>
      <p>{s.blueprint.summary}</p>
    </details>}
    {((s.isProcessing && (s.blueprint || s.glbUrl)) || s.isRefining || s.errorBanner) && <div className="glass toast" role="status">
      {s.errorBanner
        ? <>{s.errorBanner}<button title="Đóng thông báo" onClick={() => patch({ errorBanner: null })}><X /></button></>
        : <><LoaderCircle className="spin" />{s.isRefining ? 'Đang cập nhật mô hình 3D…' : 'Đang hoàn thành mô phỏng 3D…'}</>}
    </div>}
    <UploadModal />
    {s.settingsModalOpen && <SettingsModal />}
  </main>
}
