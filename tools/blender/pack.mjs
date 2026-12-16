// Packs the whale Blender wrote (30 MB of plain floats) into the small file the page carries.
//   node tools/blender/pack.mjs whale-raw.glb src/whale/whale.glb
import { NodeIO, Accessor } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { weld, reorder, prune, dedup } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import fs from 'node:fs';

const [src, dst] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src);

// half a millimetre for places, sixteen bits for light and paint, eight for what only fades
const KIND = { NORMAL: Int16Array, TEXCOORD_0: Uint16Array, _BIO: Int16Array, _FEA: Uint16Array, _MIX: Uint8Array, WEIGHTS_0: Uint8Array, JOINTS_0: null };
const MAX = new Map([[Int16Array, 32767], [Uint16Array, 65535], [Uint8Array, 255]]);
await doc.transform(weld());
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  for (const name of prim.listSemantics()) {
    const a = prim.getAttribute(name), v = a.getArray();
    if (name === 'POSITION') { a.setArray(Float32Array.from(v, (x) => Math.round(x * 2048) / 2048)); continue; }
    if (name === 'JOINTS_0') { a.setArray(Uint8Array.from(v)); continue; }
    const T = KIND[name];
    if (!T) { prim.setAttribute(name, null); console.log('dropped', name); continue; }
    const m = MAX.get(T), n = a.getElementSize(), k = a.getCount(), out = new T(v.length), e = [];
    let over = 0;
    for (let i = 0; i < k; i++) {
      a.getElement(i, e);
      for (let j = 0; j < n; j++) { if (Math.abs(e[j]) > 1.001) over++; out[i * n + j] = Math.round(Math.max(T === Int16Array ? -1 : 0, Math.min(1, e[j])) * m); }
    }
    if (over) console.log(name, 'clipped', over);
    a.setNormalized(true).setArray(out);
  }
}
await doc.transform(prune({ keepAttributes: true, keepExtras: true }), dedup(), reorder({ encoder: MeshoptEncoder, target: 'size' }));
doc.createExtension(KHRMeshQuantization).setRequired(true);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(dst, doc);

const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
console.log(`${dst}: ${(fs.statSync(dst).size / 1e6).toFixed(2)} MB, ${prim.getAttribute('POSITION').getCount()} points, ${prim.getIndices().getCount() / 3} triangles,`,
  `${doc.getRoot().listSkins()[0].listJoints().length} bones,`, prim.listSemantics().join(' '));
