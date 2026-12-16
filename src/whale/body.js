// The whale Blender wrote (whale.glb): its skin, and the bones that carry it.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import file from './whale.glb?url';
import { LENGTH, FIN, FLUKE } from './anatomy.js';
import { spine, finFrame } from './swim.js';

// custom numbers on every point (see tools/blender/whale.py)
const NAMES = { position: 3, normal: 3, uv: 2, _bio: 4, _fea: 4, _mix: 4, skinindex: 4, skinweight: 4 };
const TO = { _bio: 'bio', _fea: 'fea', _mix: 'blend', skinindex: 'joints', skinweight: 'weights' };

export async function loadBody() {
  const bytes = await (await fetch(file)).arrayBuffer();
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, '');
  let mesh = null, rig = null;
  gltf.scene.traverse((o) => { if (o.isSkinnedMesh) mesh = o; if (o.userData.fin_bones) rig = o; });
  const src = {}, geometry = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(mesh.geometry.attributes)) src[name.toLowerCase()] = a;
  for (const [name, size] of Object.entries(NAMES)) {
    const a = src[name], out = new Float32Array(a.count * size);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k);
    geometry.setAttribute(TO[name] || name, new THREE.BufferAttribute(out, size));
  }
  geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(mesh.geometry.index.array), 1));
  return { geometry, rig: new Rig(mesh.skeleton.bones.map((b) => b.name), rig.userData) };
}

const M = () => new THREE.Matrix4(), V = (x, y, z) => new THREE.Vector3(x, y, z);
const ONE = V(1, 1, 1), MIRROR = M().makeScale(1, 1, -1);

/** Turns a pose of the swim into one matrix per bone, from rest pose to world. */
class Rig {
  constructor(names, { rest, fin_bones: finAt, fluke_bones: flukeAt, spine: [count, sMax] }) {
    const [droop, sweep, pitch, flex] = rest;
    const still = { droop, sweep, pitch, flex };
    this.bones = names.map((name) => {
      const m = name.match(/^(?:(spine)|([RL])_(fin|fluke))_(\d+)$/), i = Number(m[4]);
      if (m[1]) { const s = (i / (count - 1)) * sMax; return { s, back: M().makeTranslation(s * LENGTH, 0, 0) }; }
      const side = m[2] === 'R' ? 1 : -1;
      if (m[3] === 'fin') return { s: FIN.s, side, fin: finAt[i], back: this.fin(still, finAt[i], side, M()).invert().multiply(M().makeTranslation(FIN.s * LENGTH, 0, 0)) };
      return { s: FLUKE.s, side, fluke: flukeAt[i], back: M().makeTranslation(FLUKE.s * LENGTH, 0, -side * flukeAt[i] * FLUKE.span * LENGTH) };
    });
    this.data = new Float32Array(names.length * 3 * 4);
    this.tex = new THREE.DataTexture(this.data, names.length, 3, THREE.RGBAFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
  }

  fin(fin, a, side, out) {
    finFrame(fin, a, out);
    return side > 0 ? out : out.premultiply(MIRROR).multiply(MIRROR);
  }

  update(pose) {
    const n = this.bones.length, d = this.data, m = M(), local = M(), at = { pos: V(0, 0, 0), quat: new THREE.Quaternion() };
    for (let i = 0; i < n; i++) {
      const b = this.bones[i];
      spine(pose, b.s, at);
      m.compose(at.pos, at.quat, ONE);
      if (b.fin !== undefined) m.multiply(this.fin(pose.fins[b.side > 0 ? 0 : 1], b.fin, b.side, local));
      if (b.fluke !== undefined) {
        const span = FLUKE.span * LENGTH;
        m.multiply(local.makeRotationX(-b.side * Math.atan(2 * pose.flex * b.fluke)).setPosition(0, pose.flex * b.fluke * b.fluke * span, b.side * b.fluke * span));
      }
      m.multiply(b.back);
      const e = m.elements;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) d[(r * n + i) * 4 + c] = e[c * 4 + r];
    }
    this.tex.needsUpdate = true;
  }
}
