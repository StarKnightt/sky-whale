// Birds: gulls wheeling over the harbour and far out, gulls behind the boats, a few that keep the whale company, and
// the pigeons of the bell tower, which all go up at once when it comes over. Every path is checked against the film
// camera before it is used, so none can ever come close enough to fill the lens or flash across it.
import * as THREE from 'three/webgpu';
import { wgslFn, attribute, varying } from 'three/tsl';
import { config } from '../config.js';
import { U } from '../core/uniforms.js';
import { rng, smoothstep, clamp, lerp } from '../core/math.js';
import { skyLib } from '../sky/lib.js';
import { cameraAt, FILM_LENGTH } from '../film/camera.js';
import { LAP, swim, FILM } from '../whale/swim.js';
import { Scatter, EXTRA } from '../ride/scatter.js';
import { TOWER } from '../world/town.js';

function gullGeometry() {
  const pos = [], flap = [], color = [], index = [];
  const white = [0.8, 0.8, 0.78], grey = [0.4, 0.43, 0.46], black = [0.025, 0.025, 0.028], beak = [0.85, 0.5, 0.05];
  const v = (p, f, c) => {
    pos.push(...p);
    flap.push(f);
    color.push(...c);
    return pos.length / 3 - 1;
  };
  // body: a spindle along +x
  const rings = [[-0.34, 0.012], [-0.22, 0.05], [-0.05, 0.085], [0.12, 0.08], [0.22, 0.05], [0.27, 0.062], [0.33, 0.036], [0.4, 0.006]];
  const sides = 8;
  const ids = rings.map(([x, r], k) => Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2;
    return v([x, Math.sin(a) * r + (k > 4 ? 0.025 : 0), Math.cos(a) * r], 0, k === 7 ? beak : white);
  }));
  for (let k = 0; k < rings.length - 1; k++) {
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      index.push(ids[k][i], ids[k + 1][i], ids[k + 1][j], ids[k][i], ids[k + 1][j], ids[k][j]);
    }
  }
  // wings: [span, leading x, trailing x, colour]
  const wing = [[0.05, 0.15, -0.1, white], [0.2, 0.19, -0.08, grey], [0.36, 0.17, -0.07, grey], [0.52, 0.09, -0.085, grey], [0.64, 0.02, -0.11, grey], [0.7, -0.03, -0.125, black], [0.8, -0.16, -0.19, black]];
  for (const side of [-1, 1]) {
    const strip = wing.map(([s, lead, trail, c]) => {
      const f = side * (s / 0.8);
      return [v([lead, 0.02, side * s], f, c), v([(lead + trail) / 2, 0.034, side * s], f, c), v([trail, 0.018, side * s], f, c === black ? black : white)];
    });
    for (let i = 0; i < strip.length - 1; i++) {
      for (let k = 0; k < 2; k++) {
        const a = strip[i][k], b = strip[i + 1][k], c = strip[i + 1][k + 1], d = strip[i][k + 1];
        index.push(a, b, c, a, c, d);
      }
    }
  }
  // tail fan
  const t0 = v([-0.28, 0.01, 0], 0, white), t1 = v([-0.5, 0.0, 0.1], 0, white), t2 = v([-0.53, 0.0, 0], 0, white), t3 = v([-0.5, 0.0, -0.1], 0, white);
  index.push(t0, t1, t2, t0, t2, t3);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('flap', new THREE.Float32BufferAttribute(flap, 1));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  return g;
}

