import { HalfFloatType, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget } from 'three'
import type { WebGLRenderer } from 'three'
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js'

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'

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

// anisotropic Kuwahara with polynomial sector weights, then bristle marks along the flow and the colour grade
const PAINT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tTensor;
  uniform vec2 resolution;
  uniform float radius;
  uniform float stride;
  uniform float strokes;
  uniform float saturation;
  uniform vec3 lightTint;
  uniform vec3 shadeTint;
  uniform vec3 liftTint;
  varying vec2 vUv;

  const float HARDNESS = 4.0;
  const float SHARPNESS = 8.0;
  const float ANISOTROPY = 1.0;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }

  // the season sets the tint of the lights and of the shade
  vec3 grade(vec3 c) {
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, saturation);
    c *= mix(shadeTint, lightTint, smoothstep(0.1, 0.8, l));
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.15);
    c += liftTint * (1.0 - l) * (1.0 - l);
    return c;
  }

  void main() {
    vec3 g = texture2D(tTensor, vUv).xyz;
    float root = sqrt(max(0.0, (g.x - g.y) * (g.x - g.y) + 4.0 * g.z * g.z));
    float lambda1 = 0.5 * (g.x + g.y + root);
    float lambda2 = 0.5 * (g.x + g.y - root);
    vec2 d = vec2(lambda1 - g.x, -g.z);
    vec2 t = length(d) > 1e-7 ? normalize(d) : vec2(0.0, 1.0);
    float A = lambda1 + lambda2 > 1e-7 ? (lambda1 - lambda2) / (lambda1 + lambda2) : 0.0;

    float a = radius * clamp((ANISOTROPY + A) / ANISOTROPY, 0.1, 2.0);
    float b = radius * clamp(ANISOTROPY / (ANISOTROPY + A), 0.1, 2.0);
    mat2 SR = mat2(0.5 / a, 0.0, 0.0, 0.5 / b) * mat2(t.x, -t.y, t.y, t.x);
    int maxX = int(sqrt(a * a * t.x * t.x + b * b * t.y * t.y) / stride);
    int maxY = int(sqrt(a * a * t.y * t.y + b * b * t.x * t.x) / stride);

    float zeta = 2.0 / radius;
    float sz = sin(0.58);
    float eta = (zeta + cos(0.58)) / (sz * sz);
    vec4 m[8];
    vec3 s[8];
    for (int k = 0; k < 8; k++) { m[k] = vec4(0.0); s[k] = vec3(0.0); }
    vec2 texel = 1.0 / resolution;
    // on sharp screens each sample reads the mean of a 2 by 2 block, so the filter costs about what it does at 1x
    vec2 shift = vec2(0.5 * (stride - 1.0));

    for (int y = -maxY; y <= maxY; y++) {
      for (int x = -maxX; x <= maxX; x++) {
        vec2 o = vec2(float(x), float(y)) * stride;
        vec2 v = SR * o;
        if (dot(v, v) > 0.25) continue;
        vec3 c = clamp(texture2D(tDiffuse, vUv + (o + shift) * texel).rgb, 0.0, 1.0);
        float w[8];
        float sum = 0.0;
        float vxx = zeta - eta * v.x * v.x;
        float vyy = zeta - eta * v.y * v.y;
        float z;
        z = max(0.0, v.y + vxx); w[0] = z * z; sum += w[0];
        z = max(0.0, -v.x + vyy); w[2] = z * z; sum += w[2];
        z = max(0.0, -v.y + vxx); w[4] = z * z; sum += w[4];
        z = max(0.0, v.x + vyy); w[6] = z * z; sum += w[6];
        vec2 r = 0.70710678 * vec2(v.x - v.y, v.x + v.y);
        vxx = zeta - eta * r.x * r.x;
        vyy = zeta - eta * r.y * r.y;
        z = max(0.0, r.y + vxx); w[1] = z * z; sum += w[1];
        z = max(0.0, -r.x + vyy); w[3] = z * z; sum += w[3];
        z = max(0.0, -r.y + vxx); w[5] = z * z; sum += w[5];
        z = max(0.0, r.x + vyy); w[7] = z * z; sum += w[7];
        float gauss = exp(-3.125 * dot(v, v)) / max(sum, 1e-6);
        for (int k = 0; k < 8; k++) {
          float wk = w[k] * gauss;
          m[k] += vec4(c * wk, wk);
          s[k] += c * c * wk;
        }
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

    // bristle marks: noise smeared along the local stroke direction
    float bristle = 0.0;
    for (int k = -6; k <= 6; k++) bristle += noise((gl_FragCoord.xy + t * float(k) * 1.5) * 0.55);
    bristle = bristle / 13.0 - 0.5;
    colour *= 1.0 + bristle * strokes * (0.6 + 0.4 * A);

    colour = grade(colour);
    colour += (hash(floor(gl_FragCoord.xy / 1.5)) - 0.5) * 0.018;
    vec2 q = vUv - 0.5;
    colour *= 1.0 - 0.26 * dot(q, q);
    gl_FragColor = vec4(colour, 1.0);
  }
`

const RADIUS = 5.5
const SMOOTH = 2.5
const STROKES = 0.35

// turns the rendered frame into the garden's painted look
export class PaintPass extends Pass {
  private tensor = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })
  private scratch = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })
  private quad = new FullScreenQuad()
  private size = new Vector2(1, 1)
  private tensorMaterial = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: TENSOR,
    uniforms: { tDiffuse: { value: null }, texel: { value: new Vector2() } },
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
      tDiffuse: { value: null },
      tTensor: { value: this.tensor.texture },
      resolution: { value: new Vector2() },
      radius: { value: RADIUS },
      stride: { value: 1 },
      strokes: { value: STROKES },
      saturation: { value: 1 },
      lightTint: { value: new Vector3(1, 1, 1) },
      shadeTint: { value: new Vector3(1, 1, 1) },
      liftTint: { value: new Vector3() },
    },
  })

  // strokes grow slower than the pixel density, so sharp screens keep more detail
  constructor(pixelRatio: number) {
    super()
    this.paintMaterial.uniforms.radius.value = RADIUS * Math.sqrt(pixelRatio)
    this.paintMaterial.uniforms.stride.value = pixelRatio >= 1.5 ? 2 : 1
    this.blurMaterial.uniforms.sigma.value = SMOOTH * Math.sqrt(pixelRatio)
  }

  setSize(width: number, height: number) {
    this.size.set(width, height)
    this.tensor.setSize(width, height)
    this.scratch.setSize(width, height)
    this.tensorMaterial.uniforms.texel.value.set(1 / width, 1 / height)
    this.paintMaterial.uniforms.resolution.value.set(width, height)
  }

  setGrade(saturation: number, lightTint: Vector3, shadeTint: Vector3, liftTint: Vector3) {
    const u = this.paintMaterial.uniforms
    u.saturation.value = saturation
    u.lightTint.value.copy(lightTint)
    u.shadeTint.value.copy(shadeTint)
    u.liftTint.value.copy(liftTint)
  }

  render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
    this.tensorMaterial.uniforms.tDiffuse.value = readBuffer.texture
    this.draw(renderer, this.tensorMaterial, this.tensor)
    this.blurMaterial.uniforms.tDiffuse.value = this.tensor.texture
    this.blurMaterial.uniforms.direction.value.set(1 / this.size.x, 0)
    this.draw(renderer, this.blurMaterial, this.scratch)
    this.blurMaterial.uniforms.tDiffuse.value = this.scratch.texture
    this.blurMaterial.uniforms.direction.value.set(0, 1 / this.size.y)
    this.draw(renderer, this.blurMaterial, this.tensor)
    this.paintMaterial.uniforms.tDiffuse.value = readBuffer.texture
    this.draw(renderer, this.paintMaterial, this.renderToScreen ? null : writeBuffer)
  }

  dispose() {
    this.tensor.dispose()
    this.scratch.dispose()
    this.tensorMaterial.dispose()
    this.blurMaterial.dispose()
    this.paintMaterial.dispose()
    this.quad.dispose()
  }

  private draw(renderer: WebGLRenderer, material: ShaderMaterial, target: WebGLRenderTarget | null) {
    this.quad.material = material
    renderer.setRenderTarget(target)
    this.quad.render(renderer)
  }
}
