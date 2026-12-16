// One house, never quite like the next: tiled or flat roof, sagging ridges, odd-sized windows with shutters
// hanging as they were left, and whatever the people inside have put out.
import { Vector3 } from 'three/webgpu';
import { MAT } from './mesher.js';
import { BLOOMS, GREEN, pick, tone, leaves, pot, laundry } from './clutter.js';

const GLASS = [0.03, 0.04, 0.05];
const FRAMES = [[0.66, 0.6, 0.5], [0.6, 0.51, 0.38], [0.7, 0.63, 0.5], [0.46, 0.37, 0.27]];
// shutters: mostly dark green, some brown, a few faded blue or grey
const SHUTTERS = [[0.035, 0.09, 0.045], [0.035, 0.09, 0.045], [0.05, 0.12, 0.07], [0.04, 0.1, 0.09], [0.12, 0.055, 0.025], [0.17, 0.1, 0.05], [0.09, 0.15, 0.2], [0.24, 0.24, 0.21]];
const IRON = [0.035, 0.032, 0.03];
const STONE = [0.46, 0.37, 0.26];

/** Glass pane whose uv tells the shader where its bars go. */
function pane(m, x, y, z, w, h) {
  m.plate(x, y, z, w, h, GLASS, MAT.glass).lastUVs([[-1, -100], [1, -100], [1, -99], [-1, -99]]);
}

function window_(m, rand, x, y, s) {
  // drawn on the plane z = 0, facing +z
  const { w, h, shutter, frame } = s;
  if (s.trim) m.slab(x, y - 0.1, 0.02, w + 0.26, h + 0.24, 0.07, frame, MAT.stone);
  pane(m, x, y, s.trim ? 0.065 : 0.02, w, h);
  m.slab(x, y - 0.15, 0.08, w + 0.3, 0.1, 0.2, frame, MAT.stone, true);
  if (s.lintel) m.slab(x, y + h + 0.1, 0.07, w + 0.4, 0.15, 0.2, frame, MAT.stone, true);
  if (shutter) {
    const mode = rand();
    const c = tone(shutter, 0.7 + rand() * 0.6);
    for (const side of [-1, 1]) {
      if (mode > 0.95 && side > 0) continue;
      if (mode < 0.62) m.slab(x + side * w * 0.77, y - 0.02, 0.08, w * 0.5, h + 0.04, 0.07, c, MAT.wood);
      else if (mode < 0.8) m.slab(x + side * w * 0.25, y, 0.1, w * 0.49, h, 0.06, c, MAT.wood);
      else {
        // left ajar on its hinge
        m.push([x + side * w * 0.52, y, 0.1], -side * (0.5 + rand() * 1.1));
        m.box(side * w * 0.24, 0, 0, w * 0.48, h, 0.055, c, MAT.wood);
        m.pop();
      }
    }
  }
  if (rand() < s.flowers) {
    m.slab(x, y - 0.06, 0.3, w + 0.1, 0.2, 0.24, tone([0.36, 0.17, 0.075], 0.7 + rand() * 0.6), MAT.wood);
    leaves(m, rand, x, y + 0.22, 0.36, w * 0.6, 0.2, 0.18, 10, 0.27, s.bloom);
  }
}

function chimney(m, rand, x, z, base, top, wall) {
  const cw = 0.42 + rand() * 0.34;
  m.box(x, base, z, cw, top - base, cw * 0.85, tone(wall, 0.85), MAT.plaster);
  m.box(x, top, z, cw + 0.18, 0.1, cw * 0.85 + 0.18, [0.4, 0.17, 0.08], MAT.tile);
  if (rand() < 0.6) m.lathe(x, z, [[0.14, top + 0.1], [0.1, top + 0.5], [0.15, top + 0.52], [0.01, top + 0.5]], 7, [0.45, 0.18, 0.08], MAT.stone);
}

