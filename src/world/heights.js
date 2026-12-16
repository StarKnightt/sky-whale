// A picture of the town from straight above that holds how high everything is. Blurred by its own mips it tells any
// surface how deep it sits between its neighbours, which is what makes narrow streets dark.
import * as THREE from 'three/webgpu';
import { wgslFn, positionWorld, vec4 } from 'three/tsl';

const BOX = { x: -360, z: -300, w: 720, d: 560 };

export const heightLib = wgslFn(/* wgsl */`
fn heightAnchor() -> f32 { return 0.0; }
fn skyView(h: texture_2d<f32>, s: sampler, wp: vec3f, n: vec3f) -> f32 {
  let uv = (wp.xz + n.xz * 1.6 - vec2f(${BOX.x.toFixed(1)}, ${BOX.z.toFixed(1)})) / vec2f(${BOX.w.toFixed(1)}, ${BOX.d.toFixed(1)});
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return 1.0; }
  let a = textureSampleLevel(h, s, uv, 2.6).r;
  let b = textureSampleLevel(h, s, uv + n.xz * 0.004, 3.7).r;
  let c = textureSampleLevel(h, s, uv + n.xz * 0.009, 4.8).r;
  // angle up to the average roof line at three distances
  let k = max(a - wp.y, 0.0) / 4.0 + max(b - wp.y, 0.0) / 8.0 + max(c - wp.y, 0.0) / 17.0;
  return 1.0 / (1.0 + k * 0.85);
}
`);

export class Heights {
  constructor(size = 1024) {
    this.size = size;
    this.rt = new THREE.RenderTarget(size, Math.round((size * BOX.d) / BOX.w), {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
  }

  get texture() { return this.rt.texture; }

  render(renderer, meshes) {
    const cam = new THREE.OrthographicCamera(-BOX.w / 2, BOX.w / 2, BOX.d / 2, -BOX.d / 2, 1, 900);
    cam.position.set(BOX.x + BOX.w / 2, 500, BOX.z + BOX.d / 2);
    cam.up.set(0, 0, -1);
    cam.lookAt(cam.position.x, 0, cam.position.z);
    const mat = new THREE.NodeMaterial();
    mat.side = THREE.DoubleSide;
    mat.fragmentNode = vec4(positionWorld.y, 0, 0, 1);
    const scene = new THREE.Scene();
    for (const m of meshes) {
      const c = new THREE.Mesh(m.geometry, mat);
      c.frustumCulled = false;
      c.matrixAutoUpdate = false;
      c.matrix.copy(m.matrixWorld);
      scene.add(c);
    }
    renderer.setRenderTarget(this.rt);
    renderer.setClearColor(0x000000, 1);
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
  }

  /** Bring the map back from the GPU, so free flight knows where the roofs are. */
  async readBack(renderer) {
    const w = this.rt.width, h = this.rt.height;
    const px = await renderer.readRenderTargetPixelsAsync(this.rt, 0, 0, w, h), row = px.length / h;
    const half = THREE.DataUtils.fromHalfFloat, data = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = half(px[j * row + i * 4]);
    this.at = (x, z) => {
      const i = Math.round(((x - BOX.x) / BOX.w) * w - 0.5), j = Math.round(((z - BOX.z) / BOX.d) * h - 0.5);
      return i < 0 || j < 0 || i >= w || j >= h ? 0 : data[j * w + i];
    };
  }
}
