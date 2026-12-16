// The people of the town. They stroll along the streets, stand about on the square, lie by the sea and lean on
// their balconies, until the whale comes near: then they stop where they are, turn to it and look up.
import * as THREE from 'three/webgpu';
import { wgslFn, attribute, varying } from 'three/tsl';
import { config } from '../config.js';
import { U } from '../core/uniforms.js';
import { rng, smoothstep, clamp, lerp } from '../core/math.js';
import { skyLib, shadowLib, lightInputs, LIGHT_PARAMS } from '../sky/lib.js';
import { rowZ, rowPitch, rowLevel, STREET, SQUARE, QUAY, shoreZ, groundHeight, BREAKWATER } from '../world/land.js';
import { LAP, pathAt, travel, swim, FILM } from '../whale/swim.js';
import { Memory } from '../ride/memory.js';
import { filmDistance } from '../film/camera.js';

// bones: 0 body, 1 2 legs, 3 4 arms, 5 head. skins: 0 skin, 1 shirt, 2 trousers, 3 hair, 4 shoes
function personGeometry() {
  const pos = [], nrm = [], tag = [], index = [];
  const tube = (rings, sides, bone, skin) => {
    const first = pos.length / 3;
    rings.forEach(([x, y, z, rx, rz, sk]) => {
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * 6.28319;
        pos.push(x + Math.cos(a) * rx, y, z + Math.sin(a) * rz);
        nrm.push(Math.cos(a), 0.15, Math.sin(a));
        tag.push(bone, sk ?? skin);
      }
    });
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides, a = first + k * sides + i, b = first + k * sides + j, c = a + sides, d = b + sides;
      index.push(a, c, b, b, c, d);
    }
  };
  for (const s of [-1, 1]) {
    const z = s * 0.092, bone = s < 0 ? 1 : 2;
    tube([[0.05, 0.0, z, 0.13, 0.05, 4], [0.03, 0.08, z, 0.11, 0.05, 4], [0, 0.1, z, 0.05, 0.048, 2], [0.01, 0.48, z, 0.066, 0.062, 2], [0, 0.9, z * 0.95, 0.092, 0.085, 2]], 7, bone, 2);
    const az = s * 0.215, arm = s < 0 ? 3 : 4;
    tube([[0.02, 0.76, az * 1.08, 0.028, 0.03, 0], [0.02, 0.86, az * 1.07, 0.034, 0.036, 0], [0, 1.12, az * 1.06, 0.042, 0.042, 0], [0, 1.2, az * 1.04, 0.056, 0.056, 1], [0, 1.42, az * 0.95, 0.062, 0.058, 1], [0, 1.47, az * 0.8, 0.03, 0.04, 1]], 6, arm, 1);
  }
  tube([[0, 0.84, 0, 0.11, 0.165, 2], [0, 0.95, 0, 0.115, 0.17, 2], [0, 0.97, 0, 0.118, 0.172, 1], [0.01, 1.12, 0, 0.105, 0.15, 1], [0.015, 1.3, 0, 0.125, 0.185, 1], [0, 1.43, 0, 0.1, 0.17, 1], [0, 1.49, 0, 0.055, 0.065, 1]], 10, 0, 1);
  tube([[0, 1.47, 0, 0.05, 0.05, 0], [0.01, 1.55, 0, 0.052, 0.05, 0], [0.025, 1.58, 0, 0.085, 0.062, 0], [0.02, 1.65, 0, 0.1, 0.078, 0], [0.005, 1.7, 0, 0.102, 0.083, 3], [-0.005, 1.76, 0, 0.085, 0.07, 3], [-0.005, 1.79, 0, 0.02, 0.02, 3]], 9, 5, 0);
  tube([[-0.045, 1.54, 0, 0.055, 0.066, 3], [-0.03, 1.63, 0, 0.085, 0.084, 3], [-0.02, 1.72, 0, 0.09, 0.086, 3]], 8, 5, 3);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('tag', new THREE.Float32BufferAttribute(tag, 2));
  g.setIndex(index);
  return g;
}

