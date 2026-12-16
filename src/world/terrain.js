// The ground: one warped grid, fine under the town and coarse out to the mountains, and the coast map the sea reads.
import * as THREE from 'three/webgpu';
import { wgslFn, texture, texture3D, sampler, positionWorld, normalWorld, uv } from 'three/tsl';
import { config } from '../config.js';
import { U } from '../core/uniforms.js';
import { clamp, smoothstep } from '../core/math.js';
import { skyLib, shadowLib, lightInputs, LIGHT_PARAMS } from '../sky/lib.js';
import { heightLib } from './heights.js';
import { groundHeight, inland, wildness, breakwaterDistance, openness, cove, rockCoast } from './land.js';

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
fn groundShade(wp: vec3f, nrm: vec3f, info: vec2f, cam: vec3f, hmap: texture_2d<f32>, nz: texture_2d<f32>, sr: sampler, rk: texture_3d<f32>, rs: sampler, ${LIGHT_PARAMS}) -> vec4f {
  let toEye = cam - wp;
  let dist = length(toEye);
  let V = toEye / dist;
  var n = normalize(nrm);
  let wild = info.x;
  let d = info.y;
  let near = 1.0 - smoothstep(120.0, 420.0, dist);
  // rock is read across its face, not from above
  let w = abs(n);
  let sideUV = select(wp.zy, wp.xy, w.z > w.x);
  let tall = smoothstep(0.84, 0.66, n.y);
  let a = mix(textureSample(nz, sr, wp.xz * 0.0113), textureSample(nz, sr, sideUV * 0.0113), tall);
  let b = mix(textureSample(nz, sr, wp.xz * 0.071), textureSample(nz, sr, sideUV * 0.071), tall);
  let c = mix(textureSample(nz, sr, wp.xz * 0.39), textureSample(nz, sr, sideUV * 0.39), tall);
  let cx = textureSample(nz, sr, wp.xz * 0.071 + vec2f(0.008, 0.0));
  let cz = textureSample(nz, sr, wp.xz * 0.071 + vec2f(0.0, 0.008));
  let pix = length(fwidth(wp)) * 0.7;
  let far1 = textureSample(nz, sr, wp.xz * 0.0019);

  // maquis: dark olive scrub nearly everywhere, straw grass only where it opens up
  let cover = smoothstep(0.2, 0.42, a.r * 0.5 + b.r * 0.34 + c.a * 0.24 + far1.r * 0.22 - 0.12);
  let straw = mix(vec3f(0.17, 0.128, 0.06), vec3f(0.115, 0.1, 0.043), b.g);
  let bush = mix(vec3f(0.02, 0.026, 0.01), vec3f(0.056, 0.058, 0.021), c.r * 0.7 + b.a * 0.4);
  var ground = mix(straw, bush, cover * 0.95) * (0.7 + 0.5 * c.a);
  // ---- open hillside: never one green. Oak wood, broom, dry grass and bare earth lie in patches with ragged borders,
  // cut by old terrace walls and goat tracks, with the rock showing through where the soil has gone.
  let p1 = mix(textureSample(nz, sr, wp.xz * 0.0047 + vec2f(0.37, 0.11)), textureSample(nz, sr, sideUV * 0.0047 + vec2f(0.37, 0.11)), tall);
  let p2 = mix(textureSample(nz, sr, wp.xz * 0.0187 + vec2f(0.71, 0.53)), textureSample(nz, sr, sideUV * 0.0187 + vec2f(0.71, 0.53)), tall);
  let patchA = p1.r * 0.55 + a.r * 0.27 + p2.r * 0.2;
  let patchB = p1.a * 0.5 + a.a * 0.28 + p2.g * 0.24;
  let back = smoothstep(380.0, 900.0, d);
  let oak = smoothstep(0.45, 0.51, patchA + back * 0.06);
  let broom = smoothstep(0.52, 0.58, patchB) * (1.0 - oak);
  let dry = smoothstep(0.43, 0.36, patchB) * (1.0 - oak) * (1.0 - back * 0.6);
  let fr = mix(textureSample(nz, sr, wp.xz * 0.093 + vec2f(0.2, 0.6)), textureSample(nz, sr, sideUV * 0.093 + vec2f(0.2, 0.6)), tall);
  // every bush and tree stands for itself: a round crown, lit on the sun's side, with its shadow on the ground behind
  let onSand = smoothstep(107.0, 111.0, wp.x) * (1.0 - smoothstep(334.0, 342.0, wp.x)) * (1.0 - smoothstep(32.0, 34.0, d));
  let seen = wild * smoothstep(18.0, 70.0, dist) * (1.0 - onSand);
  let steepish = smoothstep(0.62, 0.4, n.y);
  let wish = clamp(oak * 1.1 + broom * 0.42 + (1.0 - dry) * 0.42 - steepish * 0.5 + (p2.r * 0.6 + a.r * 0.4 - 0.5) * 2.2, 0.0, 1.0);
  // no two crowns are the same round shape
  let rough3 = vec3f(c.r - 0.5, c.a - 0.5, c.g - 0.4) + vec3f(fr.r - 0.5, fr.a - 0.5, fr.g - 0.4) * 1.6;
  let sunFlat = normalize(SUN - n * dot(SUN, n));
  var big = vec4f(0.0);
  var bigShade = vec4f(0.0);
  var small1 = vec4f(0.0);
  let bigSeen = seen * (1.0 - smoothstep(1.5, 4.5, pix));
  let smallSeen = seen * (1.0 - smoothstep(0.55, 1.7, pix));
  if (bigSeen > 0.0) {
    big = plants(wp + rough3 * 2.6, n, 7.4, wish);
    if (big.w < 0.5) { bigShade = plants(wp + rough3 * 2.6 + sunFlat * 2.0 + n * 0.5, n, 7.4, wish); }
  }
  if (smallSeen > 0.0) { small1 = plants(wp + rough3 * 1.1 + vec3f(91.0, 17.0, 45.0), n, 2.9, clamp(wish + 0.2, 0.0, 0.85)); }
  let isBig = step(0.5, big.w) * bigSeen;
  let isSmall = step(0.5, small1.w) * smallSeen * (1.0 - isBig);
  let crown = fr.r;
  let tuft = smoothstep(0.3, 0.66, crown);
  var cloth = mix(vec3f(0.026, 0.035, 0.013), vec3f(0.062, 0.068, 0.023), p2.a);
  cloth = mix(cloth, vec3f(0.013, 0.02, 0.008), oak * 0.85);
  cloth = mix(cloth, vec3f(0.098, 0.094, 0.022), broom * (0.35 + 0.6 * fr.g));
  let earth = mix(vec3f(0.142, 0.11, 0.062), vec3f(0.112, 0.096, 0.06), fr.a);
  // in the open the plants stand apart and the ground shows between them
  let gaps = mix(smoothstep(0.42, 0.3, crown + oak * 0.25 - dry * 0.2 - broom * 0.03 + back * 0.06), 0.62, bigSeen);
  let under = mix(earth, mix(vec3f(0.125, 0.112, 0.046), vec3f(0.075, 0.078, 0.028), p2.r), smoothstep(0.3, 0.6, fr.a * 0.6 + (1.0 - dry) * 0.3));
  var hillside = mix(cloth * mix(0.6, 1.4, tuft), under * (0.75 + 0.5 * c.r), gaps * (1.0 - oak * 0.6));
  // goat tracks and a cart road, winding
  let way = min(abs(p1.g * 0.6 + a.g * 0.14 + p2.r * 0.03 - 0.36), abs(p1.b * 0.5 + p1.r * 0.3 + p2.a * 0.04 - 0.47) * 1.3);
  let track = (1.0 - smoothstep(0.0025, 0.0065, way)) * (1.0 - oak * 0.6);
  hillside = mix(hillside, vec3f(0.24, 0.195, 0.135) * (0.8 + 0.4 * c.a), track * 0.8);
  // bones of rock through the soil
  let bone = smoothstep(0.64, 0.72, p2.g * 0.5 + fr.r * 0.2 + a.a * 0.32 + (1.0 - n.y) * 0.16);
  hillside = mix(hillside, mix(vec3f(0.085, 0.078, 0.07), vec3f(0.19, 0.168, 0.142), fr.r) * (0.6 + 0.8 * c.r), bone * 0.85);
  hillside *= 1.0 - 0.5 * step(0.5, bigShade.w) * bigSeen;
  ground = mix(ground, hillside, wild * smoothstep(30.0, 110.0, dist));
  // dry-stone terraces follow the contours in patches, with a row of vines on each
  let patchy = smoothstep(0.44, 0.52, a.g * 0.35 + far1.a * 0.4 + p1.a * 0.25) * wild * smoothstep(60.0, 100.0, d) * (1.0 - smoothstep(330.0, 470.0, d)) * (1.0 - oak * 0.7);
  let level = (wp.y + (b.r - 0.5) * 0.35 + (a.r - 0.5) * 1.6) / 3.4;
  let lf = fract(level);
  let stone = smoothstep(0.0, 0.03, lf) * (1.0 - smoothstep(0.2, 0.23, lf));
  let vines = mix(vec3f(0.05, 0.062, 0.016), vec3f(0.15, 0.122, 0.06), smoothstep(0.42, 0.78, lf)) * (0.55 + 0.9 * fr.r);
  ground = mix(ground, vines, patchy * 0.8);
  ground = mix(ground, vec3f(0.25, 0.212, 0.16) * (0.45 + 0.9 * c.r), stone * patchy * 0.85 * smoothstep(0.25, 0.5, p2.r + 0.12) * (1.0 - smoothstep(500.0, 1200.0, dist)));
  // the town's own ground: trodden earth and old paving
  let seam = 1.0 - smoothstep(0.0, 0.1, c.b);
  var paved = mix(vec3f(0.33, 0.27, 0.2), vec3f(0.24, 0.2, 0.155), b.r) * (0.72 + 0.5 * c.r) * (1.0 - seam * 0.3 * near);
  // the plants themselves, over whatever they grow on
  let idB = fract(big.w);
  let idS = fract(small1.w);
  let leafB = mix(mix(vec3f(0.034, 0.044, 0.018), vec3f(0.066, 0.076, 0.027), idB), vec3f(0.098, 0.1, 0.052), step(0.8, idB)) * (0.6 + 0.8 * c.r);
  let leafS = mix(mix(vec3f(0.046, 0.052, 0.021), vec3f(0.094, 0.09, 0.033), idS), vec3f(0.14, 0.12, 0.05), step(0.82, idS)) * (0.6 + 0.8 * c.r);
  ground = mix(ground, leafS, isSmall);
  ground = mix(ground, leafB, isBig);
  ground = mix(paved, ground, smoothstep(0.25, 0.75, wild + (b.r - 0.5) * 0.5));

  // rock: slabs lying at a tilt, split by joints running across them, each slab its own grey. Read on three planes
  // so nothing is ever stretched down a face.
  let pw = pow(w, vec3f(5.0)) / dot(pow(w, vec3f(5.0)), vec3f(1.0));
  let tilt = vec3f(wp.x * 0.82 + wp.y * 0.57, wp.y * 0.82 - wp.x * 0.57, wp.z);
  let k1 = rockAt(tilt, 0.0062, pw, nz, sr);
  let high = max(smoothstep(330.0, 800.0, d), smoothstep(90.0, 170.0, wp.y));
  // bare only where it is too steep to grow, broken up so that it comes in crags and never as a band
  let lean = n.y + (k1.r - 0.5) * 0.7 + (fr.r - 0.5) * 0.3 + (a.r - 0.5) * 0.5 + (far1.r - 0.46) * 1.2;
  var steep = smoothstep(mix(0.72, 0.5, high), mix(0.52, 0.24, high), lean) * smoothstep(0.1, 0.5, wild);
  // blocks split along joints, read straight out of a solid, so no face of the mountain is ever stretched
  let cell = vec3f(1.0, 1.7, 1.0);
  let eps = max(0.8, pix * 1.3);
  var h0 = 0.45;
  var bump3 = vec3f(0.0);
  var facet = vec3f(0.0);
  var crack = 0.0;
  var tone = 1.0;
  let sunHere = sunAt(wp + normalize(nrm) * 0.5, 1.6, smat, smap, sh, wmat, wmap, vol, sv);
  if (steep > 0.03) {
    h0 = rockHeight(tilt * cell, pix, rk, rs);
    // which way every block faces matters most where the sun lands
    if (sunHere > 0.02) {
      let hc = rockLow(tilt * cell, pix, rk, rs);
      bump3 = (vec3f(rockLow((tilt + vec3f(eps, 0.0, 0.0)) * cell, pix, rk, rs), rockLow((tilt + vec3f(0.0, eps, 0.0)) * cell, pix, rk, rs), rockLow((tilt + vec3f(0.0, 0.0, eps)) * cell, pix, rk, rs)) - hc) / eps * smoothstep(0.02, 0.2, sunHere);
    }
    // the face is split into blocks, big ones and within them small ones: each leans its own way and has its own grey,
    // with an open joint between it and the next
    if (pix < 0.8 && steep > 0.05) {
      let q1 = tilt + (rough3 * 0.9 + vec3f(b.r - 0.5, b.a - 0.5, b.g - 0.5) * 2.0);
      let b1 = blocks(q1 / (vec3f(7.5, 3.6, 7.5) * mix(0.8, 1.5, smoothstep(0.35, 0.65, a.r))));
      let w1 = max(0.035, pix * 0.2);
      let k1c = (1.0 - smoothstep(0.22, 0.8, pix)) * mix(1.0, 0.45, smoothstep(0.3, 0.7, b.a));
      crack = (1.0 - smoothstep(w1 * 0.4, w1 * 1.7, b1.w)) * k1c;
      facet = b1.xyz * 1.15 * k1c;
      tone = 1.0 + (fract(b1.x * 7.3 + b1.z * 3.1) - 0.5) * 0.5 * k1c;
      if (pix < 0.34) {
        let b2 = blocks((q1 + rough3 * 0.5) / vec3f(2.6, 1.5, 2.6) + 31.0);
        let w2 = max(0.05, pix * 0.55);
        let k2c = 1.0 - smoothstep(0.14, 0.34, pix);
        crack = max(crack, (1.0 - smoothstep(w2 * 0.4, w2 * 1.6, b2.w)) * 0.7 * k2c);
        facet += b2.xyz * 0.7 * k2c;
        tone *= 1.0 + (fract(b2.y * 5.7 + b2.z * 9.1) - 0.5) * 0.36 * k2c;
      }
      // it ends at a joint, not in a blur
      steep = mix(steep, smoothstep(0.32, 0.52, steep + (tone - 1.0) * 0.5), k1c);
    }
  }
  // back out of the tilted frame
  let slope3 = vec3f(bump3.x * 0.82 - bump3.y * 0.57, bump3.x * 0.57 + bump3.y * 0.82, bump3.z);
  let joint = smoothstep(0.42, 0.29, h0);
  var rock = mix(vec3f(0.07, 0.065, 0.058), vec3f(0.17, 0.15, 0.125), smoothstep(0.3, 0.6, h0));
  rock = mix(rock, vec3f(0.17, 0.12, 0.078), smoothstep(0.52, 0.7, k1.a * 0.6 + fr.g * 0.4) * 0.4);
  rock *= (1.0 - joint * 0.45) * (0.8 + 0.4 * c.a) * tone * (1.0 - crack * 0.72);
  // laid down in beds that run straight and slanting across the whole face, some harder and paler than others
  let lie = tilt.y + (k1.r - 0.5) * 3.0;
  let beds = smoothstep(0.36, 0.6, textureSample(nz, sr, vec2f(lie * 0.034, 0.31)).r);
  rock *= mix(0.62, 1.3, mix(0.5, beds, smoothstep(0.35, 0.6, k1.b * 0.4 + a.r * 0.6)));
  // scrub hangs on wherever there is a ledge
  let hold = smoothstep(0.5, 0.6, k1.g * 0.3 + fr.r * 0.3 + (n.y + slope3.y * 6.0) * 0.4);
  rock = mix(rock, bush * 1.3, hold * 0.85);
  rock = mix(rock, leafB, isBig);
  rock = mix(rock, leafS, isSmall * 0.8);
  var col = mix(ground, rock, steep);
  // sand, darker where the last wave has been
  // its inland side breaks up into tufts and drifts
  let drift = (b.r - 0.5) * 5.0 + (c.a - 0.5) * 2.4;
  let sandy = smoothstep(109.0, 112.0, wp.x + drift) * (1.0 - smoothstep(332.0, 340.0, wp.x + drift * 3.0)) * (1.0 - smoothstep(31.2, 32.6, d + drift * 0.4));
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
  // every block of rock faces its own way
  n = normalize(n - (slope3 - n * dot(slope3, n)) * 9.0 * steep * (1.0 - hold * 0.6));
  n = normalize(n + (facet - n * dot(facet, n)) * steep * (1.0 - hold * 0.7));
  // and every crown is round
  let round1 = isBig * big.xyz + isSmall * small1.xyz * 0.85;
  let bulge = clamp(dot(round1, round1), 0.0, 0.9);
  n = normalize(mix(n, normalize(nrm), clamp(isBig + isSmall, 0.0, 1.0)) * sqrt(1.0 - bulge) + round1 + (vec3f(c.r, c.a, fr.r) - 0.5) * 0.7 * (isBig + isSmall));

  let sunlit = (1.0 - max(joint * 0.5, crack * 0.6) * steep) * sunHere;
  let wrap = clamp((dot(n, SUN) + 0.12 * cover) / (1.0 + 0.12 * cover), 0.0, 1.0);
  let open = skyView(hmap, sr, wp, vec3f(0.0));
  let amb = mix(GNDAMB, SKYAMB, n.y * 0.5 + 0.5) * (0.2 + 0.8 * open) + vec3f(0.05, 0.03, 0.016) * (1.0 - open);
  // light in the shade still has a direction: most of it comes from the bright side of the sky
  let side = mix(0.36, 1.6, dot(n, normalize(vec3f(SUN.x, 0.62, SUN.z))) * 0.5 + 0.5);
  let cool = mix(vec3f(1.0), vec3f(1.12, 1.22, 1.42), wild * (1.0 - sunHere));
  var out = col * (SUNCOL * wrap * sunlit * 0.9 + amb * side * cool);
  // wet sand mirrors the sky at a low angle
  let F = pow(1.0 - max(dot(n, V), 0.0), 5.0);
  out += atmos(reflect(-V, vec3f(0.0, 1.0, 0.0)) * vec3f(1.0, 1.0, 1.0)) * F * wet * sandy * 0.7;
  out = aerial(out, cam, wp);
  return vec4f(out, 2.0 + log(max(dist, 1.0)));
}
// Never finer than the picture can show: from afar the small cracks would only flicker, and cost the most to read.
fn rockHeight(q: vec3f, pix: f32, rk: texture_3d<f32>, rs: sampler) -> f32 {
  var h = rockLow(q, pix, rk, rs);
  let k = 1.0 - smoothstep(0.3, 0.6, pix);
  if (k > 0.0) { h = mix(h, textureSampleLevel(rk, rs, q.yzx * 0.043 + vec3f(0.6, 0.2, 0.4), 0.0).b, 0.18 * k); }
  return h;
}
fn rockLow(q: vec3f, pix: f32, rk: texture_3d<f32>, rs: sampler) -> f32 {
  var h = textureSampleLevel(rk, rs, q * 0.0058, 0.0).g;
  let k = 1.0 - smoothstep(0.8, 1.6, pix);
  if (k > 0.0) { h = mix(h, textureSampleLevel(rk, rs, q.zxy * 0.0171 + vec3f(0.3, 0.7, 0.1), 0.0).g, 0.4 * k); }
  return h;
}
// A solid broken into blocks: which way this one leans (-0.5..0.5 each way), and how far it is to the nearest joint.
fn blocks(p: vec3f) -> vec4f {
  let i = floor(p - 0.5);
  var f1 = 9.0;
  var f2 = 9.0;
  var own = vec3f(0.0);
  for (var k = 0; k < 8; k++) {
    let c = i + vec3f(f32(k & 1), f32((k >> 1) & 1), f32((k >> 2) & 1));
    let v = p - (c + 0.16 + 0.68 * cell3(c + 11.5));
    let d = dot(v, v);
    if (d < f1) { f2 = f1; f1 = d; own = c; } else if (d < f2) { f2 = d; }
  }
  return vec4f(cell3(own + 5.5) - 0.5, sqrt(f2) - sqrt(f1));
}
fn cell3(p: vec3f) -> vec3f {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}
// Round plants scattered in space: where the ground cuts through one, it grows there. Gives the way its crown bulges, and
// in w one plus a number of its own, or nothing at all.
fn plants(p: vec3f, n: vec3f, size: f32, keep: f32) -> vec4f {
  let q = p / size;
  let i = floor(q - 0.5);
  var best = 0.0;
  var found = vec4f(0.0);
  for (var k = 0; k < 8; k++) {
    let c = i + vec3f(f32(k & 1), f32((k >> 1) & 1), f32((k >> 2) & 1));
    let h = cell3(c + 0.5);
    if (h.x > keep) { continue; }
    let v = q - (c + 0.28 + 0.44 * cell3(c + 37.5));
    let dn = dot(v, n);
    let r = 0.25 + 0.2 * h.y;
    let rr = r * r - dn * dn;
    if (rr < 0.012) { continue; }
    let t = v - n * dn;
    let up = rr - dot(t, t);
    if (up > best) { best = up; found = vec4f(t / sqrt(rr), 1.0 + h.z * 0.999); }
  }
  return found;
}
fn rockAt(p: vec3f, f: f32, w: vec3f, nz: texture_2d<f32>, sr: sampler) -> vec4f {
  let q = p * f;
  return textureSample(nz, sr, q.zy) * w.x + textureSample(nz, sr, q.xz) * w.y + textureSample(nz, sr, q.xy) * w.z;
}
`, [skyLib, shadowLib, heightLib]);

export function buildTerrain(deps) {
  const mat = new THREE.NodeMaterial();
  const nz = texture(deps.noise2D), rk = texture3D(deps.rock);
  mat.fragmentNode = groundShade({ wp: positionWorld, nrm: normalWorld, info: uv(), cam: U.camPos, hmap: texture(deps.heights), nz, sr: sampler(nz), rk, rs: sampler(rk), ...lightInputs(deps) });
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
      const off = Math.min(-d + cove(x, z) * rockCoast(x), breakwaterDistance(x, z) - 7.5);
      const rocky = rockCoast(x);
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
