// The ground: one warped grid, fine under the town and coarse out to the mountains, and the coast map the sea reads.
import * as THREE from 'three/webgpu';
import { wgslFn, texture, sampler, positionWorld, normalWorld, uv } from 'three/tsl';
import { config } from '../config.js';
import { U } from '../core/uniforms.js';
import { clamp, smoothstep } from '../core/math.js';
import { skyLib, shadowLib, lightInputs, LIGHT_PARAMS } from '../sky/lib.js';
import { heightLib } from './heights.js';
import { groundHeight, inland, wildness, breakwaterDistance, openness } from './land.js';

const CENTRE = { x: -20, z: -30 };
/** even spacing near the middle, opening out to kilometres at the rim */
const warp = (u, near, far) => near * u + Math.sign(u) * (far - near) * Math.pow(Math.abs(u), 5);

function terrainGeometry() {
  const nx = Math.round(560 * config.terrain), nz = Math.round(440 * config.terrain);
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
  const info = new Float32Array((nx + 1) * (nz + 1) * 2);
  const index = [];
  let o = 0, q = 0;
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = CENTRE.x + warp((i / nx) * 2 - 1, 470, 7200), z = CENTRE.z + warp((j / nz) * 2 - 1, 360, 6000);
      pos[o++] = x;
      pos[o++] = groundHeight(x, z);
      pos[o++] = z;
      info[q++] = wildness(x, z);
      info[q++] = inland(x, z);
    }
  }
  const row = nx + 1;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      // nothing to draw under deep water
      if (pos[a * 3 + 1] < -9 && pos[b * 3 + 1] < -9 && pos[c * 3 + 1] < -9 && pos[d * 3 + 1] < -9) continue;
      if ((i + j) & 1) index.push(a, c, b, b, c, d); else index.push(a, c, d, a, d, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(info, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const groundShade = wgslFn(/* wgsl */`
fn groundShade(wp: vec3f, nrm: vec3f, info: vec2f, cam: vec3f, hmap: texture_2d<f32>, nz: texture_2d<f32>, sr: sampler, ${LIGHT_PARAMS}) -> vec4f {
  let toEye = cam - wp;
  let dist = length(toEye);
  let V = toEye / dist;
  var n = normalize(nrm);
  let wild = info.x;
  let d = info.y;
  let near = 1.0 - smoothstep(120.0, 420.0, dist);
  let a = textureSample(nz, sr, wp.xz * 0.0113);
  let b = textureSample(nz, sr, wp.xz * 0.071);
  let c = textureSample(nz, sr, wp.xz * 0.39);
  let cx = textureSample(nz, sr, wp.xz * 0.071 + vec2f(0.008, 0.0));
  let cz = textureSample(nz, sr, wp.xz * 0.071 + vec2f(0.0, 0.008));
  // rock is read across its face, not from above
  let w = abs(n);
  let sideUV = select(wp.zy, wp.xy, w.z > w.x);
  let fine = 1.0 - smoothstep(60.0, 340.0, dist);
  let bend = textureSample(nz, sr, sideUV * 0.0067).rg;
  let ruv = sideUV * vec2f(0.0173, 0.031) + bend * 0.5;
  let r1 = textureSample(nz, sr, ruv);
  let suv = sideUV.yx * vec2f(0.083, 0.061) + bend.yx * 0.7;
  let r2 = mix(vec4f(0.5, 0.45, 0.4, 0.5), textureSample(nz, sr, suv), fine);
  let r1x = mix(r2, textureSample(nz, sr, suv + vec2f(0.008, 0.0)), fine);
  let r1y = mix(r2, textureSample(nz, sr, suv + vec2f(0.0, 0.008)), fine);
  let far1 = textureSample(nz, sr, wp.xz * 0.0019);

  // dry scrub: dark olive bushes over straw-coloured grass
  let cover = smoothstep(0.28, 0.5, a.r * 0.5 + b.r * 0.34 + c.a * 0.24 + far1.r * 0.22 - 0.12);
  let straw = mix(vec3f(0.2, 0.155, 0.07), vec3f(0.135, 0.125, 0.05), b.g);
  let bush = mix(vec3f(0.028, 0.038, 0.013), vec3f(0.07, 0.078, 0.026), c.r * 0.7 + b.a * 0.4);
  var ground = mix(straw, bush, cover * 0.92) * (0.78 + 0.4 * c.a);
  // terrace walls run level across the slope
  let wall = wild * (1.0 - smoothstep(0.6, 0.8, n.y)) * step(d, 480.0) * smoothstep(50.0, 70.0, d);
  ground = mix(ground, vec3f(0.17, 0.14, 0.1) * (0.6 + 0.7 * c.r), wall * 0.6);
  // the town's own ground: trodden earth and old paving
  let seam = 1.0 - smoothstep(0.0, 0.1, c.b);
  var paved = mix(vec3f(0.33, 0.27, 0.2), vec3f(0.24, 0.2, 0.155), b.r) * (0.72 + 0.5 * c.r) * (1.0 - seam * 0.3 * near);
  ground = mix(paved, ground, smoothstep(0.25, 0.75, wild + (b.r - 0.5) * 0.5));

  // rock: warm grey beds, dark in the cracks, stained down its face
  let crack = 1.0 - smoothstep(0.03, 0.2, r1.b);
  // beds of rock run nearly level and tilt a little to the west
  let bed = textureSample(nz, sr, vec2f(sideUV.x * 0.0031, (wp.y + wp.x * 0.07) * 0.021) + bend * 0.12).r;
  var rock = mix(vec3f(0.15, 0.12, 0.095), vec3f(0.36, 0.29, 0.215), smoothstep(0.3, 0.7, bed * 0.6 + r1.r * 0.4) * 0.75 + (r2.r - 0.4) * 0.5);
  rock = mix(rock, vec3f(0.13, 0.115, 0.1), smoothstep(0.5, 0.75, r1.g) * 0.6);
  rock *= (0.7 + 0.5 * r2.r) * (1.0 - crack * 0.4 * fine);
  // scrub hangs on wherever there is a ledge
  rock = mix(rock, bush * 1.2, smoothstep(0.52, 0.66, r1.g * 0.5 + bed * 0.3 + b.r * 0.25) * 0.8);
  // from afar a wooded slope is a field of round crowns, each with a light and a dark side
  let woods = smoothstep(150.0, 420.0, dist) * wild;
  let tall = smoothstep(0.82, 0.62, n.y);
  let cuv = wp.xz * 0.031 + bend * 0.05;
  let cuv2 = sideUV * vec2f(0.031, 0.026) + bend * 0.05;
  let cr = mix(textureSample(nz, sr, cuv), textureSample(nz, sr, cuv2), tall);
  let crx = mix(textureSample(nz, sr, cuv + vec2f(0.006, 0.0)).a, textureSample(nz, sr, cuv2 + vec2f(0.006, 0.0)).a, tall);
  let crz = mix(textureSample(nz, sr, cuv + vec2f(0.0, 0.006)).a, textureSample(nz, sr, cuv2 - vec2f(0.0, 0.006)).a, tall);
  ground = mix(ground, mix(vec3f(0.03, 0.042, 0.016), vec3f(0.078, 0.085, 0.034), cr.a) * (0.6 + 0.7 * smoothstep(0.25, 0.65, cr.a)), woods * smoothstep(0.35, 0.6, far1.r * 0.5 + a.r * 0.35 + cr.r * 0.25 + 0.08));
  let high = max(smoothstep(330.0, 800.0, d), smoothstep(90.0, 170.0, wp.y));
  let steep = smoothstep(mix(0.78, 0.36, high), mix(0.56, 0.14, high), n.y + (b.r - 0.5) * 0.2 + (cr.r - 0.5) * 0.3 * high) * smoothstep(0.1, 0.5, wild);
  // the big faces far off are ribbed from top to bottom by old gullies
  let rib = textureSample(nz, sr, sideUV * vec2f(0.016, 0.0035) + bend * 0.2);
  rock = mix(rock, mix(vec3f(0.095, 0.088, 0.082), vec3f(0.2, 0.175, 0.15), smoothstep(0.25, 0.7, rib.r * 0.6 + r1.r * 0.4)), high);
  var col = mix(ground, rock, steep);
  // sand, darker where the last wave has been
  let sandy = smoothstep(106.0, 118.0, wp.x) * (1.0 - smoothstep(318.0, 360.0, wp.x)) * (1.0 - smoothstep(30.5, 33.0, d));
  var sand = mix(vec3f(0.5, 0.385, 0.24), vec3f(0.42, 0.32, 0.2), b.r) * (0.86 + 0.22 * c.a);
  sand *= 1.0 - smoothstep(0.55, 0.7, b.a) * 0.12;
  let wet = 1.0 - smoothstep(0.35, 0.95, wp.y + (b.r - 0.5) * 0.5);
  sand = mix(sand, vec3f(0.17, 0.125, 0.08), wet * 0.85);
  col = mix(col, sand, sandy);
  // weed and wet rock at the tide line
  let tide = (1.0 - smoothstep(0.5, 1.7, wp.y + (b.r - 0.5))) * (1.0 - sandy);
  col = mix(col, vec3f(0.03, 0.03, 0.018), tide * 0.85);

  let t1 = normalize(cross(vec3f(0.0, 1.0, 0.03), n));
  let t2 = cross(n, t1);
  let bump = mix(vec2f(cx.r - b.r, cz.r - b.r) * 2.2, vec2f(r1x.r - r2.r, r1y.r - r2.r) * 3.6, steep);
  n = normalize(n - (t1 * bump.x + t2 * bump.y) * near * (1.0 - sandy * 0.75));
  n = normalize(n - (t1 * (crx - cr.a) + t2 * (crz - cr.a)) * 3.4 * woods * (1.0 - steep));

  let sunlit = sunAt(wp + normalize(nrm) * 0.5, 1.6, smat, smap, sh, wmat, wmap, vol, sv);
  let wrap = clamp((dot(n, SUN) + 0.12 * cover) / (1.0 + 0.12 * cover), 0.0, 1.0);
  let open = skyView(hmap, sr, wp, vec3f(0.0));
  let amb = mix(GNDAMB, SKYAMB, n.y * 0.5 + 0.5) * (0.2 + 0.8 * open) + vec3f(0.05, 0.03, 0.016) * (1.0 - open);
  var out = col * (SUNCOL * wrap * sunlit * 0.9 + amb * 0.86);
  // wet sand mirrors the sky at a low angle
  let F = pow(1.0 - max(dot(n, V), 0.0), 5.0);
  out += atmos(reflect(-V, vec3f(0.0, 1.0, 0.0)) * vec3f(1.0, 1.0, 1.0)) * F * wet * sandy * 0.7;
  out = aerial(out, cam, wp);
  return vec4f(out, 2.0 + log(max(dist, 1.0)));
}
`, [skyLib, shadowLib, heightLib]);

export function buildTerrain(deps) {
  const mat = new THREE.NodeMaterial();
  const nz = texture(deps.noise2D);
  mat.fragmentNode = groundShade({ wp: positionWorld, nrm: normalWorld, info: uv(), cam: U.camPos, hmap: texture(deps.heights), nz, sr: sampler(nz), ...lightInputs(deps) });
  const mesh = new THREE.Mesh(terrainGeometry(), mat);
  mesh.frustumCulled = false;
  return mesh;
}


/** RGBA half float: ground height, distance out from the shore, rockiness, openness to the waves. */
export function buildCoastMap() {
  const N = 512;
  const box = new THREE.Vector4(-700, -260, 1400, 900);
  const data = new Uint16Array(N * N * 4);
  const half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = box.x + ((i + 0.5) / N) * box.z, z = box.y + ((j + 0.5) / N) * box.w;
      const d = inland(x, z);
      const off = Math.min(-d, breakwaterDistance(x, z) - 7.5);
      const rocky = clamp(smoothstep(-150, -176, x) + smoothstep(345, 400, x));
      const k = (j * N + i) * 4;
      data[k] = half(d < 0 ? groundHeight(x, z) : Math.max(groundHeight(x, z), 0.2));
      data[k + 1] = half(off);
      data[k + 2] = half(rocky);
      data[k + 3] = half(openness(x, z));
    }
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return { texture: t, box };
}