const gullVertex = wgslFn(/* wgsl */`
fn gullVertex(p: vec3f, flap: f32, at: vec4f, rot: vec4f, kind: vec4f, time: f32) -> vec3f {
  // at.w = wing phase; kind: size, beats, how much it glides, wings open (0 = sitting)
  let beat = time * kind.y + at.w;
  let glide = smoothstep(0.45, 0.8, sin(time * 0.9 + at.w * 2.3) * 0.5 + 0.5);
  let amp = mix(0.78, 0.07, glide * kind.z) * kind.w;
  let a1 = sin(beat) * amp + 0.12;
  let a2 = a1 + sin(beat - 1.1) * amp * 0.75 - 0.2;
  var q = p;
  let s = abs(p.z);
  if (abs(flap) > 0.001) {
    let inner = min(s, 0.36);
    let outer = max(s - 0.36, 0.0);
    q.y = p.y + sin(a1) * inner + sin(a2) * outer;
    q.z = sign(p.z) * (cos(a1) * inner + cos(a2) * outer);
  }
  if (kind.w < 0.5) {
    // sitting: wings laid back along the body, breast up
    if (abs(flap) > 0.001) { q = vec3f(0.13 + (p.x - 0.1) * 0.55 - s * 0.52, 0.05 - (0.17 - p.x) * 0.16, sign(p.z) * (0.088 - s * 0.055)); }
    let up = vec2f(0.84, 0.54);
    q = vec3f(q.x * up.x - q.y * up.y, q.x * up.y + q.y * up.x, q.z);
    if (p.x > 0.2) { q.x += (p.x - 0.2) * 0.3; q.y -= (p.x - 0.2) * 0.35; }
  }
  q.y -= sin(beat) * amp * 0.03;
  // quaternion rotate, then place
  let t = 2.0 * cross(rot.xyz, q);
  q = q + rot.w * t + cross(rot.xyz, t);
  return q * kind.x + at.xyz;
}
`);

const shade = wgslFn(/* wgsl */`
fn birdShade(wp: vec3f, tint: vec3f, dark: f32, cam: vec3f) -> vec4f {
  var n = normalize(cross(dpdx(wp), dpdy(wp)));
  let toEye = cam - wp;
  let dist = length(toEye);
  if (dot(n, toEye) < 0.0) { n = -n; }
  let lit = max(dot(n, SUN), 0.0);
  let through = max(dot(-n, SUN), 0.0) * 0.3;
  let amb = mix(GNDAMB * 1.2, SKYAMB, n.y * 0.5 + 0.5);
  var col = mix(tint, vec3f(0.11, 0.12, 0.14) + tint * 0.12, dark) * (SUNCOL * (lit * 0.75 + through + 0.06) + amb * 0.8);
  col = aerial(col, cam, wp);
  return vec4f(col, 2.0 + log(max(dist, 1.0)));
}
`, [skyLib]);

/** No bird may come nearer to the film camera than this many wingspans. */
const CLEAR = 13;
const SPAN = 1.6;

// circling flocks: [centre x, y, z, radius, count]
const FLOCKS = [
  [-20, 34, 92, 34, 16], [70, 30, 128, 26, 12], [31, 38, 158, 18, 9], [190, 40, 96, 40, 14], [-150, 44, 120, 30, 12], [40, 78, -84, 34, 12],
  [-60, 52, 250, 60, 16], [160, 60, 260, 70, 16], [-330, 70, 330, 80, 14], [330, 70, 60, 60, 12], [60, 110, 420, 110, 18],
];

const UP = 1.5; // the second of the film's lap at which the pigeons go up