function tiledRoof(m, rand, w, d, h, wall, roof, hip, age) {
  const rise = (Math.min(w, d) / 2) * (0.34 + rand() * 0.2);
  const e = 0.32 + rand() * 0.22;
  const a = -w / 2 - e, b = w / 2 + e, f = d / 2 + e, g = -d / 2 - e;
  const yy = h - 0.08;
  const sag = (0.05 + rand() * 0.24) * age;
  const inset = hip ? Math.min(w * 0.32, d * 0.5) : 0;
  const r0 = a + inset, r1 = b - inset;
  const SEG = 4;
  const dips = Array.from({ length: SEG + 1 }, (_, i) => Math.sin((i / SEG) * Math.PI) * sag + (i % SEG ? (rand() - 0.5) * 0.07 : 0));
  const eave = (i, z) => [a + ((b - a) * i) / SEG, yy - dips[i] * 0.35, z];
  const ridge = (i) => [r0 + ((r1 - r0) * i) / SEG, h + rise - dips[i], 0];
  for (let i = 0; i < SEG; i++) {
    m.face([eave(i, f), eave(i + 1, f), ridge(i + 1), ridge(i)], roof, MAT.tile);
    m.face([eave(i + 1, g), eave(i, g), ridge(i), ridge(i + 1)], roof, MAT.tile);
  }
  if (hip) {
    m.face([eave(SEG, f), eave(SEG, g), ridge(SEG)], roof, MAT.tile);
    m.face([eave(0, g), eave(0, f), ridge(0)], roof, MAT.tile);
  } else {
    m.face([[w / 2, h, d / 2], [w / 2, h, -d / 2], [w / 2, h + rise, 0]], wall, MAT.plaster);
    m.face([[-w / 2, h, -d / 2], [-w / 2, h, d / 2], [-w / 2, h + rise, 0]], wall, MAT.plaster);
  }
  // the scalloped edge of the lowest course
  for (const z of [f, g]) {
    for (let x = a + 0.15; x < b - 0.1; x += 0.36) {
      const i = Math.min(SEG - 1, Math.floor(((x - a) / (b - a)) * SEG));
      const y = eave(i, z)[1] + (eave(i + 1, z)[1] - eave(i, z)[1]) * (((x - a) / (b - a)) * SEG - i);
      if (rand() < 0.06) continue;
      const lip = z + (rand() - 0.5) * 0.09 + Math.sign(z) * 0.1, ty = y - 0.09 + (rand() - 0.5) * 0.04;
      const tip = [[x - 0.11, ty, lip], [x + 0.11, ty, lip], [x + 0.07, ty + 0.13, lip], [x - 0.07, ty + 0.13, lip]];
      m.face(z > 0 ? tip : tip.reverse(), tone(roof, 0.6 + rand() * 0.7), MAT.stone);
    }
  }
  // ridge tiles, each bedded a little crooked
  const along = Math.max(1, Math.round((r1 - r0) / 0.7));
  for (let k = 0; k <= along; k++) {
    const s = (k / along) * SEG, i = Math.min(SEG - 1, Math.floor(s));
    const p = ridge(i), q = ridge(i + 1);
    m.box(p[0] + (q[0] - p[0]) * (s - i), p[1] + (q[1] - p[1]) * (s - i) - 0.05 + (rand() - 0.5) * 0.05, (rand() - 0.5) * 0.05, 0.64, 0.16, 0.28, tone(roof, 0.8 + rand() * 0.6), MAT.stone);
  }
  const count = rand() < 0.8 ? (rand() < 0.35 ? 2 : 1) : 0;
  for (let c = 0; c < count; c++) {
    const z = (rand() - 0.5) * d * 0.6;
    chimney(m, rand, (rand() - 0.5) * w * 0.65, z, h + rise * 0.15, h + rise * (1 - Math.abs(z) / (d / 2 + e)) + 0.55 + rand() * 0.5, wall);
  }
  if (rand() < 0.22) {
    const x = (rand() - 0.5) * w * 0.5, top = h + rise + 1.2 + rand();
    m.rod([x, h + rise * 0.7, 0], [x, top, 0], 0.05, IRON, MAT.metal);
  }
  return rise;
}

