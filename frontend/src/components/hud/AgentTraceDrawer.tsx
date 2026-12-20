import { useEffect, useState } from 'react'
import { Activity, CheckCircle2, Circle, LoaderCircle, Settings2, Sparkles, TriangleAlert, X } from 'lucide-react'
import { patch, useStudioStore } from '../../store/studioStore'
import { refineProductBlueprint } from '../../api/client'
const agents: Record<string, string> = {
  system: 'Hệ thống',
  sharp: 'Xử lý ảnh',
  codex: 'Codex Vision',
  antigravity: 'Antigravity',
  'image-to-3d': 'Dựng GLB'
}
const statuses = {
  pending: 'Đang chờ',
  running: 'Đang chạy',
  done: 'Hoàn tất',
  skipped: 'Đã bỏ qua',
  fallback: 'Dùng phương án dự phòng',
  error: 'Lỗi'
}
export function AgentTraceDrawer() {
  const s = useStudioStore()
  const [instruction, write] = useState('')
  const [agent, choose] = useState<'codex' | 'antigravity'>('codex')
  const [nowMs, setNowMs] = useState(() => Date.now())
  const hasRunning = s.traceSteps.some(t => t.status === 'running')
  useEffect(() => {
    if (!hasRunning) return
    setNowMs(Date.now())
    const timer = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [hasRunning])
  if (!s.traceDrawerOpen) return null
  const blueprint = s.blueprint ? {
    ...s.blueprint,
    lightingPreset: s.lightingPreset,
    parts: s.blueprint.parts.map(p => ({ ...p, material: { ...p.material, ...s.partOverrides[p.id] } }))
  } : null
  async function refine() {
    if (!s.activeJobId || !blueprint) return
    patch({ isRefining: true, errorBanner: null })
    try {
      const result = await refineProductBlueprint(s.activeJobId, { instruction: instruction.trim(), preferredAgent: agent, blueprint })
      s.setBlueprintFromJob(result.blueprint)
      s.appendTraceStep(result.traceStep)
      write('')
    } catch (e) {
      patch({ errorBanner: e instanceof Error ? e.message : 'Không thể tinh chỉnh mô hình' })
    }
    finally { patch({ isRefining: false }) }
  }
  return <aside className="glass trace w-96">
    <div className="row">
      <h2><Activity />Nhật ký AI</h2>
      <div className="actions">
        <button title="Cấu hình API .GLB (Quản trị)" onClick={() => patch({ settingsModalOpen: true })}><Settings2 /></button>
        <button title="Đóng nhật ký" onClick={() => patch({ traceDrawerOpen: false })}><X /></button>
      </div>
    </div>
    <section aria-live="polite">
      {!s.traceSteps.length && <p>Tải ảnh sản phẩm để theo dõi quá trình phân tích và dựng hình.</p>}
      {s.traceSteps.map(t => {
        const Icon = t.status === 'done' ? CheckCircle2 : t.status === 'running' ? LoaderCircle : ['error', 'fallback'].includes(t.status) ? TriangleAlert : Circle
        const elapsedSec = t.status === 'running' ? Math.max(0, Math.floor((nowMs - Date.parse(t.timestamp)) / 1000)) : null
        const badge = t.durationMs != null
          ? (t.durationMs >= 1000 ? (t.durationMs / 1000).toFixed(1) + ' s' : t.durationMs + ' ms')
          : elapsedSec != null ? `${statuses[t.status]} · ${elapsedSec}s` : statuses[t.status]
        return <div className="step" key={t.id}>
          <Icon className={t.status === 'running' ? 'spin' : ''} />
          <div className="row">
            <small>{agents[t.agent] ?? t.agent}</small>
            <code>{badge}</code>
          </div>
          <h3>{t.title}</h3>
          <p>{t.detail}</p>
        </div>
      })}
    </section>
    <section>
      <h3><Sparkles />Tinh chỉnh 3D bằng AI</h3>
      <select aria-label="Trợ lý tinh chỉnh" value={agent} onChange={e => choose(e.target.value as typeof agent)}>
        <option value="codex">Codex (tinh chỉnh hình khối & mô tả)</option>
        <option value="antigravity">Antigravity (đổi màu, chất liệu & ánh sáng tức thì)</option>
      </select>
      <textarea aria-label="Yêu cầu tinh chỉnh" value={instruction} onChange={e => write(e.target.value)} maxLength={1000} placeholder="Ví dụ, đổi nắp chai sang vàng mờ…" />
      <button className="primary" disabled={!s.activeJobId || !blueprint || s.isProcessing || s.isRefining || instruction.trim().length < 2} onClick={refine}>
        {s.isRefining ? 'Đang tinh chỉnh…' : 'Áp dụng yêu cầu'}
      </button>
    </section>
    {blueprint && <section>
      <details>
        <summary>Bản mô tả 3D (JSON)</summary>
        <pre>{JSON.stringify(blueprint, null, 2)}</pre>
      </details>
    </section>}
  </aside>
}
