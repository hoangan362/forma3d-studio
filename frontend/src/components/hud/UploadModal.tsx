import { useEffect, useRef, useState } from 'react'
import { Box, Check, ImagePlus, Sparkles, Zap } from 'lucide-react'
import type { GenerationMode } from '@forma3d/shared'
import { current, patch, useStudioStore } from '../../store/studioStore'
import { createProductJob, subscribeJobStream } from '../../api/client'
import { Modal } from './SettingsModal'
const modes = [
  ['hybrid-instant', 'Hybrid AI — Codex + DeepSeek', Sparkles],
  ['hybrid-glb', 'Hybrid + tệp .GLB thật', Box],
  ['fast-local', 'Chế độ nhanh cục bộ', Zap]
] as const
export function UploadModal() {
  const s = useStudioStore()
  const [file, choose] = useState<File>()
  const [preview, show] = useState('')
  const [error, warn] = useState('')
  const [prompt, write] = useState('')
  const [mode, change] = useState<GenerationMode>('hybrid-instant')
  const stop = useRef<() => void>(undefined)
  function accept(f?: File) {
    if (!f) return
    patch({ uploadModalOpen: true, sampleDrawerOpen: false })
    if (!/^image\/(png|jpe?g|webp|avif)$/i.test(f.type) || f.size > 15 * 1024 ** 2) {
      choose(undefined);
      warn('Chọn ảnh PNG, JPG, WebP hoặc AVIF tối đa 15 MB.');
      return
    }
    warn('');
    choose(f)
  }
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      const f = Array.from(e.clipboardData?.files ?? []).find(f => f.type.startsWith('image/'))
      const state = current()
      if (f && !state.settingsModalOpen && !state.isProcessing && !state.isRefining) { e.preventDefault(); accept(f) }
    }
    window.addEventListener('paste', paste)
    return () => { window.removeEventListener('paste', paste); stop.current?.() }
  }, [])
  useEffect(() => {
    if (!file) { show(''); return }
    const url = URL.createObjectURL(file);
    show(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  async function submit() {
    if (!file || current().isProcessing) return
    const { provider, apiKey } = s.providerSettings
    patch({ isProcessing: true, errorBanner: null, sampleDrawerOpen: false })
    try {
      const { jobId, imageUrl, job } = await createProductJob({ file, mode, prompt, ...(mode === 'hybrid-glb' && provider !== 'none' ? { provider, providerKey: apiKey } : {}) })
      patch({
        activeJobId: jobId,
        traceSteps: job.trace,
        uploadModalOpen: false,
        traceDrawerOpen: true,
        glbUrl: null,
        renderSource: 'procedural',
        inspectorOpen: false
      })
      stop.current?.()
      stop.current = subscribeJobStream(jobId, {
        onTrace: s.appendTraceStep,
        onBlueprint: bp => { s.setBlueprintFromJob(bp); patch({ uploadedImageUrl: imageUrl }) },
        onGlb: glbUrl => patch({ glbUrl, renderSource: 'glb' }),
        onDone: () => patch({ isProcessing: false }),
        onError: errorBanner => patch({ isProcessing: false, errorBanner, activeJobId: null })
      })
      choose(undefined);
      write('')
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Không thể tải ảnh lên'
      warn(message);
      patch({ isProcessing: false, errorBanner: current().uploadModalOpen ? null : message })
    }
  }
  if (!s.uploadModalOpen) return null
  return <Modal title="Tải ảnh sản phẩm" close={() => patch({ uploadModalOpen: false })}>
    <label className="drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); accept(e.dataTransfer.files[0]) }}>
      <input type="file" accept="image/png,image/jpeg,image/webp,image/avif" onChange={e => { accept(e.target.files?.[0]); e.target.value = '' }} />
      {preview ? <img src={preview} alt="Ảnh sản phẩm đã chọn" /> : <ImagePlus />}
      {file?.name || 'Kéo thả, chọn ảnh hoặc dán bằng Ctrl + V'}
      <p>PNG, JPG, WebP, AVIF · Tối đa 15 MB</p>
    </label>
    {error && <p role="alert">{error}</p>}
    <div className="list modes">
      {modes.map(([value, label, Icon]) => <button key={value} aria-pressed={value === mode} onClick={() => change(value)}>
        <Icon />
        {label}
        {value === mode && <Check />}
      </button>)}
    </div>
    {mode === 'hybrid-glb' && <p>Nhà cung cấp đã chọn •
      {s.providerSettings.provider === 'none' ? 'Chưa chọn. Mở Cài đặt API để chọn dịch vụ.' : s.providerSettings.provider}
    </p>}
    <textarea value={prompt} aria-label="Gợi ý dựng hình" onChange={e => write(e.target.value)} placeholder="Gợi ý về hình dáng, chất liệu hoặc màu sắc (không bắt buộc)" />
    <button className="primary" disabled={!file || s.isProcessing} onClick={submit}>
      {s.isProcessing ? 'Đang tải ảnh…' : 'Tạo mô hình 3D'}
    </button>
  </Modal>
}
