// The whale's measurements, shared by the swim, the camera and the sound. The animal itself is made in Blender by
// tools/blender/whale.py, which uses the same numbers: 40 m long, snout at the origin, forward +x, up +y, right +z.
export const LENGTH = 40;
/** Where a flipper joins, as shares of the length: s behind the snout, y up, z out. */
export const FIN = { s: 0.335, y: -0.05, z: 0.078, length: 0.315 };
/** Flukes: half their span, and the share of the length they hinge at. */
export const FLUKE = { span: 0.168, s: 0.985 };
