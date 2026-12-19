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
export async function createProductJob({ file, mode, prompt, provider, providerKey }: { file: File; mode: GenerationMode; prompt?: string; provider?: External3DProvider; providerKey?: string }) {
  const body = new FormData()
  body.append('image', file)
  body.append('mode', mode)
  if (prompt) body.append('prompt', prompt)
  if (provider) body.append('provider', provider)
  const result = await request<{ jobId: string; imageUrl: string; job: JobRecord }>('jobs', { method: 'POST', body, headers: providerKey ? { 'x-provider-key': providerKey } : {} })
  if (!result.job) result.job = (await request<{ job: JobRecord }>('jobs/' + result.jobId)).job
  return result
}
export function refineProductBlueprint(id: string, body: RefineRequest) {
  return request<{ blueprint: ProductBlueprint; traceStep: AgentTraceStep }>('jobs/' + id + '/refine', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}
export function subscribeJobStream(jobId: string, h: {
  onTrace: (step: AgentTraceStep) => void; onBlueprint: (bp: ProductBlueprint) => void; onGlb: (url: string) => void; onDone: (job?: JobRecord) => void; onError: (message: string) => void
}) {
  const source = new EventSource('/api/jobs/' + encodeURIComponent(jobId) + '/stream')
  const close = () => source.close()
  for (const type of ['trace', 'blueprint', 'glb', 'done', 'error']) {
    source.addEventListener(type, event => {
      try {
        const raw = (event as MessageEvent).data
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
