import { beforeEach, expect, it } from 'vitest'
import { SAMPLE_PRODUCTS } from '@forma3d/shared'
import { useStudioStore as store, current, patch } from '../studioStore'
beforeEach(() => { patch(store.getInitialState()) })
it('renders bundled samples immediately', () => {
  expect(current().samples).toEqual(SAMPLE_PRODUCTS)
  expect(current().blueprint).toBe(SAMPLE_PRODUCTS[0])
  expect(current().lightingPreset).toBe(SAMPLE_PRODUCTS[0].lightingPreset)
})
it('applies each part color and finish without mutating the blueprint', () => {
  const variant = current().blueprint.colorVariants[1]
  current().applyColorVariant(variant.id)
  expect(current().activeVariantId).toBe(variant.id)
  for (const { partId, ...values } of variant.partColors) expect(current().partOverrides[partId]).toEqual(values)
  expect(SAMPLE_PRODUCTS[0].parts[1].material.color).toBe('#c88635')
})
it('merges and clears material edits', () => {
  current().updatePartMaterial('front-label', { roughness: .2 })
  current().updatePartMaterial('front-label', { color: '#123456' })
  expect(current().partOverrides['front-label']).toEqual({ color: '#123456', roughness: .2 })
  current().resetMaterials()
  expect(current().partOverrides).toEqual({})
})
it('clamps explosion progress and stops playback on manual changes', () => {
  current().toggleExplodeAnimation()
  for (const [n, expected] of [[-1, 0], [.42, .42], [2, 1]]) {
    current().setExplodeProgress(n)
    expect(current().explodeProgress).toBe(expected)
    expect(current().isExplodeAnimating).toBe(false)
  }
})
it('focuses an exploded pin and clears focus on close', () => {
  const h = current().blueprint.hotspots[0]
  current().setExplodeProgress(1)
  current().selectHotspot(h.id)
  expect(current().activeHotspotId).toBe(h.id)
  expect(current().cameraFocusTarget).toEqual([.34, 1.35 + 1.48, .34])
  current().selectHotspot(null)
  expect(current().cameraFocusTarget).toBeNull()
})
it('resets customization and lighting when switching samples', () => {
  current().setExplodeProgress(1)
  current().selectSample(SAMPLE_PRODUCTS[1].id)
  expect(current().explodeProgress).toBe(0)
  expect(current().lightingPreset).toBe('luxury-dark')
})
