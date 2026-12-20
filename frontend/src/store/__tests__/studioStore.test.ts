import { beforeEach, expect, it } from 'vitest'
import { SAMPLE_PRODUCTS } from '@forma3d/shared'
import { useStudioStore as store, current, patch } from '../studioStore'
import { getVisibleProceduralParts } from '../../components/viewport/ProceduralProductAssembly'

beforeEach(() => { patch(store.getInitialState()) })

it('starts cleanly on the public category showcase and supports returning home via clearProduct', () => {
  expect(current().blueprint).toBeNull()
  expect(current().samples).toEqual(SAMPLE_PRODUCTS)
  expect(current().samples.length).toBe(5)
  expect(current().inspectorOpen).toBe(false)

  current().selectSample(SAMPLE_PRODUCTS[0].id)
  expect(current().blueprint?.id).toBe(SAMPLE_PRODUCTS[0].id)
  current().clearProduct()
  expect(current().blueprint).toBeNull()
  expect(current().inspectorOpen).toBe(false)
})

it('applies each part color and finish without mutating the blueprint', () => {
  current().selectSample(SAMPLE_PRODUCTS[0].id)
  const variant = current().blueprint!.colorVariants[1]
  current().applyColorVariant(variant.id)
  expect(current().activeVariantId).toBe(variant.id)
  for (const { partId, ...values } of variant.partColors) expect(current().partOverrides[partId]).toEqual(values)
  expect(SAMPLE_PRODUCTS[0].parts[0].material.color).toBe('#1b1d24')
})

it('merges and clears material edits', () => {
  current().selectSample(SAMPLE_PRODUCTS[0].id)
  current().updatePartMaterial('kb-chassis', { roughness: .2 })
  current().updatePartMaterial('kb-chassis', { color: '#123456' })
  expect(current().partOverrides['kb-chassis']).toEqual({ color: '#123456', roughness: .2 })
  current().resetMaterials()
  expect(current().partOverrides).toEqual({})
})

it('clamps explosion progress and stops playback on manual changes', () => {
  current().selectSample(SAMPLE_PRODUCTS[0].id)
  current().toggleExplodeAnimation()
  for (const [n, expected] of [[-1, 0], [.42, .42], [2, 1]]) {
    current().setExplodeProgress(n)
    expect(current().explodeProgress).toBe(expected)
    expect(current().isExplodeAnimating).toBe(false)
  }
})

it('focuses an exploded pin and clears focus on close', () => {
  current().selectSample(SAMPLE_PRODUCTS[0].id)
  const h = current().blueprint!.hotspots[0]
  const targetPart = current().blueprint!.parts.find(p => p.id === h.targetPartId)!
  current().setExplodeProgress(1)
  current().selectHotspot(h.id)
  expect(current().activeHotspotId).toBe(h.id)
  expect(current().cameraFocusTarget).toEqual([
    h.position[0] + targetPart.explodeVector[0],
    h.position[1] + targetPart.explodeVector[1],
    h.position[2] + targetPart.explodeVector[2],
  ])
  current().selectHotspot(null)
  expect(current().cameraFocusTarget).toBeNull()
})

it('resets customization and lighting when switching samples', () => {
  current().selectSample(SAMPLE_PRODUCTS[0].id)
  current().setExplodeProgress(1)
  current().selectSample(SAMPLE_PRODUCTS[1].id)
  expect(current().explodeProgress).toBe(0)
  expect(current().lightingPreset).toBe('studio-bright')
})

it('filters auxiliary reliefPlane photo overlays on multi-part non-generic models while preserving generic fast-local cards and intentional labeled surfaces', () => {
  const reliefPart = { ...SAMPLE_PRODUCTS[0].parts[0], id: 'front-detail', geometryType: 'reliefPlane' as const, textureRole: 'heroFront' as const }
  const kbParts = getVisibleProceduralParts({ category: 'electronics', parts: [...SAMPLE_PRODUCTS[0].parts, reliefPart] })
  expect(kbParts.some(p => p.geometryType === 'reliefPlane')).toBe(false)
  expect(kbParts.some(p => p.id === 'keyboard-keybed' && p.textureRole === 'heroFront')).toBe(true)
  const watchParts = getVisibleProceduralParts(SAMPLE_PRODUCTS[3])
  expect(watchParts.some(p => p.id === 'sapphire-glass' && p.textureRole === 'heroFront')).toBe(true)
  const genericParts = getVisibleProceduralParts({ category: 'generic', parts: [...SAMPLE_PRODUCTS[0].parts, reliefPart] })
  expect(genericParts.some(p => p.geometryType === 'reliefPlane')).toBe(true)
})
