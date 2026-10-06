import type { PlantForm } from '@/library/planted'

// how big the sapling is drawn for each form at each stage, as [width, height] of its built size; pots use the width alone
export const PLANTED_SIZE: Record<PlantForm, readonly (readonly [number, number])[]> = {
  tree: [[0.45, 0.45], [0.65, 0.65], [0.85, 0.85], [1.15, 1.15]],
  shrub: [[0.5, 0.3], [0.75, 0.45], [1.0, 0.6], [1.2, 0.7]],
  ground: [[0.5, 0.15], [0.8, 0.2], [1.1, 0.28], [1.4, 0.32]],
  pot: [[0.5, 0.5], [0.65, 0.65], [0.8, 0.8], [0.9, 0.9]],
}