function flatRoof(m, rand, w, d, h, wall) {
  m.face([[-w / 2, h - 0.05, d / 2], [w / 2, h - 0.05, d / 2], [w / 2, h - 0.05, -d / 2], [-w / 2, h - 0.05, -d / 2]], [0.46, 0.25, 0.13], MAT.cobble);
  const ph = 0.45 + rand() * 0.4;
  for (const [x, z, bw, bd] of [[0, d / 2 - 0.1, w, 0.2], [0, -d / 2 + 0.1, w, 0.2], [w / 2 - 0.1, 0, 0.2, d], [-w / 2 + 0.1, 0, 0.2, d]]) {
    m.box(x, h - 0.1, z, bw, ph, bd, wall, MAT.plaster);
    m.box(x, h - 0.1 + ph, z, bw + 0.1, 0.08, bd + 0.1, STONE, MAT.stone);
  }
  if (rand() < 0.55) {
    // vine pergola
    const px = (rand() - 0.5) * w * 0.4, pw = w * 0.42, pd = d * 0.62;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.rod([px + (sx * pw) / 2, h, (sz * pd) / 2], [px + (sx * pw) / 2, h + 2.15, (sz * pd) / 2], 0.1, [0.25, 0.15, 0.07], MAT.wood);
    for (let k = 0; k <= 4; k++) m.rod([px - pw / 2 - 0.2, h + 2.15, -pd / 2 + (pd * k) / 4], [px + pw / 2 + 0.2, h + 2.15, -pd / 2 + (pd * k) / 4], 0.08, [0.25, 0.15, 0.07], MAT.wood);
    leaves(m, rand, px, h + 2.3, 0, pw * 0.65, 0.22, pd * 0.65, 60, 0.55, rand() < 0.5 ? BLOOMS[0] : GREEN);
  }
  if (rand() < 0.55) laundry(m, rand, [-w / 2 + 0.35, h + 1.7, -d / 2 + 0.6], [w / 2 - 0.35, h + 1.7, -d / 2 + 0.6]);
  for (const sx of [-w / 2 + 0.35, w / 2 - 0.35]) m.rod([sx, h, -d / 2 + 0.6], [sx, h + 1.75, -d / 2 + 0.6], 0.07, IRON, MAT.metal);
  for (let i = 0; i < 4; i++) if (rand() < 0.6) pot(m, rand, (rand() - 0.5) * (w - 1), h, d / 2 - 0.5, 0.8 + rand() * 0.5);
  if (rand() < 0.45) {
    const x = w / 2 - 1, z = -d / 2 + 1.4;
    m.lathe(x, z, [[0.5, h + 0.35], [0.55, h + 1.45], [0.4, h + 1.6], [0.01, h + 1.62]], 10, [0.55, 0.57, 0.58], MAT.paint);
    for (const s of [-0.35, 0.35]) m.rod([x + s, h, z], [x + s, h + 0.4, z], 0.07, IRON, MAT.metal);
  }
}

/** A climber up the wall that spills out along the top. */
function creeper(m, rand, x, top, z, tint) {
  m.rod([x, -0.3, z - 0.02], [x + (rand() - 0.5), top * 0.8, z - 0.02], 0.09, [0.13, 0.08, 0.04], MAT.wood);
  for (let k = 0; k < 16; k++) {
    const f = k / 15;
    const spread = 0.25 + Math.max(0, f - 0.6) * 3.4;
    leaves(m, rand, x + (rand() - 0.5) * spread * 1.6, f * top + (rand() - 0.5) * 0.5, z + 0.14, 0.3 + spread * 0.4, 0.42, 0.18, 13, 0.34, f > 0.35 || rand() < 0.3 ? tint : GREEN);
  }
}

