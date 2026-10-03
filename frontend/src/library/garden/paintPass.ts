import {
  DataTexture,
  HalfFloatType,
  LinearFilter,
  NearestFilter,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three'
import type { WebGLRenderer } from 'three'
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js'

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'

// the lit frame as it would reach the screen: tone mapped and sRGB encoded
const SCREEN = /* glsl */ `
  #include <tonemapping_pars_fragment>
  vec3 screen(vec3 lit) { return sRGBTransferOETF(vec4(NeutralToneMapping(lit), 1.0)).rgb; }
`

// the frame at the size of the painting: on sharp screens each pixel is the mean of a block; the alpha marks the leaves
const DOWN = /* glsl */ `
  uniform sampler2D tDiffuse;
  varying vec2 vUv;
  ${SCREEN}
  void main() {
    vec4 frame = texture2D(tDiffuse, vUv);
    gl_FragColor = vec4(screen(frame.rgb), frame.a);
  }
`

// colour gradients of the frame, packed as a structure tensor
const TENSOR = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 texel;
  varying vec2 vUv;
  vec3 at(float x, float y) { return texture2D(tDiffuse, vUv + texel * vec2(x, y)).rgb; }
  void main() {
    vec3 gx = (at(1.0, -1.0) + 2.0 * at(1.0, 0.0) + at(1.0, 1.0) - at(-1.0, -1.0) - 2.0 * at(-1.0, 0.0) - at(-1.0, 1.0)) * 0.25;
    vec3 gy = (at(-1.0, 1.0) + 2.0 * at(0.0, 1.0) + at(1.0, 1.0) - at(-1.0, -1.0) - 2.0 * at(0.0, -1.0) - at(1.0, -1.0)) * 0.25;
    gl_FragColor = vec4(dot(gx, gx), dot(gy, gy), dot(gx, gy), 1.0);
  }
`

const BLUR = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 direction;
  uniform float sigma;
  varying vec2 vUv;
  void main() {
    vec3 sum = vec3(0.0);
    float total = 0.0;
    for (int k = -8; k <= 8; k++) {
      float w = exp(-float(k * k) / (2.0 * sigma * sigma));
      sum += texture2D(tDiffuse, vUv + direction * float(k)).rgb * w;
      total += w;
    }
    gl_FragColor = vec4(sum / total, 1.0);
  }
`

// a small anisotropic Kuwahara with the sector weights read from a table: it settles noise and hard edges without smearing
const PAINT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tTensor;
  uniform sampler2D tWeights;
  uniform vec2 resolution;
  uniform float radius;
  varying vec2 vUv;

  const float HARDNESS = 4.0;
  const float SHARPNESS = 8.0;
  const float ANISOTROPY = 1.0;

  #define ADD(k, w) m[k] += vec4(c * w, w); s[k] += c * c * w;

  void main() {
    vec3 g = texture2D(tTensor, vUv).xyz;
    float root = sqrt(max(0.0, (g.x - g.y) * (g.x - g.y) + 4.0 * g.z * g.z));
    float lambda1 = 0.5 * (g.x + g.y + root);
    float lambda2 = 0.5 * (g.x + g.y - root);
    vec2 d = vec2(lambda1 - g.x, -g.z);
    vec2 t = length(d) > 1e-7 ? normalize(d) : vec2(0.0, 1.0);
    float A = lambda1 + lambda2 > 1e-7 ? (lambda1 - lambda2) / (lambda1 + lambda2) : 0.0;

    // the leaves take a wider brush than the house
    float r = radius * (1.6 - 0.6 * texture2D(tDiffuse, vUv).a);
    float a = r * clamp((ANISOTROPY + A) / ANISOTROPY, 0.1, 2.0);
    float b = r * clamp(ANISOTROPY / (ANISOTROPY + A), 0.1, 2.0);
    mat2 SR = mat2(0.5 / a, 0.0, 0.0, 0.5 / b) * mat2(t.x, -t.y, t.y, t.x);
    int maxX = int(sqrt(a * a * t.x * t.x + b * b * t.y * t.y));
    int maxY = int(sqrt(a * a * t.y * t.y + b * b * t.x * t.x));

    vec4 m[8];
    vec3 s[8];
    for (int k = 0; k < 8; k++) { m[k] = vec4(0.0); s[k] = vec3(0.0); }
    vec2 texel = 1.0 / resolution;

    for (int y = -maxY; y <= maxY; y++) {
      for (int x = -maxX; x <= maxX; x++) {
        vec2 o = vec2(float(x), float(y));
        vec2 v = SR * o;
        if (dot(v, v) > 0.25) continue;
        vec3 c = texture2D(tDiffuse, vUv + o * texel).rgb;
        // the table holds sectors 0 to 3; the opposite point gives 4 to 7
        vec4 w = texture2D(tWeights, v + 0.5);
        ADD(0, w.x) ADD(1, w.y) ADD(2, w.z) ADD(3, w.w)
        w = texture2D(tWeights, 0.5 - v);
        ADD(4, w.x) ADD(5, w.y) ADD(6, w.z) ADD(7, w.w)
      }
    }

    vec4 result = vec4(0.0);
    for (int k = 0; k < 8; k++) {
      if (m[k].w <= 0.0) continue;
      vec3 mean = m[k].rgb / m[k].w;
      vec3 variance = abs(s[k] / m[k].w - mean * mean);
      float wk = 1.0 / (1.0 + pow(HARDNESS * 1000.0 * (variance.r + variance.g + variance.b), 0.5 * SHARPNESS));
      result += vec4(mean * wk, wk);
    }
    vec3 colour = result.w > 0.0 ? result.rgb / result.w : texture2D(tDiffuse, vUv).rgb;
    gl_FragColor = vec4(colour, 1.0);
  }
`

// the painting scaled up to the screen along the edges of the frame, with the frame's own fine detail and the colour grade
const FINISH = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tDown;
  uniform sampler2D tPaint;
  uniform vec2 paintSize;
  uniform float saturation;
  uniform vec3 lightTint;
  uniform vec3 shadeTint;
  uniform vec3 liftTint;
  varying vec2 vUv;
  ${SCREEN}

  const float EDGE = 0.1;
  const float DETAIL = 0.85;

  // the season sets the tint of the lights and of the shade
  vec3 grade(vec3 c) {
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, saturation);
    c *= mix(shadeTint, lightTint, smoothstep(0.1, 0.8, l));
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.25);
    c += liftTint * (1.0 - l) * (1.0 - l);
    return c;
  }

  void main() {
    vec4 lit = texture2D(tDiffuse, vUv);
    vec3 frame = screen(lit.rgb);
    // the four painted pixels around this one, weighted by distance and by how far the frame agrees there
    vec2 p = vUv * paintSize - 0.5;
    vec2 i = floor(p);
    vec2 f = p - i;
    vec4 sum = vec4(0.0);
    vec3 soft = vec3(0.0);
    for (int y = 0; y < 2; y++) {
      for (int x = 0; x < 2; x++) {
        vec2 uv = (i + vec2(float(x), float(y)) + 0.5) / paintSize;
        vec3 near = texture2D(tDown, uv).rgb;
        float w = (x == 0 ? 1.0 - f.x : f.x) * (y == 0 ? 1.0 - f.y : f.y);
        soft += near * w;
        vec3 d = frame - near;
        w *= exp(-dot(d, d) / (2.0 * EDGE * EDGE));
        sum += vec4(texture2D(tPaint, uv).rgb * w, w);
      }
    }
    vec3 colour = sum.w > 1e-5 ? sum.rgb / sum.w : texture2D(tPaint, vUv).rgb;
    // on sharp screens the detail finer than the painting comes back from the frame, less of it on the leaves
    colour += (frame - soft) * DETAIL * mix(0.45, 1.0, smoothstep(0.5, 1.0, lit.a));

    colour = grade(colour);
    vec2 q = vUv - 0.5;
    colour *= 1.0 - 0.1 * dot(q, q);
    gl_FragColor = vec4(colour, 1.0);
  }
`

const RADIUS = 2.0
const SMOOTH = 2.0

// the polynomial sector weights of the Kuwahara filter, tabled over the unit disc for sectors 0 to 3
function weightTable(radius: number): DataTexture {
  const n = 64
  const data = new Uint8Array(n * n * 4)
  const zeta = 2 / radius
  const sz = Math.sin(0.58)
  const eta = (zeta + Math.cos(0.58)) / (sz * sz)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const vx = (i + 0.5) / n - 0.5
      const vy = (j + 0.5) / n - 0.5
      const rx = 0.70710678 * (vx - vy)
      const ry = 0.70710678 * (vx + vy)
      const vxx = zeta - eta * vx * vx
      const vyy = zeta - eta * vy * vy
      const rxx = zeta - eta * rx * rx
      const ryy = zeta - eta * ry * ry
      const w = [vy + vxx, ry + rxx, -vx + vyy, -rx + ryy, -vy + vxx, -ry + rxx, vx + vyy, rx + ryy].map((z) => Math.max(0, z) ** 2)
      const sum = w.reduce((a, b) => a + b, 0)
      const gauss = Math.exp(-3.125 * (vx * vx + vy * vy)) / Math.max(sum, 1e-6)
      for (let k = 0; k < 4; k++) data[(j * n + i) * 4 + k] = Math.round(w[k] * gauss * 255)
    }
  }
  const texture = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType)
  texture.minFilter = LinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

