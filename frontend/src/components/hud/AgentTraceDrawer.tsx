import { useState } from 'react'
import { Activity, CheckCircle2, Circle, LoaderCircle, Sparkles, TriangleAlert, X } from 'lucide-react'
import { patch, useStudioStore } from '../../store/studioStore'
import { refineProductBlueprint } from '../../api/client'
const agents = {
  system: 'Hệ thống',
  sharp: 'Xử lý ảnh',
  codex: 'Codex Vision',
  'deepseek-harness': 'DeepSeek Harness',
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
  const [agent, choose] = useState<'codex' | 'deepseek-harness'>('deepseek-harness')
  if (!s.traceDrawerOpen) return null
  const blueprint = {
    ...s.blueprint,
    lightingPreset: s.lightingPreset,
    parts: s.blueprint.parts.map(p => ({ ...p, material: { ...p.material, ...s.partOverrides[p.id] } }))
  }
  async function refine() {
    if (!s.activeJobId) return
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
      <button title="Đóng nhật ký" onClick={() => patch({ traceDrawerOpen: false })}><X /></button>
    </div>
    <section aria-live="polite">
      {!s.traceSteps.length && <p>Tải ảnh sản phẩm để theo dõi quá trình phân tích và dựng hình.</p>}
      {s.traceSteps.map(t => {
        const Icon = t.status === 'done' ? CheckCircle2 : t.status === 'running' ? LoaderCircle : ['error', 'fallback'].includes(t.status) ? TriangleAlert : Circle
        return <div className="step" key={t.id}>
          <Icon className={t.status === 'running' ? 'spin' : ''} />
          <div className="row">
            <small>{agents[t.agent]}</small>
            <code>{t.durationMs != null ? t.durationMs + ' ms' : statuses[t.status]}</code>
          </div>
          <h3>{t.title}</h3>
          <p>{t.detail}</p>
        </div>
      })}
    </section>
    <section>
      <h3><Sparkles />Tinh chỉnh 3D bằng AI</h3>
      <select aria-label="Trợ lý tinh chỉnh" value={agent} onChange={e => choose(e.target.value as typeof agent)}>
        <option value="deepseek-harness">DeepSeek Harness</option>
        <option value="codex">Codex</option>
      </select>
      <textarea aria-label="Yêu cầu tinh chỉnh" value={instruction} onChange={e => write(e.target.value)} maxLength={1000} placeholder="Ví dụ, đổi nắp chai sang vàng mờ…" />
      <button className="primary" disabled={!s.activeJobId || s.isProcessing || s.isRefining || instruction.trim().length < 2} onClick={refine}>
        {s.isRefining ? 'Đang tinh chỉnh…' : 'Áp dụng yêu cầu'}
      </button>
    </section>
    <section>
      <details>
        <summary>Bản mô tả 3D (JSON)</summary>
        <pre>{JSON.stringify(blueprint, null, 2)}</pre>
      </details>
    </section>
  </aside>
}
