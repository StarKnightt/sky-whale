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
  let far1 = textureSample(nz, sr, wp.xz * 0.0019);

  // maquis: dark olive scrub nearly everywhere, straw grass only where it opens up
  let cover = smoothstep(0.2, 0.42, a.r * 0.5 + b.r * 0.34 + c.a * 0.24 + far1.r * 0.22 - 0.12);
  let straw = mix(vec3f(0.17, 0.128, 0.06), vec3f(0.115, 0.1, 0.043), b.g);
  let bush = mix(vec3f(0.02, 0.026, 0.01), vec3f(0.056, 0.058, 0.021), c.r * 0.7 + b.a * 0.4);
  var ground = mix(straw, bush, cover * 0.95) * (0.7 + 0.5 * c.a);
  // ---- open hillside: never one green. Oak wood, broom, dry grass and bare earth lie in patches with ragged borders,
  // cut by old terrace walls and goat tracks, with the rock showing through where the soil has gone.
  let p1 = textureSample(nz, sr, wp.xz * 0.0047 + vec2f(0.37, 0.11));
  let p2 = textureSample(nz, sr, wp.xz * 0.0187 + vec2f(0.71, 0.53));
  let patchA = p1.r * 0.55 + a.r * 0.27 + p2.r * 0.2;
  let patchB = p1.a * 0.5 + a.a * 0.28 + p2.g * 0.24;
  let back = smoothstep(380.0, 900.0, d);
  let oak = smoothstep(0.45, 0.51, patchA + back * 0.06);
  let broom = smoothstep(0.52, 0.58, patchB) * (1.0 - oak);
  let dry = smoothstep(0.43, 0.36, patchB) * (1.0 - oak) * (1.0 - back * 0.6);
  // crowns and tufts, seen from any way: their tops catch the sun, the gaps between them are dark
  let cuv = wp.xz * 0.031 + bend * 0.05;
  let cuv2 = sideUV * vec2f(0.031, 0.026) + bend * 0.05;
  let tall = smoothstep(0.82, 0.62, n.y);
  let toSun = vec2f(SUN.x, SUN.z) * 0.052;
  let cr = mix(textureSample(nz, sr, cuv), textureSample(nz, sr, cuv2), tall);
  let cs = mix(textureSample(nz, sr, cuv + toSun), textureSample(nz, sr, cuv2 + toSun), tall);
  let fr = textureSample(nz, sr, wp.xz * 0.093 + vec2f(0.2, 0.6));
  let fs = textureSample(nz, sr, wp.xz * 0.093 + vec2f(0.2, 0.6) + toSun * 1.6);
  let crown = cr.r * 0.62 + fr.r * 0.38;
  let side1 = clamp(0.5 + ((cr.r - cs.r) * 2.6 + (fr.r - fs.r) * 1.5), 0.0, 1.0);
  let tuft = smoothstep(0.3, 0.66, crown);
  var cloth = mix(vec3f(0.026, 0.035, 0.013), vec3f(0.062, 0.068, 0.023), p2.a);
  cloth = mix(cloth, vec3f(0.013, 0.02, 0.008), oak * 0.85);
  cloth = mix(cloth, vec3f(0.098, 0.094, 0.022), broom * (0.35 + 0.6 * fr.g));
  let earth = mix(vec3f(0.17, 0.126, 0.068), vec3f(0.13, 0.108, 0.07), fr.a);
  // in the open the plants stand apart and the ground shows between them
  let gaps = smoothstep(0.42, 0.3, crown + oak * 0.25 - dry * 0.2 - broom * 0.03 + back * 0.06);
  var hillside = mix(cloth * mix(0.35, 1.75, tuft), earth * (0.75 + 0.5 * c.r), gaps * (1.0 - oak * 0.85));
  // goat tracks and a cart road, winding
  let way = min(abs(p1.g * 0.6 + a.g * 0.14 + p2.r * 0.03 - 0.36), abs(p1.b * 0.5 + p1.r * 0.3 + p2.a * 0.04 - 0.47) * 1.3);
  let track = (1.0 - smoothstep(0.0025, 0.0065, way)) * (1.0 - oak * 0.6);
  hillside = mix(hillside, vec3f(0.24, 0.195, 0.135) * (0.8 + 0.4 * c.a), track * 0.8);
  // bones of rock through the soil
  let bone = smoothstep(0.64, 0.72, p2.g * 0.5 + fr.r * 0.2 + a.a * 0.32 + (1.0 - n.y) * 0.16);
  hillside = mix(hillside, mix(vec3f(0.085, 0.078, 0.07), vec3f(0.19, 0.168, 0.142), fr.r) * (0.6 + 0.8 * c.r), bone * 0.85);
  let relief = mix(0.34, 1.62, side1);
  ground = mix(ground, hillside * relief, wild * smoothstep(30.0, 110.0, dist));
  // dry-stone terraces follow the contours in patches, with a row of vines on each
  let patchy = smoothstep(0.44, 0.52, a.g * 0.35 + far1.a * 0.4 + p1.a * 0.25) * wild * smoothstep(60.0, 100.0, d) * (1.0 - smoothstep(330.0, 470.0, d)) * (1.0 - oak * 0.7);
  let level = (wp.y + (b.r - 0.5) * 1.6 + (a.r - 0.5) * 3.0) / 3.4;
  let lf = fract(level);
  let stone = smoothstep(0.0, 0.05, lf) * (1.0 - smoothstep(0.24, 0.32, lf));
  let vines = mix(vec3f(0.05, 0.062, 0.016), vec3f(0.15, 0.122, 0.06), smoothstep(0.42, 0.78, lf)) * (0.45 + 1.0 * fr.r) * mix(0.6, 1.3, side1);
  ground = mix(ground, vines, patchy * 0.8);
  ground = mix(ground, vec3f(0.25, 0.212, 0.16) * (0.45 + 0.9 * c.r), stone * patchy * 0.85 * smoothstep(0.25, 0.5, p2.r + 0.12) * (1.0 - smoothstep(500.0, 1200.0, dist)));
  // the town's own ground: trodden earth and old paving
  let seam = 1.0 - smoothstep(0.0, 0.1, c.b);
  var paved = mix(vec3f(0.33, 0.27, 0.2), vec3f(0.24, 0.2, 0.155), b.r) * (0.72 + 0.5 * c.r) * (1.0 - seam * 0.3 * near);
  ground = mix(paved, ground, smoothstep(0.25, 0.75, wild + (b.r - 0.5) * 0.5));

  // rock: slabs lying at a tilt, split by joints running across them, each slab its own grey. Read on three planes
  // so nothing is ever stretched down a face.
  let pw = pow(w, vec3f(5.0)) / dot(pow(w, vec3f(5.0)), vec3f(1.0));
  let tilt = vec3f(wp.x * 0.82 + wp.y * 0.57, wp.y * 0.82 - wp.x * 0.57, wp.z);
  let k1 = rockAt(tilt, 0.0062, pw, nz, sr);
  let k2 = rockAt(tilt.zyx + vec3f(31.0, 7.0, 3.0), 0.027, pw.zyx, nz, sr);
  let k3 = rockAt(tilt + vec3f(5.0, 11.0, 17.0), 0.13, pw, nz, sr);
  // cracks run long and uneven, mostly along the beds
  let k4 = rockAt(tilt * vec3f(0.55, 1.7, 0.7) + bend.rgr * 22.0, 0.0105, pw, nz, sr);
  let joint = max(smoothstep(0.56, 0.78, k4.g), smoothstep(0.6, 0.82, k2.g) * 0.8) * (0.4 + 0.6 * k3.r);
  let slab = k1.r * 0.5 + k2.r * 0.3 + k3.r * 0.2;
  var rock = mix(vec3f(0.07, 0.064, 0.056), vec3f(0.18, 0.154, 0.124), smoothstep(0.34, 0.64, slab * 0.6 + k4.r * 0.4));
  rock = mix(rock, vec3f(0.17, 0.115, 0.07), smoothstep(0.55, 0.7, k1.a * 0.5 + k2.g * 0.5) * 0.5);
  rock *= (1.0 - joint * 0.55) * (0.75 + 0.5 * mix(0.5, k3.a, fine));
  // the beds it was laid down in: pale hard ones stand out, soft dark ones are cut back under them
  let lie = tilt.y + (bend.r - 0.5) * 7.0 + (k1.r - 0.5) * 9.0 + (k2.r - 0.5) * 3.0;
  let bed1 = textureSample(nz, sr, vec2f(lie * 0.061, 0.31)).r;
  let bed2 = textureSample(nz, sr, vec2f(lie * 0.23, 0.77)).r;
  let bedUp = textureSample(nz, sr, vec2f(lie * 0.061 + 0.02, 0.31)).r;
  let beds = smoothstep(0.34, 0.62, bed1 * 0.62 + bed2 * 0.38);
  // thin beds run together with distance, and no bed runs unbroken round a whole mountain
  let broken = smoothstep(0.4, 0.62, k1.r * 0.5 + k2.g * 0.5) * (1.0 - 0.75 * smoothstep(350.0, 900.0, dist));
  rock *= mix(1.0, mix(0.5, 1.5, beds), 0.3 + 0.7 * broken);
  rock = mix(rock, vec3f(0.24, 0.215, 0.18) * (0.6 + 0.7 * k3.r), smoothstep(0.62, 0.8, beds) * 0.5 * broken * (1.0 - joint));
  // scrub hangs on wherever there is a ledge
  let hold = smoothstep(0.45, 0.6, k1.g * 0.36 + k2.a * 0.34 + n.y * 0.45);
  rock = mix(rock, bush * 1.15, hold * 0.9);
  let high = max(smoothstep(330.0, 800.0, d), smoothstep(90.0, 170.0, wp.y));
  // bare only where it is too steep to grow, broken up so that it comes in crags and never as a band
  let lean = n.y + (k1.r - 0.5) * 0.7 + (cr.r - 0.5) * 0.4 + (a.r - 0.5) * 0.5 + (far1.r - 0.46) * 1.2;
  let steep = smoothstep(mix(0.72, 0.5, high), mix(0.52, 0.24, high), lean) * smoothstep(0.1, 0.5, wild);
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
  let bump = vec2f(cx.r - b.r, cz.r - b.r) * 2.2 * (1.0 - steep) * near;
  n = normalize(n - (t1 * bump.x + t2 * bump.y) * (1.0 - sandy * 0.75));
  // every slab of rock faces its own way
  let face = vec3f(k4.r - 0.5, k1.a - 0.5, k4.a - 0.5) * 1.9 + vec3f(k2.r - 0.5, k2.g - 0.4, k2.a - 0.5) * 1.3 + vec3f(k3.r - 0.5, k3.a - 0.5, k3.g - 0.4) * 0.8 * fine;
  n = normalize(n + (face + vec3f(0.0, (bed1 - bedUp) * 5.0 * broken, 0.0)) * steep * (1.0 - hold * 0.6));

  let sunlit = (1.0 - joint * steep * 0.5) * sunAt(wp + normalize(nrm) * 0.5, 1.6, smat, smap, sh, wmat, wmap, vol, sv);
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
fn rockAt(p: vec3f, f: f32, w: vec3f, nz: texture_2d<f32>, sr: sampler) -> vec4f {
  let q = p * f;
  return textureSample(nz, sr, q.zy) * w.x + textureSample(nz, sr, q.xz) * w.y + textureSample(nz, sr, q.xy) * w.z;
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