const target = (type: typeof HalfFloatType | typeof UnsignedByteType) =>
  new WebGLRenderTarget(1, 1, { type, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter })

// turns the rendered frame into the garden's painted look
export class PaintPass extends Pass {
  // the painting is made at the size of the screen in CSS pixels, so strokes and cost stay the same on sharp screens
  private down = target(UnsignedByteType)
  private tensor = target(HalfFloatType)
  private scratch = target(HalfFloatType)
  private paint = target(HalfFloatType)
  private weights = weightTable(RADIUS)
  private quad = new FullScreenQuad()
  private size = new Vector2(1, 1)
  private downMaterial = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: DOWN, uniforms: { tDiffuse: { value: null } } })
  private tensorMaterial = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: TENSOR,
    uniforms: { tDiffuse: { value: this.down.texture }, texel: { value: new Vector2() } },
  })
  private blurMaterial = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: BLUR,
    uniforms: { tDiffuse: { value: null }, direction: { value: new Vector2() }, sigma: { value: SMOOTH } },
  })
  private paintMaterial = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: PAINT,
    uniforms: {
      tDiffuse: { value: this.down.texture },
      tTensor: { value: this.tensor.texture },
      tWeights: { value: this.weights },
      resolution: { value: new Vector2() },
      radius: { value: RADIUS },
    },
  })
  private finishMaterial = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FINISH,
    uniforms: {
      tDiffuse: { value: null },
      tDown: { value: this.down.texture },
      tPaint: { value: this.paint.texture },
      paintSize: { value: new Vector2() },
      saturation: { value: 1 },
      lightTint: { value: new Vector3(1, 1, 1) },
      shadeTint: { value: new Vector3(1, 1, 1) },
      liftTint: { value: new Vector3() },
    },
  })
  private pixelRatio: number

  constructor(pixelRatio: number) {
    super()
    this.pixelRatio = pixelRatio
  }

  setSize(width: number, height: number) {
    const w = Math.max(1, Math.min(width, Math.round(width / this.pixelRatio)))
    const h = Math.max(1, Math.min(height, Math.round(height / this.pixelRatio)))
    this.size.set(w, h)
    for (const t of [this.down, this.tensor, this.scratch, this.paint]) t.setSize(w, h)
    this.tensorMaterial.uniforms.texel.value.set(1 / w, 1 / h)
    this.paintMaterial.uniforms.resolution.value.set(w, h)
    this.finishMaterial.uniforms.paintSize.value.set(w, h)
  }

  setGrade(saturation: number, lightTint: Vector3, shadeTint: Vector3, liftTint: Vector3) {
    const u = this.finishMaterial.uniforms
    u.saturation.value = saturation
    u.lightTint.value.copy(lightTint)
    u.shadeTint.value.copy(shadeTint)
    u.liftTint.value.copy(liftTint)
  }

  render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
    this.downMaterial.uniforms.tDiffuse.value = readBuffer.texture
    this.draw(renderer, this.downMaterial, this.down)
    this.draw(renderer, this.tensorMaterial, this.tensor)
    this.blurMaterial.uniforms.tDiffuse.value = this.tensor.texture
    this.blurMaterial.uniforms.direction.value.set(1 / this.size.x, 0)
    this.draw(renderer, this.blurMaterial, this.scratch)
    this.blurMaterial.uniforms.tDiffuse.value = this.scratch.texture
    this.blurMaterial.uniforms.direction.value.set(0, 1 / this.size.y)
    this.draw(renderer, this.blurMaterial, this.tensor)
    this.draw(renderer, this.paintMaterial, this.paint)
    this.finishMaterial.uniforms.tDiffuse.value = readBuffer.texture
    this.draw(renderer, this.finishMaterial, this.renderToScreen ? null : writeBuffer)
  }

  dispose() {
    for (const t of [this.down, this.tensor, this.scratch, this.paint]) t.dispose()
    this.weights.dispose()
    for (const m of [this.downMaterial, this.tensorMaterial, this.blurMaterial, this.paintMaterial, this.finishMaterial]) m.dispose()
    this.quad.dispose()
  }

  private draw(renderer: WebGLRenderer, material: ShaderMaterial, target: WebGLRenderTarget | null) {
    this.quad.material = material
    renderer.setRenderTarget(target)
    this.quad.render(renderer)
  }
}
