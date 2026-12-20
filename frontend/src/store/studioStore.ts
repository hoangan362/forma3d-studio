import { create, type StoreApi, type UseBoundStore } from 'zustand'
import { SAMPLE_PRODUCTS, type AgentTraceStep, type External3DProvider, type HealthResponse, type LightingPreset, type PartMaterial, type ProductBlueprint, type Vec3 } from '@forma3d/shared'

type Settings = { provider: External3DProvider; apiKey: string }
function readSettings(): Settings {
  try {
    const saved = JSON.parse(typeof window === 'undefined' ? 'null' : window.localStorage.getItem('forma3d') || 'null')
    if (['none', 'fal', 'tripo', 'meshy'].includes(saved?.provider) && typeof saved.apiKey === 'string') return saved
  } catch { }
  return { provider: 'none', apiKey: '' }
}
type Camera = 'hero' | 'front' | 'side' | 'top' | 'back'
function product(blueprint: ProductBlueprint) {
  return {
    blueprint: blueprint as ProductBlueprint | null,
    lightingPreset: blueprint.lightingPreset as LightingPreset,
    selectedPartId: null as string | null,
    hoveredPartId: null as string | null,
    activeVariantId: (blueprint.colorVariants[0]?.id ?? null) as string | null,
    partOverrides: {} as Record<string, Partial<PartMaterial>>,
    activeHotspotId: null as string | null,
    cameraFocusTarget: null as Vec3 | null,
    cameraPreset: 'hero' as Camera,
    explodeProgress: 0,
    isExplodeAnimating: false,
    renderSource: 'procedural' as 'procedural' | 'glb'
  }
}
export function pinPosition(bp: ProductBlueprint, id: string, progress: number) {
  const pin = bp.hotspots.find(h => h.id === id)
  if (!pin) return null
  const part = bp.parts.find(p => p.id === pin.targetPartId)
  return pin.position.map((v, i) => v + (part?.explodeVector[i] ?? 0) * progress) as Vec3
}
const initial = {
  blueprint: null as ProductBlueprint | null,
  lightingPreset: 'luxury-dark' as LightingPreset,
  selectedPartId: null as string | null,
  hoveredPartId: null as string | null,
  activeVariantId: null as string | null,
  partOverrides: {} as Record<string, Partial<PartMaterial>>,
  activeHotspotId: null as string | null,
  cameraFocusTarget: null as Vec3 | null,
  cameraPreset: 'hero' as Camera,
  explodeProgress: 0,
  isExplodeAnimating: false,
  renderSource: 'procedural' as 'procedural' | 'glb',
  samples: SAMPLE_PRODUCTS,
  activeJobId: null as string | null,
  uploadedImageUrl: null as string | null,
  glbUrl: null as string | null,
  health: null as HealthResponse | null,
  showHotspots: true,
  showDimensions: false,
  wireframe: false,
  autoRotate: true,
  backdropStyle: 'pedestal' as 'pedestal' | 'cyclorama' | 'grid',
  cameraResetNonce: 0,
  traceSteps: [] as AgentTraceStep[],
  isProcessing: false,
  isRefining: false,
  errorBanner: null as string | null,
  inspectorOpen: false,
  activeInspectorTab: 'materials' as 'materials' | 'structure' | 'studio',
  traceDrawerOpen: false,
  uploadModalOpen: false,
  settingsModalOpen: false,
  sampleDrawerOpen: false,
  providerSettings: readSettings(),
}
const factory = (set: (patch: Partial<typeof initial>) => void, get: () => typeof initial) => ({
  ...initial,
  saveProviderSettings(providerSettings: Settings) {
    try { localStorage.setItem('forma3d', JSON.stringify(providerSettings)) } catch { set({ errorBanner: 'Không thể lưu cài đặt trên trình duyệt này' }) }
    set({ providerSettings, settingsModalOpen: false })
  },
  selectSample(id: string) {
    const bp = get().samples.find(b => b.id === id)
    if (bp) set({
      ...product(bp),
      activeJobId: null,
      uploadedImageUrl: null,
      glbUrl: null,
      traceSteps: [],
      sampleDrawerOpen: false,
      inspectorOpen: typeof window === 'undefined' ? true : window.innerWidth > 900,
      isProcessing: false,
      isRefining: false,
      cameraResetNonce: get().cameraResetNonce + 1
    })
  },
  clearProduct() {
    set({
      blueprint: null,
      lightingPreset: 'luxury-dark',
      selectedPartId: null,
      hoveredPartId: null,
      activeVariantId: null,
      partOverrides: {},
      activeHotspotId: null,
      cameraFocusTarget: null,
      explodeProgress: 0,
      isExplodeAnimating: false,
      activeJobId: null,
      uploadedImageUrl: null,
      glbUrl: null,
      renderSource: 'procedural',
      inspectorOpen: false,
      sampleDrawerOpen: false,
      traceDrawerOpen: false,
      cameraResetNonce: get().cameraResetNonce + 1
    })
  },
  applyColorVariant(id: string) {
    const bp = get().blueprint
    if (!bp) return
    const variant = bp.colorVariants.find(v => v.id === id)
    if (!variant) return
    const partOverrides = { ...get().partOverrides }
    for (const { partId, ...values } of variant.partColors) partOverrides[partId] = { ...partOverrides[partId], ...values }
    set({ activeVariantId: id, partOverrides })
  },
  updatePartMaterial(id: string, patch: Partial<PartMaterial>) {
    const old = get().partOverrides
    set({ partOverrides: { ...old, [id]: { ...old[id], ...patch } }, activeVariantId: null })
  },
  resetMaterials() {
    const bp = get().blueprint
    set({ partOverrides: {}, activeVariantId: bp?.colorVariants[0]?.id ?? null })
  },
  setExplodeProgress(v: number) {
    set({ explodeProgress: Math.min(1, Math.max(0, v)), isExplodeAnimating: false })
  },
  toggleExplodeAnimation() { set({ isExplodeAnimating: !get().isExplodeAnimating }) },
  selectHotspot(id: string | null) {
    const s = get()
    const target = id && s.blueprint ? pinPosition(s.blueprint, id, s.renderSource === 'glb' ? 0 : s.explodeProgress) : null
    set({
      activeHotspotId: target ? id : null,
      cameraFocusTarget: target,
      showHotspots: !!target || s.showHotspots,
      isExplodeAnimating: false
    })
  },
  selectPart(id: string) {
    set({
      selectedPartId: id,
      inspectorOpen: true,
      activeInspectorTab: 'materials',
      activeHotspotId: null,
      cameraFocusTarget: null
    })
  },
  setBlueprintFromJob(bp: ProductBlueprint) { set({ ...product(bp), cameraResetNonce: get().cameraResetNonce + 1 }) },
  appendTraceStep(step: AgentTraceStep) {
    const steps = get().traceSteps
    set({ traceSteps: steps.some(t => t.id === step.id) ? steps.map(t => t.id === step.id ? step : t) : [...steps, step] })
  },
  setCameraPreset(cameraPreset: Camera) {
    set({
      cameraPreset,
      cameraResetNonce: get().cameraResetNonce + 1,
      activeHotspotId: null,
      cameraFocusTarget: null,
      autoRotate: false
    })
  }
})
type StudioState = ReturnType<typeof factory>
type StudioStore = UseBoundStore<StoreApi<StudioState>>
const viteHot = (import.meta as ImportMeta & { hot?: { data?: { store?: StudioStore }; dispose: (cb: (data: { store?: StudioStore }) => void) => void } }).hot
const HMR_STORE_KEY = Symbol.for('forma3d.studioStore')
const globalStoreHost = globalThis as typeof globalThis & { [HMR_STORE_KEY]?: StudioStore }
export const useStudioStore: StudioStore =
  (viteHot ? globalStoreHost[HMR_STORE_KEY] ?? viteHot.data?.store : undefined) ??
  create<StudioState>(factory)
if (viteHot) {
  globalStoreHost[HMR_STORE_KEY] = useStudioStore
  viteHot.dispose((data) => {
    data.store = useStudioStore
  })
}
export const patch = useStudioStore.setState
export const current = useStudioStore.getState