const poseLib = wgslFn(/* wgsl */`
fn poseAnchor() -> f32 { return 0.0; }
fn swing(p: vec3f, pivot: vec3f, a: f32) -> vec3f {
  let q = p - pivot;
  let c = cos(a);
  let s = sin(a);
  return pivot + vec3f(q.x * c - q.y * s, q.x * s + q.y * c, q.z);
}
fn pivotAt(p: vec3f, dir: bool) -> vec3f { return select(p, vec3f(0.0), dir); }
// gait: x stride phase, y how much of a walk, z head back, w arm up
fn personPose(p0: vec3f, bone: f32, at: vec4f, gait: vec4f, size: f32, dir: bool) -> vec3f {
  var p = p0;
  let b = i32(bone + 0.5);
  let w = sin(gait.x) * max(gait.y, 0.0);
  let lean = gait.z * 0.16;
  if (b == 1) { p = swing(p, pivotAt(vec3f(0.0, 0.9, 0.0), dir), w * 0.5); }
  else if (b == 2) { p = swing(p, pivotAt(vec3f(0.0, 0.9, 0.0), dir), -w * 0.5); }
  else {
    if (b == 3) { p = swing(p, pivotAt(vec3f(0.0, 1.44, 0.0), dir), -w * 0.42 + max(gait.w - 1.0, 0.0) * 2.3); }
    if (b == 4) { p = swing(p, pivotAt(vec3f(0.0, 1.44, 0.0), dir), w * 0.42 + min(gait.w, 1.0) * 2.25); }
    if (b == 5) { p = swing(p, pivotAt(vec3f(-0.02, 1.5, 0.0), dir), gait.z * 0.75); }
    p = swing(p, pivotAt(vec3f(0.0, 0.95, 0.0), dir), lean);
  }
  // flat on their back: head along +x, face to the sky
  if (gait.y < -0.5) { p = select(vec3f(p.y - 0.9, p.x + 0.12, -p.z), vec3f(p.y, p.x, -p.z), dir); }
  let c = cos(at.w);
  let s = sin(at.w);
  let r = vec3f(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  if (dir) { return r; }
  return r * size + at.xyz + vec3f(0.0, abs(cos(gait.x)) * 0.035 * max(gait.y, 0.0), 0.0);
}
`);
const place = wgslFn(/* wgsl */`
fn personPlace(p: vec3f, tag: vec2f, at: vec4f, gait: vec4f, look: vec4f) -> vec3f { return personPose(p, tag.x, at, gait, look.w, false); }
`, [poseLib]);
const turnTo = wgslFn(/* wgsl */`
fn personTurn(n: vec3f, tag: vec2f, at: vec4f, gait: vec4f, look: vec4f) -> vec3f { return personPose(n, tag.x, at, gait, 1.0, true); }
`, [poseLib]);

const shade = wgslFn(/* wgsl */`
fn personShade(wp: vec3f, nrm: vec3f, tag: vec2f, shirt: vec4f, look: vec4f, cam: vec3f, ${LIGHT_PARAMS}) -> vec4f {
  let k = i32(tag.y + 0.5);
  var col = shirt.rgb;
  if (k == 0) { col = mix(vec3f(0.46, 0.27, 0.18), vec3f(0.11, 0.06, 0.038), look.x); }
  if (k == 2) { col = mix(vec3f(0.03, 0.04, 0.075), vec3f(0.36, 0.31, 0.23), shirt.w); }
  if (k == 3) { col = mix(vec3f(0.02, 0.013, 0.01), vec3f(0.22, 0.14, 0.07), look.y); }
  if (k == 4) { col = vec3f(0.05, 0.04, 0.035); }
  let n = normalize(nrm);
  let shadow = sunAt(wp + n * 0.25, 1.2, smat, smap, sh, wmat, wmap, vol, sv);
  let amb = mix(GNDAMB * 1.05, SKYAMB, n.y * 0.5 + 0.5) * 0.62;
  var out = col * (SUNCOL * max(dot(n, SUN), 0.0) * shadow * 0.9 + amb);
  out = aerial(out, cam, wp);
  return vec4f(out, 2.0 + log(max(length(cam - wp), 1.0)));
}
`, [skyLib, shadowLib]);

