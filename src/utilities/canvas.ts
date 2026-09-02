// Helpers shared by the two canvas animations. The seeded random keeps every reload identical.
// 两个 canvas 动画共用的工具。带种子的随机数保证每次刷新画面一致。
export type RGB = readonly [number, number, number]

export function makeRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}