/** Dormer window on the front slope of a roof. */
function dormer(m, rand, x, y, z, wall, roof) {
  const w = 1.3, h = 1.25;
  m.box(x, y, z - 0.9, w, h, 1.9, wall, MAT.plaster);
  m.face([[x - w / 2 - 0.15, y + h - 0.02, z + 0.2], [x, y + h + 0.5, z + 0.2], [x, y + h + 0.5, z - 1.9], [x - w / 2 - 0.15, y + h - 0.02, z - 1.9]], roof, MAT.tile);
  m.face([[x, y + h + 0.5, z + 0.2], [x + w / 2 + 0.15, y + h - 0.02, z + 0.2], [x + w / 2 + 0.15, y + h - 0.02, z - 1.9], [x, y + h + 0.5, z - 1.9]], roof, MAT.tile);
  m.face([[x - w / 2, y + h, z + 0.06], [x + w / 2, y + h, z + 0.06], [x, y + h + 0.45, z + 0.06]], wall, MAT.plaster);
  pane(m, x, y + 0.2, z + 0.07, 0.75, 0.95);
}

function aerial(m, rand, x, y, z) {
  const h = 1.4 + rand() * 1.2;
  m.rod([x, y, z], [x, y + h, z], 0.05, IRON, MAT.metal);
  const a = rand() * 3;
  for (let k = 0; k < 3; k++) {
    const l = 0.45 - k * 0.08, yy = y + h - k * 0.2;
    m.rod([x - Math.cos(a) * l, yy, z - Math.sin(a) * l], [x + Math.cos(a) * l, yy, z + Math.sin(a) * l], 0.035, IRON, MAT.metal);
  }
}

function balcony(m, rand, bx, by, bw, spec) {
  m.slab(bx, by, 0.5, bw, 0.13, 1.0, spec.frame, MAT.stone, true);
  for (const s of [-1, 1]) m.slab(bx + (s * bw) / 2.6, by - 0.28, 0.25, 0.14, 0.28, 0.5, spec.frame, MAT.stone, true);
  const posts = Math.max(3, Math.round(bw / 0.24));
  for (let i = 0; i <= posts; i++) {
    const px = bx - bw / 2 + 0.03 + (i * (bw - 0.06)) / posts;
    m.plate(px, by + 0.1, 0.95, 0.035, 0.95, IRON, MAT.metal);
  }
  for (const s of [-1, 1]) m.rod([bx + (s * bw) / 2, by + 1.05, 0.05], [bx + (s * bw) / 2, by + 1.05, 0.95], 0.06, IRON, MAT.metal);
  m.rod([bx - bw / 2, by + 1.05, 0.95], [bx + bw / 2, by + 1.05, 0.95], 0.07, IRON, MAT.metal);
}

const AWNINGS = [[0.5, 0.06, 0.035], [0.04, 0.16, 0.3], [0.66, 0.58, 0.4], [0.05, 0.2, 0.13], [0.62, 0.33, 0.05], [0.6, 0.54, 0.42]];
function awning(m, rand, x, y, w, out = 1.4) {
  const c = pick(rand, AWNINGS), plain = rand() < 0.45, n = Math.max(3, Math.round(w / 0.42));
  for (let i = 0; i < n; i++) {
    const p = x - w / 2 + (w * i) / n, q = x - w / 2 + (w * (i + 1)) / n;
    const col = plain || i % 2 ? c : [0.66, 0.62, 0.52];
    m.face([[p, y - 0.55, out], [q, y - 0.55, out], [q, y, 0.03], [p, y, 0.03]], col, MAT.cloth);
    m.face([[p, y - 0.78, out + 0.02], [q, y - 0.78, out + 0.02], [q, y - 0.55, out], [p, y - 0.55, out]], col, MAT.cloth);
  }
}

/**
 * A house. x, y, z is the middle of its footprint at street level; the front faces +z before `rot`.
 * `bury` is how many floors the hill hides at the back, `sides` says which flanks can be seen ([left, right]).
 */
