import { useEffect } from 'react'
import { Info, LoaderCircle, X } from 'lucide-react'
import { fetchHealth, fetchSamples } from './api/client'
import { patch, current, useStudioStore } from './store/studioStore'
import { ProductCanvas } from './components/viewport/ProductCanvas'
import { TopBar } from './components/hud/TopBar'
import { InspectorPanel } from './components/hud/InspectorPanel'
import { BottomDock } from './components/hud/BottomDock'
import { AgentTraceDrawer } from './components/hud/AgentTraceDrawer'
import { SettingsModal } from './components/hud/SettingsModal'
import { UploadModal } from './components/hud/UploadModal'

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
  const d = s.blueprint.dimensionsCm
  return <main data-inspector={s.inspectorOpen} data-trace={s.traceDrawerOpen}>
    <ProductCanvas />
    <TopBar />
    <InspectorPanel />
    <AgentTraceDrawer />
    <BottomDock />
    <details className="glass summary-chip">
      <summary>
        <Info />
        {s.blueprint.productName.split(' — ')[0]}
        <code>{d.width} × {d.height} × {d.depth} cm</code>
      </summary>
      <p>{s.blueprint.summary}</p>
    </details>
    {(s.isProcessing || s.isRefining || s.errorBanner) && <div className="glass toast" role="status">
      {s.errorBanner ? <>{s.errorBanner}<button title="Đóng thông báo" onClick={() => patch({ errorBanner: null })}><X /></button></> : <><LoaderCircle className="spin" />{s.isRefining ? 'Đang tinh chỉnh…' : s.traceSteps.at(-1)?.title || 'Đang xử lý ảnh…'}</>}
    </div>}
    <UploadModal />
    {s.settingsModalOpen && <SettingsModal />}
  </main>
}
