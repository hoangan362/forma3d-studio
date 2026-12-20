import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { patch, useStudioStore } from '../../store/studioStore'

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className="glass" aria-label={title} onCancel={close} onClick={e => { if (e.target === ref.current) close() }}>
    <div className="modal">
      <div className="row"><h2>{title}</h2><button title="Đóng" onClick={close}><X /></button></div>
      {children}
    </div>
  </dialog>
}

const providerDescriptions: Record<string, string> = {
  none: 'Chỉ dùng dựng khối AI miễn phí (Codex + Antigravity) hoặc chế độ nhanh cục bộ.',
  tripo: 'Khuyên dùng cho TMĐT: hỗ trợ 1 ảnh hoặc Multi-View 2–4 góc (front/left/back/right), xuất .GLB PBR chi tiết cao.',
  fal: 'Dùng TRELLIS (1 ảnh) và tự chuyển sang TRELLIS Multi-View (2–4 góc), texture 1024px.',
  meshy: 'Hỗ trợ Image-to-3D và Multi-Image-to-3D (2–4 góc) kèm bản đồ vật liệu PBR đầy đủ.',
}

export function SettingsModal() {
  const s = useStudioStore()
  const [settings, edit] = useState(s.providerSettings)
  const health = s.health
  const status = (on?: boolean) => on ? 'Sẵn sàng' : on === false ? 'Không khả dụng' : 'Chưa kết nối'
  return <Modal title="Cài đặt API" close={() => patch({ settingsModalOpen: false })}>
    <label>Nhà cung cấp mô hình .GLB thật (hỗ trợ 1–4 góc)
      <select value={settings.provider} onChange={e => edit({ provider: e.target.value as typeof settings.provider, apiKey: '' })}>
        {(['none', 'tripo', 'fal', 'meshy'] as const).map((p, i) => <option value={p} key={p}>
          {['Không dùng', 'Tripo3D (Multi-View PBR)', 'Fal.ai (TRELLIS Multi-View)', 'Meshy (Multi-Image PBR)'][i]}
          {health?.configuredProviders.some(v => v === p) ? ' • Đã cấu hình trên máy chủ' : ''}
        </option>)}
      </select>
    </label>
    <p>{providerDescriptions[settings.provider]}</p>
    <label>Khóa API
      <input type="password" autoComplete="off" disabled={settings.provider === 'none'} value={settings.apiKey} placeholder="Dùng khóa máy chủ (.env) nếu để trống" onChange={e => edit({ ...settings, apiKey: e.target.value })} />
    </label>
    <p>Khóa được lưu trên trình duyệt này và gửi đến máy chủ khi tạo .GLB. Tránh lưu trên máy dùng chung.</p>
    <section>
      <h3>Trạng thái kết nối</h3>
      <p className="row">Codex CLI <code>{status(health?.codexAvailable)}</code></p>
      <p className="row">Antigravity <code>{status(health?.antigravityAvailable)}</code></p>
      <p>{health?.antigravityEngine}</p>
    </section>
    <button className="primary" onClick={() => s.saveProviderSettings({ ...settings, apiKey: settings.apiKey.trim() })}>Lưu cài đặt</button>
  </Modal>
}
