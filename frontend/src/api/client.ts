import type { AgentTraceStep, External3DProvider, GenerationMode, HealthResponse, JobRecord, ProductBlueprint, RefineRequest } from '@forma3d/shared'

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api/' + url, options)
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw Error(data?.message || data?.error || 'Không thể kết nối máy chủ')
  return data
}
export const fetchHealth = () => request<HealthResponse>('health')
export async function fetchSamples() {
  return (await request<{ samples: ProductBlueprint[] }>('samples')).samples
}
export async function fetchJob(jobId: string) {
  return (await request<{ job: JobRecord }>('jobs/' + encodeURIComponent(jobId))).job
}
export async function createProductJob({ file, extraViews, mode, prompt, provider, providerKey }: { file: File; extraViews?: Partial<Record<'back' | 'left' | 'right', File>>; mode: GenerationMode; prompt?: string; provider?: External3DProvider; providerKey?: string }) {
  const body = new FormData()
  body.append('image', file)
  if (extraViews) {
    for (const angle of ['back', 'left', 'right'] as const) {
      if (extraViews[angle]) body.append(angle, extraViews[angle]!)
    }
  }
  body.append('mode', mode)
  if (prompt) body.append('prompt', prompt)
  if (provider) body.append('provider', provider)
  const result = await request<{ jobId: string; imageUrl: string; job: JobRecord }>('jobs', { method: 'POST', body, headers: providerKey ? { 'x-provider-key': providerKey } : {} })
  if (!result.job) result.job = await fetchJob(result.jobId)
  return result
}
export function refineProductBlueprint(id: string, body: RefineRequest) {
  return request<{ blueprint: ProductBlueprint; traceStep: AgentTraceStep }>('jobs/' + id + '/refine', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}
export function subscribeJobStream(jobId: string, h: {
  onTrace: (step: AgentTraceStep) => void; onBlueprint: (bp: ProductBlueprint) => void; onGlb: (url: string) => void; onDone: (job?: JobRecord) => void; onError: (message: string) => void
}) {
  const source = new EventSource('/api/jobs/' + encodeURIComponent(jobId) + '/stream')
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    source.close()
  }
  for (const type of ['trace', 'blueprint', 'glb', 'done', 'error']) {
    source.addEventListener(type, event => {
      if (closed) return
      const raw = (event as MessageEvent).data
      // Native EventSource transport errors have no JSON data payload
      if (type === 'error' && !raw) {
        void fetchJob(jobId).then(job => {
          if (closed) return
          for (const step of job.trace) h.onTrace(step)
          if (job.blueprint) h.onBlueprint(job.blueprint)
          if (job.glbUrl) h.onGlb(job.glbUrl)
          if (job.status === 'ready') { close(); h.onDone(job) }
          else if (job.status === 'error') { close(); h.onError(job.error || 'Quá trình xử lý gặp lỗi') }
          // If still running, let EventSource auto-reconnect cleanly
        }).catch(() => {
          if (!closed && source.readyState === EventSource.CLOSED) {
            close()
            h.onError('Đã mất kết nối với máy chủ')
          }
        })
        return
      }
      try {
        const data = raw ? JSON.parse(raw) : {}
        switch (type) {
          case 'trace': h.onTrace(data.step ?? data.traceStep ?? data); break
          case 'blueprint': h.onBlueprint(data.blueprint ?? data); break
          case 'glb': h.onGlb(data.glbUrl ?? data.url ?? data); break
          case 'done': close(); h.onDone(data.job ?? (data.id ? data : undefined)); break
          case 'error': close(); h.onError(data.message || data.error || 'Đã mất kết nối với máy chủ'); break
        }
      } catch { close(); h.onError('Không đọc được dữ liệu từ máy chủ') }
    })
  }
  return close
}
