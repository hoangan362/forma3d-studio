import { useEffect, useRef, useState } from 'react'
import { Check, ImagePlus, Plus, Sparkles, X, Zap } from 'lucide-react'
import type { GenerationMode } from '@forma3d/shared'
import { current, patch, useStudioStore } from '../../store/studioStore'
import { createProductJob, subscribeJobStream } from '../../api/client'
import { Modal } from './SettingsModal'

type ExtraAngle = 'back' | 'left' | 'right'

const extraAngles: ReadonlyArray<readonly [ExtraAngle, string]> = [
  ['back', 'Mặt sau'],
  ['left', 'Cạnh trái'],
  ['right', 'Cạnh phải'],
]

const modes = [
  ['auto', 'Tự động chất lượng cao (Khuyên dùng)', Sparkles],
  ['fast-local', 'Xem nhanh tức thì (< 1 giây)', Zap]
] as const

function isValidImageFile(f: File): boolean {
  return /^image\/(png|jpe?g|webp|avif)$/i.test(f.type) && f.size <= 15 * 1024 ** 2
}

export function UploadModal() {
  const s = useStudioStore()
  const [file, choose] = useState<File>()
  const [extraFiles, setExtraFiles] = useState<Partial<Record<ExtraAngle, File>>>({})
  const [preview, show] = useState('')
  const [extraPreviews, setExtraPreviews] = useState<Partial<Record<ExtraAngle, string>>>({})
  const [error, warn] = useState('')
  const [prompt, write] = useState('')
  const [mode, change] = useState<GenerationMode>('auto')
  const stop = useRef<() => void>(undefined)

  function accept(f?: File) {
    if (!f) return
    patch({ uploadModalOpen: true, sampleDrawerOpen: false })
    if (!isValidImageFile(f)) {
      choose(undefined)
      warn('Chọn ảnh PNG, JPG, WebP hoặc AVIF tối đa 15 MB.')
      return
    }
    warn('')
    choose(f)
  }

  function acceptExtra(angle: ExtraAngle, f?: File) {
    if (!f) return
    if (!isValidImageFile(f)) {
      warn('Ảnh góc phụ phải là PNG, JPG, WebP hoặc AVIF tối đa 15 MB.')
      return
    }
    warn('')
    setExtraFiles(prev => ({ ...prev, [angle]: f }))
  }

  function clearExtra(angle: ExtraAngle) {
    setExtraFiles(prev => {
      const next = { ...prev }
      delete next[angle]
      return next
    })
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
    const url = URL.createObjectURL(file)
    show(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  useEffect(() => {
    const urls: Partial<Record<ExtraAngle, string>> = {}
    for (const [angle] of extraAngles) {
      const f = extraFiles[angle]
      if (f) urls[angle] = URL.createObjectURL(f)
    }
    setExtraPreviews(urls)
    return () => {
      for (const u of Object.values(urls)) {
        if (u) URL.revokeObjectURL(u)
      }
    }
  }, [extraFiles])

  const totalViews = (file ? 1 : 0) + Object.keys(extraFiles).length

  async function submit() {
    if (!file || current().isProcessing) return
    const { provider, apiKey } = s.providerSettings
    patch({ isProcessing: true, errorBanner: null, sampleDrawerOpen: false })
    try {
      const { jobId, imageUrl, job } = await createProductJob({
        file,
        extraViews: extraFiles,
        mode,
        prompt,
        ...(mode === 'auto' && provider !== 'none' ? { provider, providerKey: apiKey } : {})
      })
      patch({
        activeJobId: jobId,
        uploadedImageUrl: imageUrl,
        traceSteps: job.trace,
        uploadModalOpen: false,
        traceDrawerOpen: false,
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
      choose(undefined)
      setExtraFiles({})
      write('')
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Không thể tải ảnh lên'
      warn(message)
      patch({ isProcessing: false, errorBanner: current().uploadModalOpen ? null : message })
    }
  }

  if (!s.uploadModalOpen) return null

  return <Modal title="Mô phỏng 3D từ ảnh sản phẩm" close={() => patch({ uploadModalOpen: false })}>
    <label className="drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); accept(e.dataTransfer.files[0]) }}>
      <input type="file" accept="image/png,image/jpeg,image/webp,image/avif" onChange={e => { accept(e.target.files?.[0]); e.target.value = '' }} />
      {preview ? <img src={preview} alt="Ảnh chính diện đã chọn" /> : <ImagePlus />}
      {file?.name || 'Ảnh chính diện — kéo thả, chọn ảnh hoặc dán Ctrl + V'}
      <p>PNG, JPG, WebP, AVIF · Tối đa 15 MB</p>
    </label>

    <div className="multiview">
      <div className="row">
        <small>Thêm góc chụp (tùy chọn — giúp 3D sát ảnh thật cả 360°)</small>
        <code>{totalViews}/4 góc</code>
      </div>
      <div className="angle-grid">
        {extraAngles.map(([angle, label]) => {
          const thumb = extraPreviews[angle]
          return <div className="angle-slot" key={angle}>
            <label title={'Chọn ảnh ' + label} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); acceptExtra(angle, e.dataTransfer.files[0]) }}>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/avif" onChange={e => { acceptExtra(angle, e.target.files?.[0]); e.target.value = '' }} />
              {thumb ? <img src={thumb} alt={label} /> : <Plus />}
              <span>{label}</span>
            </label>
            {thumb && <button type="button" className="angle-clear" title={'Xóa ảnh ' + label} onClick={() => clearExtra(angle)}><X /></button>}
          </div>
        })}
      </div>
    </div>

    {error && <p role="alert">{error}</p>}

    <div className="list modes">
      {modes.map(([value, label, Icon]) => <button key={value} aria-pressed={value === mode} onClick={() => change(value)}>
        <Icon />
        {label}
        {value === mode && <Check />}
      </button>)}
    </div>

    {mode === 'auto' && <p>
      Tự động dựng mô hình 3D chi tiết cao, hỗ trợ xoay 360°, tách lớp và tùy biến chất liệu.
    </p>}

    <textarea value={prompt} aria-label="Gợi ý dựng hình" onChange={e => write(e.target.value)} placeholder="Mô tả thêm về chất liệu, màu sắc hoặc tính năng sản phẩm (không bắt buộc)" />
    <button className="primary" disabled={!file || s.isProcessing} onClick={submit}>
      {s.isProcessing ? 'Đang tải ảnh…' : totalViews > 1 ? `Tạo mô phỏng 3D (${totalViews} góc)` : 'Tạo mô phỏng 3D'}
    </button>
  </Modal>
}