export function house(m, rand, o) {
  const { x, y, z, rot, w, d, floors, wall, roof, bury = 0, sides = [true, true], shop = false, detail = 1 } = o;
  const age = o.age ?? 0.1 + Math.pow(rand(), 0.8) * 0.75;
  const style = o.style ?? (rand() < 0.16 ? 'flat' : rand() < 0.45 ? 'hip' : 'gable');
  const turned = style === 'gable' && w < d && rand() < 0.35;
  const fh = 2.95 + rand() * 0.35;
  const ground = fh + (shop ? 0.5 : 0.1);
  const h = ground + (floors - 1) * fh + 0.45;
  const roofShade = tone(roof, 0.8 + rand() * 0.35);
  m.push([x, y, z], rot);
  m.setWear(age, h);
  m.box(0, -4, 0, w, h + 4, d, wall, MAT.plaster, { top: false });

  const front = d / 2;
  const spec = {
    w: 0.82 + rand() * 0.3, h: 1.35 + rand() * 0.35, lintel: rand() < 0.35, trim: rand() < 0.55,
    frame: pick(rand, FRAMES), shutter: rand() < 0.86 ? pick(rand, SHUTTERS) : null,
    flowers: (rand() < 0.4 ? 0.28 : 0.03) * detail, bloom: pick(rand, BLOOMS),
  };
  // a stone or darker painted ground floor, a string course, a cornice
  const band = rand();
  if (band < 0.3) m.slab(0, -0.2, front, w + 0.06, ground + 0.1, 0.1, tone(STONE, 0.75 + rand() * 0.45), MAT.stone);
  else if (band < 0.5) m.slab(0, -0.2, front, w + 0.04, 0.9 + rand() * 0.5, 0.08, tone(wall, 0.6), MAT.plaster);
  if (rand() < 0.4) m.slab(0, ground + 0.02, front, w + 0.08, 0.16, 0.18, spec.frame, MAT.stone, true);
  if (rand() < 0.65) m.slab(0, h - 0.36, front, w + 0.12, 0.24, 0.3, spec.frame, MAT.stone, true);

  if (style === 'flat') {
    flatRoof(m, rand, w, d, h, wall);
    o.spots?.push(new Vector3(w * 0.22, h - 0.05, d / 2 - 0.8).applyMatrix4(m.matrix));
  }
  else {
    if (turned) m.push([0, 0, 0], Math.PI / 2);
    const top = tiledRoof(m, rand, turned ? d : w, turned ? w : d, h, wall, roofShade, style === 'hip', age);
    if (!turned && floors > 2 && rand() < 0.3) dormer(m, rand, (rand() - 0.5) * w * 0.5, h + top * 0.12, front * 0.62, wall, roofShade);
    if (turned) m.pop();
    if (rand() < 0.5) aerial(m, rand, (rand() - 0.5) * w * 0.6, h + top * 0.6, (rand() - 0.5) * d * 0.3);
  }

  const faces = [
    { rot: 0, width: w, depth: front, front: true, from: 0, gap: 0.04 },
    { rot: Math.PI / 2, width: d, depth: w / 2, from: 0, gap: sides[1] ? 0.45 : 1 },
    { rot: -Math.PI / 2, width: d, depth: w / 2, from: 0, gap: sides[0] ? 0.45 : 1 },
    { rot: Math.PI, width: w, depth: front, from: bury, gap: 0.28 },
  ];
  faces.forEach((face) => {
    if (face.gap >= 1) return;
    const cols = Math.max(1, Math.floor((face.width - 0.5) / (2.15 + rand() * 0.6)));
    const pitch = face.width / cols;
    m.push([Math.sin(face.rot) * face.depth, 0, Math.cos(face.rot) * face.depth], face.rot);
    const door = face.front ? (rand() * cols) | 0 : -1;
    const proud = face.front && band < 0.3 ? 0.05 : 0;
    const balconied = face.front && floors > 2 && rand() < 0.42 ? (rand() * cols) | 0 : -1;
    for (let floor = face.from; floor < floors; floor++) {
      const fy = floor === 0 ? 0 : ground + (floor - 1) * fh;
      for (let c = 0; c < cols; c++) {
        const wx = (c - (cols - 1) / 2) * pitch + (rand() - 0.5) * 0.06;
        if (floor === 0 && face.front) {
          m.push([0, 0, proud]);
          if (c === door) {
            const dc = tone(spec.shutter || [0.16, 0.085, 0.04], 0.6 + rand() * 0.7);
            m.slab(wx, 0, 0.03, 1.5, 2.6, 0.12, spec.frame, MAT.stone);
            m.plate(wx, 0, 0.1, 1.1, 2.35, dc, MAT.wood);
            m.slab(wx, -0.3, 0.3, 1.6, 0.42, 0.6, STONE, MAT.stone);
            if (detail > 0.5 && rand() < 0.6) pot(m, rand, wx + (rand() < 0.5 ? -1 : 1), 0, 0.35, 0.8 + rand() * 0.7);
          } else if (shop) {
            // an arch or a wide shop front, dark inside
            m.slab(wx, 0, 0.02, pitch * 0.8, 2.85, 0.1, spec.frame, MAT.stone);
            m.plate(wx, 0, 0.08, pitch * 0.68, 2.6, [0.028, 0.022, 0.018], MAT.cloth);
            if (rand() < 0.7) awning(m, rand, wx, 3.15, pitch * 0.86);
          } else if (rand() < 0.75) window_(m, rand, wx, 0.95, { ...spec, h: spec.h * 0.8 });
          m.pop();
          continue;
        }
        if (rand() < face.gap) continue;
        const small = rand() < (face.front ? 0.03 : 0.2) || (floor === floors - 1 && floors > 3 && spec.h > 1.5);
        const tall = c === balconied && floor > 0 && floor < floors - 1 + (rand() < 0.5 ? 1 : 0);
        if (tall) {
          window_(m, rand, wx, fy + 0.16, { ...spec, h: 2.15, flowers: 0 });
          balcony(m, rand, wx, fy, Math.min(pitch * 1.05, 2.3), spec);
          o.spots?.push(new Vector3(wx, fy + 0.13, 0.62).applyMatrix4(m.matrix));
          if (rand() < 0.3 * detail) laundry(m, rand, [wx - 0.95, fy + 1.02, 1.04], [wx + 0.95, fy + 1.02, 1.04]);
          else if (rand() < 0.5 * detail) leaves(m, rand, wx, fy + 0.9, 0.98, 0.9, 0.25, 0.16, 16, 0.3, spec.bloom);
        } else window_(m, rand, wx, fy + 0.85 + (small ? 0.25 : 0), small ? { ...spec, w: spec.w * 0.8, h: spec.h * 0.6 } : spec);
      }
    }
    if (face.front && rand() < 0.6) m.rod([face.width / 2 - 0.15, -0.2, 0.1], [face.width / 2 - 0.15, h - 0.15, 0.1], 0.1, rand() < 0.5 ? [0.16, 0.085, 0.05] : [0.24, 0.24, 0.22], MAT.paint);
    if (face.front && !shop && rand() < 0.14) awning(m, rand, 0, ground - 0.1, w * 0.6, 1.2);
    if (face.front && detail > 0.5 && rand() < 0.17) {
      const ly = ground + fh * (0.75 + ((rand() * (floors - 1)) | 0));
      if (ly < h - 0.5) laundry(m, rand, [-w / 2 + 0.2, ly, 0.5], [w / 2 - 0.2, ly, 0.5]);
    }
    m.pop();
  });
  if (detail > 0.5 && rand() < 0.1) creeper(m, rand, (rand() < 0.5 ? -1 : 1) * (w / 2 - 0.5), h * (0.4 + rand() * 0.3), front, rand() < 0.65 ? BLOOMS[0] : GREEN);
  m.pop();
  m.setWear(0.3, 8);
  return h;
}