const SHIRTS = [[0.66, 0.63, 0.56], [0.66, 0.63, 0.56], [0.5, 0.05, 0.03], [0.04, 0.12, 0.32], [0.62, 0.4, 0.06], [0.05, 0.22, 0.2], [0.46, 0.2, 0.22], [0.07, 0.07, 0.08], [0.3, 0.4, 0.5], [0.45, 0.42, 0.2]];
const beachLine = (x, d) => { const s = (shoreZ(x + 3) - shoreZ(x - 3)) / 6; return shoreZ(x) - d * Math.sqrt(1 + s * s); };

export function buildPeople(deps, town) {
  const r = rng(515), list = [];
  // people are tiny figures in a big place: nobody stands where the film flies close by
  const near = (o) => (o.spot ? [o.spot] : [0, 0.25, 0.5, 0.75, 1].map((f) => o.at(lerp(o.a, o.b, f)))).some(([x, y, z]) => filmDistance(x, y + 1, z) < 25);
  const add = (o) => { if (r() < config.people && !near(o)) list.push(o); };

  // strolling along the streets: a stretch of street to walk up and down
  for (const { k, x0, x1 } of town.streets) {
    const n = k === 0 ? 46 : k < 8 ? 24 : 12;
    for (let i = 0; i < n; i++) {
      const a = lerp(Math.max(x0, -140) + 3, Math.min(x1, 100) - 3, r()), len = 10 + r() * 30, side = 0.18 + r() * 0.55;
      const at = k === 0
        ? (x) => [x, QUAY + 0.07, 22.5 + side * 13]
        : (x) => [x, rowLevel(x, k + 0.1) + 0.1, rowZ(x, k) - rowPitch(x) * STREET * side];
      add({ at, a, b: clamp(a + (r() < 0.5 ? -len : len), -142, 100), speed: 0.85 + r() * 0.5 });
    }
  }
  for (let i = 0; i < 60; i++) {
    const a = 112 + r() * 205, side = 36.5 + r() * 5;
    add({ at: (x) => [x, QUAY + 1.72, beachLine(x, side)], a, b: clamp(a + (r() - 0.5) * 60, 110, 322), speed: 0.8 + r() * 0.5 });
  }
  // standing: the square, the sand, the water's edge, balconies and roofs, the end of the breakwater
  for (let i = 0; i < 84; i++) add({ spot: [lerp(SQUARE.x0 + 1, SQUARE.x1 - 1, r()), SQUARE.level + 0.12, rowZ(13, 2.1 + r() * 1.15)] });
  for (const [x, y, z] of town.beach.umbrellas) {
    for (const s of [-0.85, 0.85]) if (r() < 0.5) add({ spot: [x + s, y + 0.36, z + 0.42], bare: true, flat: true });
    if (r() < 0.26) { const px = x + (r() - 0.5) * 2.6, pz = z + 1.3 + r() * 1.6; add({ spot: [px, groundHeight(px, pz), pz], bare: true }); }
  }
  for (let i = 0; i < 60; i++) {
    const x = 122 + r() * 186, z = beachLine(x, 1.5 + r() * 5.5);
    add({ spot: [x, groundHeight(x, z), z], bare: true });
  }
  for (const p of town.spots) if (r() < 0.62) add({ spot: [p.x, p.y, p.z] });
  for (let i = 0; i < 16; i++) {
    const j = (r() * (BREAKWATER.length - 1)) | 0, f = r();
    add({ spot: [lerp(BREAKWATER[j][0], BREAKWATER[j + 1][0], f), 3.2, lerp(BREAKWATER[j][1], BREAKWATER[j + 1][1], f)] });
  }

  // ---------- when does each of them notice? One lap of the whale, a quarter of a second at a time
  const DT = 0.25, N = Math.ceil(LAP / DT), path = [];
  for (let i = 0; i <= N; i++) path.push(pathAt(travel(i * DT) - 14));
  for (const p of list) {
    p.phase = r() * 6.28;
    p.face = r() * 6.28;
    p.arm = r() < 0.16 ? 1 : r() < 0.09 ? 2 : 0;
    p.size = 0.9 + r() * 0.14;
    const here = p.at ? p.at((p.a + p.b) / 2) : p.spot, reach = 62 + r() * 48, slow = r() * 1.6;
    Object.assign(p, { here, reach, slow });
    const awe = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const late = path[Math.max(0, i - Math.round(slow / DT))];
      awe[i] = late.x > -84 && Math.hypot(late.x - here[0], late.z - here[2]) < reach ? 1 : 0;
    }
    // nobody stops dead or starts with a jerk
    p.awe = awe.map((_, i) => { let s = 0; for (let k = -3; k <= 3; k++) s += awe[clamp(i + k, 0, N)]; return s / 7; });
    if (p.at) {
      p.walked = new Float32Array(N + 1);
      for (let i = 1; i <= N; i++) p.walked[i] = p.walked[i - 1] + (1 - p.awe[i]) * DT * p.speed;
    }
  }

  const n = list.length, g = personGeometry();
  const attr = (name, data) => { const a = new THREE.InstancedBufferAttribute(data, 4); g.setAttribute(name, a); return a; };
  const at = attr('aAt', new Float32Array(n * 4)), move = attr('aMove', new Float32Array(n * 4));
  at.setUsage(THREE.DynamicDrawUsage);
  move.setUsage(THREE.DynamicDrawUsage);
  const shirt = new Float32Array(n * 4), look = new Float32Array(n * 4);
  list.forEach((p, i) => {
    const c = SHIRTS[(r() * SHIRTS.length) | 0], v = 0.75 + r() * 0.4;
    shirt.set(p.bare && r() < 0.6 ? [0.36, 0.2, 0.13, r()] : [c[0] * v, c[1] * v, c[2] * v, r()], i * 4);
    look.set([Math.pow(r(), 1.6), r() * r(), 0, p.size], i * 4);
  });
  attr('aShirt', shirt);
  attr('aLook', look);
  g.instanceCount = n;

  const m = new THREE.NodeMaterial();
  m.side = THREE.DoubleSide;
  const inst = { tag: attribute('tag', 'vec2'), at: attribute('aAt', 'vec4'), gait: attribute('aMove', 'vec4'), look: attribute('aLook', 'vec4') };
  const wp = place({ p: attribute('position', 'vec3'), ...inst });
  m.positionNode = wp;
  m.fragmentNode = shade({
    wp: varying(wp, 'vManP'), nrm: varying(turnTo({ n: attribute('normal', 'vec3'), ...inst }), 'vManN'), tag: varying(attribute('tag', 'vec2'), 'vManT'),
    shirt: varying(attribute('aShirt', 'vec4'), 'vManS'), look: varying(attribute('aLook', 'vec4'), 'vManL'), cam: U.camPos, ...lightInputs(deps),
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  console.log(`[people] ${n}`);

  // a ridden whale may come from anywhere: each of them looks up when it is close, a moment late, as people are
  const now = { awe: new Float32Array(n), gone: new Float32Array(n) }, was = { awe: new Float32Array(n), gone: new Float32Array(n) };
  const seen = new Float32Array(n), w = new THREE.Vector3();
  const react = new Memory(0.1, (ride) => {
    const lap = Math.floor(ride.began / LAP), f = clamp((ride.began - lap * LAP) / DT, 0, N - 0.001), i0 = Math.floor(f), k = f - i0;
    list.forEach((p, i) => {
      seen[i] = now.awe[i] = was.awe[i] = lerp(p.awe[i0], p.awe[i0 + 1], k);
      if (p.at) now.gone[i] = was.gone[i] = p.walked[N] * lap + lerp(p.walked[i0], p.walked[i0 + 1], k);
    });
  }, (ride, t, dt) => {
    was.awe.set(now.awe);
    was.gone.set(now.gone);
    ride.path(ride.travel(t) - 14, w);
    for (let i = 0; i < n; i++) {
      const p = list[i], near = Math.hypot(w.x - p.here[0], w.z - p.here[2]) < p.reach && w.y - p.here[1] < 95 ? 1 : 0;
      seen[i] += (near - seen[i]) * (1 - Math.exp(-dt / (0.25 + p.slow * 0.6)));
      now.awe[i] += (clamp(seen[i] * 1.5 - 0.25, 0, 1) - now.awe[i]) * (1 - Math.exp(-dt / 0.35));
      now.gone[i] += (1 - now.awe[i]) * dt * (p.speed || 0);
    }
  });

  const A = at.array, M = move.array;
  return {
    mesh,
    count: n,
    update(t, whale) {
      const lap = Math.floor(t / LAP), tl = t - lap * LAP, f = clamp(tl / DT, 0, N - 0.001), i0 = Math.floor(f), k = f - i0;
      const ridden = swim.by !== FILM, m = ridden ? react.to(swim.by, t) : 0;
      for (let i = 0; i < n; i++) {
        const p = list[i], awe = ridden ? lerp(was.awe[i], now.awe[i], m) : lerp(p.awe[i0], p.awe[i0 + 1], k);
        let pos = p.spot, heading = p.face, stride = 0, walk = p.flat ? -1 : 0;
        if (p.at) {
          // up and down the same stretch
          const gone = (ridden ? lerp(was.gone[i], now.gone[i], m) : p.walked[N] * lap + lerp(p.walked[i0], p.walked[i0 + 1], k)) + p.phase * 4, len = Math.max(1, Math.abs(p.b - p.a));
          const q = (gone / len) % 2, u = q < 1 ? q : 2 - q, x = lerp(p.a, p.b, u);
          pos = p.at(x);
          const on = p.at(x + 0.4), way = (q < 1 ? 1 : -1) * Math.sign(p.b - p.a || 1);
          heading = Math.atan2(-(on[2] - pos[2]) * way, (on[0] - pos[0]) * way);
          stride = gone * 4.4;
          walk = 1 - awe;
        } else if (p.flat) heading = Math.PI / 2 + (p.phase - 3.14) * 0.03;
        else heading += Math.sin(t * 0.13 + p.phase) * 0.5;
        const dx = whale.x - pos[0], dy = whale.y - pos[1], dz = whale.z - pos[2];
        let d = Math.atan2(-dz, dx) - heading;
        d -= Math.round(d / 6.28319) * 6.28319;
        const up = p.flat ? 0 : smoothstep(0.1, 0.9, awe), o = i * 4;
        A[o] = pos[0];
        A[o + 1] = pos[1];
        A[o + 2] = pos[2];
        A[o + 3] = heading + d * up;
        M[o] = stride;
        M[o + 1] = walk;
        M[o + 2] = up * clamp(Math.atan2(dy, Math.hypot(dx, dz)) * 0.95, 0, 1.15);
        M[o + 3] = p.flat ? 0 : p.arm * smoothstep(0.55, 1, awe) * (0.75 + 0.25 * Math.sin(t * (p.arm === 2 ? 5 : 0.7) + p.phase));
      }
      at.needsUpdate = move.needsUpdate = true;
    },
  };
}
