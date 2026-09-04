// Helpers for the two canvas animations. The seeded random keeps reloads identical.
export type RGB = readonly [number, number, number]

export function makeRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}
