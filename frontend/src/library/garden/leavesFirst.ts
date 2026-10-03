import type { Camera, Mesh, Scene, WebGLRenderer, WebGLRenderTarget } from 'three'
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js'

// leaves live on this layer as well as the default one
export const LEAF_LAYER = 1

// draws the leaves depth-only first, so their full shading runs once per pixel however many cards overlap
export class LeavesFirstPass extends Pass {
  private scene: Scene
  private camera: Camera
  private leaves: Mesh[]

  constructor(scene: Scene, camera: Camera, leaves: Mesh[]) {
    super()
    this.scene = scene
    this.camera = camera
    this.leaves = leaves
    this.needsSwap = false
  }

  render(renderer: WebGLRenderer, _writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer)
    const kept = this.leaves.map((leaf) => leaf.material)
    for (const leaf of this.leaves) leaf.material = leaf.customDepthMaterial!
    this.camera.layers.set(LEAF_LAYER)
    renderer.render(this.scene, this.camera)
    this.leaves.forEach((leaf, i) => (leaf.material = kept[i]))
    this.camera.layers.set(0)
    // the colour clears again with the haze, the depth stays
    renderer.autoClearDepth = false
    renderer.render(this.scene, this.camera)
    renderer.autoClearDepth = true
  }
}