export function buildBirds(working) {
  const r = rng(77), birds = [], STEP = 1 / 20, scatter = new Scatter(birds, UP);
  const views = Array.from({ length: Math.round(FILM_LENGTH / STEP) + 1 }, (_, i) => cameraAt(i * STEP).pos);
  const p = new THREE.Vector3();
  const clear = (path, size) => {
    const near = (CLEAR * SPAN * size) ** 2;
    for (let i = 0; i < views.length; i++) if (path(i * STEP, p).distanceToSquared(views[i]) < near) return false;
    return true;
  };
  const add = (paths, o) => {
    if (r() > config.birds) return;
    const path = paths.find((q) => clear(q, o.size));
    // a bird with no clear way anywhere is left out of the sky altogether
    if (path) birds.push({ phase: r() * 20, beats: 8.5, glide: 1, dark: 0, name: 'gull', ...o, path });
  };

  for (const [cx, cy, cz, radius, count] of FLOCKS) {
    for (let i = 0; i < count; i++) {
      const rr = radius * (0.35 + r() * 0.75), speed = ((7 + r() * 4) / rr) * (r() < 0.8 ? 1 : -1);
      const a0 = r() * 6.28, h = cy + (r() - 0.5) * 18, wob = r() * 9, ox = (r() - 0.5) * radius * 0.7, oz = (r() - 0.5) * radius * 0.7;
      const circle = ([lift, turn]) => (t, out) => {
        const a = a0 + turn + t * speed;
        return out.set(cx + ox + Math.cos(a) * rr, h + lift + Math.sin(t * 0.7 + wob) * 3, cz + oz + Math.sin(a) * rr * 0.8);
      };
      add([[0, 0], [0, 3.1], [0, 1.6], [0, -1.6], [-9, 0], [-9, 3.1], [12, 0], [12, 3.1], [24, 0], [40, 1.6]].map(circle), { size: 0.95 + r() * 0.2 });
    }
  }

  // hoping for fish
  working.forEach((boat) => {
    for (let i = 0; i < 9; i++) {
      const a0 = r() * 6.28, speed = 0.8 + r() * 0.9, rr = 2 + r() * 5, h = 5 + r() * 8, back = 3 + r() * 15;
      const follow = (lift) => (t, out) => {
        const b = boat(t), fx = Math.cos(b.heading), fz = -Math.sin(b.heading), a = a0 + t * speed;
        return out.set(b.x - fx * back + Math.cos(a) * rr, h + lift + Math.sin(t * 1.3 + a0) * 1.2, b.z - fz * back + Math.sin(a) * rr);
      };
      add([0, 4, 10].map(follow), { size: 1 });
    }
  });

  // a few that fly along with the whale, small against its side
  for (let i = 0; i < 12; i++) {
    const back = 4 + r() * 44, side = (i % 2 ? 1 : -1) * (21 + r() * 14), up = (r() - 0.35) * 17, w = r() * 9;
    const along = ([k, lift]) => (t, out) => {
      const by = swim.by, d = by.travel(t) - back + Math.sin(t * 0.23 + w) * 7, f = by.tangent(d);
      const s = side * k + Math.sin(t * 0.31 + w * 2) * 4;
      return by.path(d, out).add(new THREE.Vector3(-f.z * s, up + lift + Math.sin(t * 0.6 + w) * 2.2, f.x * s));
    };
    add([[1, 0], [-1, 0], [1.5, 6], [-1.5, 6], [1.2, -9], [-1.2, -9], [2, 12], [-2, 12], [2.4, -6], [-2.4, -6]].map(along), { size: 1 });
  }

  // the pigeons of the bell tower: sitting in rows, then all in the air at once, round the roofs, and home again
  for (let i = 0; i < 74; i++) {
    const side = i % 4, f = (r() - 0.5) * 5.2, edge = 2.96, level = TOWER.y + [25, 16.5, 30.75][i % 3];
    const c = Math.cos((side * Math.PI) / 2 + 0.06), s = Math.sin((side * Math.PI) / 2 + 0.06);
    const sx = TOWER.x + c * edge - s * f, sz = TOWER.z + s * edge + c * f, sy = level + 0.11;
    const a0 = Math.atan2(sz - TOWER.z, sx - TOWER.x), spin = 0.72 + r() * 0.1, rr = 13 + r() * 9, rise = -4 + r() * 13, late = r() * 1.1, w = r() * 6.28;
    const clock = (t) => { const tl = swim.by === FILM ? ((t % LAP) + LAP) % LAP : t - scatter.startled + UP; return [tl - UP - late, 1 - smoothstep(66, 74, tl - late * 2)]; };
    const burst = (lift) => (t, out) => {
      const [u, home] = clock(t), open = smoothstep(0, 4.2, u) * home;
      if (open <= 0) return out.set(sx, sy, sz);
      const a = a0 + u * spin + Math.sin(u * 0.5 + w) * 0.5, R = lerp(3, rr + 5 * Math.sin(u * 0.37 + w), open);
      // the whole flock swings out over the roofs and back
      const ox = Math.sin(u * 0.16) * 17 * open, oz = Math.sin(u * 0.11 + 1) * 10 * open;
      const k = smoothstep(0, 0.9, u) * smoothstep(0, 0.12, home);
      return out.set(lerp(sx, TOWER.x + Math.cos(a) * R + ox, k), lerp(sy, level - 2 + (rise + lift + Math.sin(u * 0.9 + w) * 3) * open, k), lerp(sz, TOWER.z + Math.sin(a) * R + oz, k));
    };
    add([0, -5, 7].map(burst), {
      size: 0.5, beats: 17 + r() * 4, glide: 0.35, dark: r() < 0.14 ? 0.15 : 0.5 + r() * 0.4, name: 'pigeon',
      wings: (t) => { const [u, home] = clock(t); return u > 0 && home > 0 ? 1 : 0; },
    });
  }

  const n = birds.length + EXTRA, g = gullGeometry();
  const attr = (name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  const at = attr('aAt'), rot = attr('aRot'), kind = attr('aKind');
  g.setAttribute('aDark', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: n }, (_, i) => birds[i]?.dark ?? 0)), 1));
  g.instanceCount = n;
  const m = new THREE.NodeMaterial();
  m.side = THREE.DoubleSide;
  const wp = gullVertex({ p: attribute('position', 'vec3'), flap: attribute('flap', 'float'), at: attribute('aAt', 'vec4'), rot: attribute('aRot', 'vec4'), kind: attribute('aKind', 'vec4'), time: U.time });
  m.positionNode = wp;
  m.fragmentNode = shade({ wp: varying(wp, 'vBirdP'), tint: varying(attribute('tint', 'vec3'), 'vBirdT'), dark: varying(attribute('aDark', 'float'), 'vBirdD'), cam: U.camPos });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  console.log(`[birds] ${birds.length}`);

  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), fwd = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
  const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), bank = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
  return {
    mesh,
    update(t) {
      // a ridden whale ploughs through them, and they get out of its way
      const ridden = swim.by !== FILM, mix = ridden ? scatter.to(swim.by, t) : 0;
      birds.forEach((b, i) => {
        b.path(t, p0);
        b.path(t + 0.1, p1);
        fwd.subVectors(p1, p0);
        const s = ridden ? scatter.bird(i, mix) : null;
        if (s) fwd.addScaledVector(s.vel, 0.1);
        if (fwd.lengthSq() < 1e-6) fwd.set(Math.cos(b.phase), 0, Math.sin(b.phase));
        fwd.normalize();
        side.crossVectors(fwd, up.set(0, 1, 0)).normalize();
        up.crossVectors(side, fwd);
        b.path(t + 0.6, p1);
        const turn = p1.sub(p0).normalize().dot(side);
        q.setFromRotationMatrix(mat.makeBasis(fwd, up, side)).multiply(bank.setFromAxisAngle(X, clamp(turn * 1.4, -0.7, 0.7)));
        if (s) p0.add(s.off);
        at.setXYZW(i, p0.x, p0.y, p0.z, b.phase + (s ? s.flaps : 0));
        rot.setXYZW(i, q.x, q.y, q.z, q.w);
        kind.setXYZW(i, b.size, b.beats, s ? b.glide * (1 - s.fright) : b.glide, b.wings ? b.wings(t) : 1);
      });
      // the flocks it meets on the way
      for (let k = 0; k < EXTRA; k++) {
        const i = birds.length + k, s = ridden ? scatter.gull(k, mix) : null;
        if (!s) { at.setXYZW(i, 0, -500, 0, 0); rot.setXYZW(i, 0, 0, 0, 1); kind.setXYZW(i, 0, 1, 0, 0); continue; }
        fwd.copy(s.vel).setY(s.vel.y * 0.6);
        if (fwd.lengthSq() < 1e-4) fwd.set(1, 0, 0);
        fwd.normalize();
        side.crossVectors(fwd, up.set(0, 1, 0)).normalize();
        up.crossVectors(side, fwd);
        q.setFromRotationMatrix(mat.makeBasis(fwd, up, side)).multiply(bank.setFromAxisAngle(X, s.bank));
        at.setXYZW(i, s.off.x, s.off.y, s.off.z, s.flaps);
        rot.setXYZW(i, q.x, q.y, q.z, q.w);
        kind.setXYZW(i, s.size, 8.5, 0.9 * (1 - s.fright), 1);
      }
      at.needsUpdate = rot.needsUpdate = kind.needsUpdate = true;
    },
    /** What has just been startled, for the ears: how much, and where. */
    get alarm() { return scatter.alarm; },
    /** For the flight check: the closest bird to a point at time t, in metres. */
    nearest(t, from) {
      let best = { dist: 1e9, kind: '' };
      for (const b of birds) { const d = b.path(t, p0).distanceTo(from); if (d < best.dist) best = { dist: d, kind: b.name }; }
      return best;
    },
  };
}
