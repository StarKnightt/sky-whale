# The whale, made in Blender: a humpback 40 m long, sculpted, unfolded and rigged by this script alone.
#
#   blender.exe --background --factory-startup --python tools/blender/whale.py -- out.glb [--preview folder]
#
# 1 body, flippers, flukes and shoulder muscles as plain volumes   2 grown into one skin with a smooth union
# 3 remeshed, finer where the camera gets close                    4 sculpted: lips, pleats, eye, folds, knobs
# 5 barnacles and eyes set on it   6 seams and unfolding   7 shade baked on the GPU   8 spine rig   9 glb
#
# Whale space: x forward (snout at 0, flukes at -40), y up, z to its right, in metres. Blender is (x, -z, y).
import math
import sys
import time

import bpy
import bmesh
import numpy as np
import openvdb as vdb
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = args[0] if args else 'whale-raw.glb'
PREVIEW = args[args.index('--preview') + 1] if '--preview' in args else None
T0 = time.time()
say = lambda *a: print(f'[whale {time.time() - T0:5.1f}s]', *a, flush=True)

L = 40.0
FIN = dict(s=0.335, y=-0.05, z=0.078, length=0.315)
# the flippers are modelled held out and down, half way through their range, so the shoulder never stretches far
REST = dict(droop=0.52, sweep=0.48, pitch=0.05, flex=0.2)
EYE = dict(s=0.226, y=-0.037)
H = 0.168  # half span of the flukes

# ---------------------------------------------------------------- small maths
clamp = lambda v, a=0.0, b=1.0: np.clip(v, a, b)
lerp = lambda a, b, t: a + (b - a) * t
def smoothstep(a, b, x):
    t = clamp((np.asarray(x, float) - a) / (b - a))
    return t * t * (3 - 2 * t)
gauss = lambda x: np.exp(-np.square(x))
spow = lambda v, p: np.sign(v) * np.power(np.abs(v), p)

def curve(keys):
    """Smooth curve through keys that never overshoots them."""
    k = np.array(keys, float)
    x, y = k[:, 0], k[:, 1]
    h = np.diff(x)
    d = np.diff(y) / h
    m = np.zeros(len(x))
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(x) - 1):
        m[i] = 0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])
    def f(v):
        v = clamp(np.asarray(v, float), x[0], x[-1])
        i = np.clip(np.searchsorted(x, v, side='right') - 1, 0, len(h) - 1)
        t = (v - x[i]) / h[i]
        t2, t3 = t * t, t * t * t
        return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h[i] * m[i + 1]
    return f

_lat = np.random.default_rng(91).random((32, 32, 32))
def noise(x, y, z):
    """Value noise, 0..1."""
    xi, yi, zi = (np.floor(v).astype(int) for v in (x, y, z))
    u, v, w = (t * t * (3 - 2 * t) for t in (x - xi, y - yi, z - zi))
    g = lambda a, b, c: _lat[(zi + c) % 32, (yi + b) % 32, (xi + a) % 32]
    a = lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), v)
    b = lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), v)
    return lerp(a, b, w)

# ---------------------------------------------------------------- the body, as shares of its length
top_at = curve([[0, -0.002], [0.004, 0.006], [0.015, 0.0125], [0.035, 0.0175], [0.07, 0.02351], [0.12, 0.0336], [0.17, 0.04604], [0.205, 0.05581], [0.25, 0.06474], [0.32, 0.07597], [0.4, 0.08239], [0.48, 0.084], [0.56, 0.08185], [0.64, 0.07343], [0.72, 0.05892], [0.8, 0.04305], [0.87, 0.0315], [0.93, 0.0215], [0.97, 0.0135], [1, 0.0065], [1.02, 0.002]])
bottom_at = curve([[0, -0.005], [0.004, -0.0165], [0.015, -0.0285], [0.035, -0.041], [0.07, -0.05607], [0.12, -0.0748], [0.17, -0.09347], [0.22, -0.10933], [0.28, -0.1196], [0.35, -0.12477], [0.42, -0.12305], [0.5, -0.1127], [0.58, -0.09539], [0.66, -0.07242], [0.74, -0.05129], [0.82, -0.0375], [0.88, -0.0295], [0.94, -0.0205], [0.97, -0.0145], [1, -0.0075], [1.02, -0.002]])
width_at = curve([[0, 0.003], [0.004, 0.015], [0.015, 0.0275], [0.035, 0.0405], [0.07, 0.05503], [0.12, 0.07127], [0.17, 0.08319], [0.22, 0.09235], [0.28, 0.09951], [0.35, 0.10486], [0.42, 0.10593], [0.5, 0.10112], [0.58, 0.08985], [0.66, 0.07135], [0.74, 0.05085], [0.82, 0.0325], [0.88, 0.0215], [0.94, 0.0155], [0.97, 0.0145], [1, 0.0135], [1.02, 0.006]])
# the line of the mouth: straight back from the tip, then hooking down in front of the eye
mouth_at = curve([[0, -0.004], [0.03, -0.0035], [0.07, -0.002], [0.11, -0.001], [0.145, -0.0035], [0.17, -0.0105], [0.188, -0.0225], [0.2, -0.036], [0.208, -0.05], [0.22, -0.066]])

def section(s):
    top, bot = top_at(s), bottom_at(s)
    head, stock = 1 - smoothstep(0.12, 0.26, s), smoothstep(0.7, 0.9, s)
    mid = lerp(bot, top, lerp(0.47, 0.4, head))
    up = lerp(lerp(1, 0.76, head), 1.22, stock)      # flat-topped head, round body, keeled stock
    down = lerp(lerp(0.92, 0.9, head), 1.15, stock)
    return top, bot, mid, head, up, down

def plain(s, a):
    """a: 0 on the back, pi on the belly, right side first. In shares of the length."""
    s, a = np.broadcast_arrays(np.asarray(s, float), np.asarray(a, float))
    top, bot, mid, head, up, down = section(s)
    c, n = np.cos(a), np.sin(a)
    e = np.where(c > 0, up, down)
    y = np.where(c > 0, mid + (top - mid) * spow(c, e), mid + (mid - bot) * spow(c, e))
    z = width_at(s) * spow(n, e)
    z = z * (1 - 0.2 * head * smoothstep(-0.002, 0.016, y - mouth_at(s)) * smoothstep(0.0, 0.03, s))
    return np.stack([-s, y, z], -1)

def angle_of(s, y, z):
    """The angle `a` of a point near the skin (the inverse of `plain`)."""
    top, bot, mid, head, up, down = section(s)
    v = y - mid
    c = np.where(v > 0, v / np.maximum(top - mid, 1e-5), v / np.maximum(mid - bot, 1e-5))
    e = np.where(v > 0, up, down)
    n = z / np.maximum(width_at(s), 1e-5)
    return np.arctan2(spow(n, 1 / e), spow(c, 1 / e)) % (2 * np.pi)

def side_at(s, y, side):
    a, b = 0.02, math.pi - 0.02
    for _ in range(30):
        m = (a + b) / 2
        if plain(s, m)[1] > y: a = m
        else: b = m
    p = plain(s, a).copy()
    p[2] *= side
    return p

def big_forms(p):
    """Hump, dorsal fin, knuckles, the raised guard of the blowholes, the hollow behind the skull. Shares of the length."""
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    s = -x
    o = p.copy()
    upper = smoothstep(-0.005, 0.02, y)
    o[..., 1] += upper * 0.0062 * gauss((s - 0.605) / 0.045) * gauss(z / 0.022)
    u = (s - 0.572) / 0.078
    ridge = np.exp(-np.power(np.abs(z) / 0.0062, 1.7))
    h = np.where((u > 0) & (u < 1.25), 0.0195 * np.power(clamp(u / 0.76, 0, 1), 1.55) * (1 - smoothstep(0.74, 1.04, u)), 0) * ridge * upper
    o[..., 1] += h
    o[..., 0] -= 1.15 * h * smoothstep(0.3, 0.9, u)
    k = (s - 0.69) / 0.028
    o[..., 1] += np.where((k > 0) & (k < 8), 0.0026 * (1 - k / 9) * np.power(np.abs(np.sin(k * np.pi)), 1.5) * gauss(z / 0.008), 0) * upper
    # splash guard, and the two lips of the nostrils behind it
    o[..., 1] += upper * (0.0062 * gauss((s - 0.196) / 0.011) * gauss(z / 0.017) + 0.0042 * gauss((s - 0.214) / 0.013) * gauss((np.abs(z) - 0.009) / 0.008))
    side = np.abs(z) / np.maximum(width_at(s), 1e-4)
    o[..., 2] -= np.sign(z) * 0.0032 * gauss((s - 0.262) / 0.028) * smoothstep(0.3, 0.9, side) * smoothstep(-0.06, 0.0, y)
    # never a plain tube
    o[..., 2] += np.sign(z) * 0.0016 * 2 * (noise(x * 13 + 5, y * 16, z * 16 + 9) - 0.5) * smoothstep(0.2, 0.6, side)
    return o

# ---------------------------------------------------------------- flipper, in its own space: x to the front edge, y through it, z along it
fin_lead = lambda a: 0.029 + 0.015 * np.sin(clamp(a * 1.5, 0, 1) * np.pi) - 0.05 * a * a - 0.018 * np.power(np.abs(a), 6)
fin_trail = lambda a: -0.028 - 0.012 * smoothstep(0, 0.28, a) - 0.004 * np.sin(clamp(a) * np.pi) - 0.052 * a * a + 0.0165 * a + 0.012 * np.power(np.abs(a), 5)
KNOB = np.array([1, 0.7, 0.75, 1.25, 0.8, 0.75, 0.7, 0.6, 0.55, 0.4])

def fin_point(a, c, up):
    a, c, up = np.broadcast_arrays(np.asarray(a, float), np.asarray(c, float), np.asarray(up, float))
    tip = np.sqrt(clamp(1 - np.power(clamp((a - 0.86) / 0.14), 2.3)))
    lead, trail = fin_lead(a), fin_trail(a)
    mid = lerp(lead, trail, 0.55)
    lead, trail = mid + (lead - mid) * tip, mid + (trail - mid) * tip
    # ten knobs along the front edge, big ones first and fourth as on the real animal
    k = a * 10.6 - 0.75
    w = np.power(clamp(np.cos((k - np.round(k)) * np.pi)), 2.2)
    size = KNOB[np.clip(np.round(k).astype(int), 0, 9)] * smoothstep(0.07, 0.12, a) * (1 - smoothstep(0.93, 1, a))
    lead = lead + 0.0054 * w * size
    trail = trail - 0.002 * np.abs(np.sin(a * 23)) * smoothstep(0.35, 0.6, a) * tip
    chord = lead - trail
    foil = 2.6 * (0.2969 * np.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4)
    thick = foil * chord * lerp(0.4, 0.32, clamp(a))
    # an arm at the root: round, thick and narrow, with the bone in it
    arm = np.exp(-clamp(a, 0, 1) / 0.13)
    thick = lerp(thick, chord * 0.62 * np.sqrt(clamp(c * (1 - c))), arm)
    thick = np.maximum(thick, 0.0016 * np.sqrt(clamp((1 - c) * 9)))
    thick = thick * (1 + 0.5 * w * size * np.exp(-c * 9)) * (0.35 + 0.65 * tip)
    return np.stack([lead - chord * c, up * thick, a * FIN['length']], -1) * L

def fin_matrix(a, r=REST):
    """Body space frame of the right flipper at share a, as the page poses it."""
    ln = FIN['length'] * L
    q = Matrix.Rotation(-r['sweep'], 4, 'Y') @ Matrix.Rotation(r['droop'], 4, 'X') @ Matrix.Rotation(r['pitch'], 4, 'Z')
    tw = (-0.35 * r['pitch'] - 0.1) * a * a
    m = Matrix.Translation((0, -r['flex'] * a * a * ln / 2, a * ln)) @ Matrix.Rotation(math.atan(r['flex'] * a), 4, 'X') @ Matrix.Rotation(tw, 4, 'Z')
    return Matrix.Translation((-FIN['s'] * L, FIN['y'] * L, FIN['z'] * L)) @ q @ m

def fin_bend(p, side):
    """Straight flipper -> its rest pose in body space. `side` 1 right, -1 left."""
    ln = FIN['length'] * L
    a = p[..., 2] / ln
    af = np.maximum(a, 0)
    tw = (-0.35 * REST['pitch'] - 0.1) * af * af
    x = p[..., 0] * np.cos(tw) - p[..., 1] * np.sin(tw)
    y = p[..., 0] * np.sin(tw) + p[..., 1] * np.cos(tw) - REST['flex'] * af * af * ln / 2
    m = np.array(fin_matrix(0.0))
    q = np.stack([x, y, p[..., 2], np.ones_like(x)], -1) @ m.T
    q = q[..., :3].copy()
    q[..., 2] *= side
    return q

def fin_unbend(p):
    """Body space -> the straight flipper's own space. Works on either side."""
    ln = FIN['length'] * L
    q = np.stack([p[..., 0], p[..., 1], np.abs(p[..., 2]), np.ones_like(p[..., 0])], -1) @ np.array(fin_matrix(0.0).inverted()).T
    af = np.maximum(q[..., 2] / ln, 0)
    y = q[..., 1] + REST['flex'] * af * af * ln / 2
    tw = -(-0.35 * REST['pitch'] - 0.1) * af * af
    return np.stack([q[..., 0] * np.cos(tw) - y * np.sin(tw), q[..., 0] * np.sin(tw) + y * np.cos(tw), q[..., 2]], -1)

# ---------------------------------------------------------------- flukes: x along the body, y through them, z out to the side
fluke_lead = lambda u: -0.921 - H * (0.02 + 0.2 * u + 0.5 * u * u + 0.2 * np.power(u, 5))
def fluke_trail(u):
    r = (noise(u * 22, 3.3 + 0 * u, 1 + 0 * u) - 0.5) * 1.2 + (noise(u * 64, 8.3 + 0 * u, 1 + 0 * u) - 0.5) * 0.8
    lobe = 0.24 * np.power(np.sin(clamp(u * 1.12) * np.pi), 0.75) * (1 - 0.35 * u)
    return -0.9925 - H * (lobe + 0.36 * np.power(u, 2.4)) + H * 0.026 * r * smoothstep(0.03, 0.12, u)

def fluke_edge(u):
    """The rear edge as built: never too narrow a blade, and a notch in the middle between two rounded lobes."""
    return np.minimum(fluke_trail(u), fluke_lead(u) - H * 0.66 * (1 - u) - H * 0.2) + H * 0.31 * gauss(u / 0.055)

def fluke_bow(u, c, chord):
    return H * (0.07 * np.sin(u * np.pi * 0.8) - 0.13 * u ** 3) - chord * 0.07 * np.sin(c * np.pi) * u

def fluke_point(u, c, up):
    u, c, up = np.broadcast_arrays(np.asarray(u, float), np.asarray(c, float), np.asarray(up, float))
    # firm blunt tips: the edges close over the last tenth instead of running out to a thread
    tip = np.sqrt(clamp(1 - np.power(clamp((u - 0.87) / 0.13), 2.4)))
    lead = fluke_lead(u)
    trail = fluke_edge(u)
    mid = lerp(lead, trail, 0.6)
    lead, trail = mid + (lead - mid) * tip, mid + (trail - mid) * tip
    chord = lead - trail
    foil = 2.6 * (0.2969 * np.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1 * c ** 4)
    thick = chord * lerp(0.3, 0.34, u) + 0.019 * gauss(u / 0.11) * (1 - c * 0.8)
    return np.stack([lead - chord * c, up * np.maximum(foil * thick, 0.0016 * np.sqrt(clamp((1 - c) * 9)) * (0.4 + 0.6 * tip)) + fluke_bow(u, c, chord), u * H], -1) * L

# ---------------------------------------------------------------- volumes
def grid_mesh(P, wrap_j, cap):
    """Points (ni, nj, 3) -> vertices and quads; both ends closed to a point."""
    ni, nj = P.shape[:2]
    v = P.reshape(-1, 3)
    i, j = np.meshgrid(np.arange(ni - 1), np.arange(nj if wrap_j else nj - 1), indexing='ij')
    j2 = (j + 1) % nj
    q = np.stack([i * nj + j, (i + 1) * nj + j, (i + 1) * nj + j2, i * nj + j2], -1).reshape(-1, 4)
    tris = []
    if cap:
        n = len(v)
        v = np.vstack([v, P[0].mean(0), P[-1].mean(0)])
        for jj in range(nj):
            k = (jj + 1) % nj
            tris += [(n, jj, k), (n + 1, (ni - 1) * nj + k, (ni - 1) * nj + jj)]
    return v.astype(np.float32), q.astype(np.uint32), np.array(tris, np.uint32).reshape(-1, 3)

def body_volume():
    s = np.concatenate([np.linspace(0.0005, 0.03, 40), np.linspace(0.032, 1.02, 620)])
    a = np.linspace(0, 2 * np.pi, 360, endpoint=False)
    return grid_mesh(big_forms(plain(s[:, None], a[None])) * L, True, True)

def loop_c(n):
    c = np.linspace(0, 1, n) ** 1.6
    return np.concatenate([c, c[-2:0:-1]]), np.concatenate([np.ones(n), -np.ones(n - 2)])

def fin_volume(side):
    c, up = loop_c(40)
    a = np.concatenate([np.linspace(-0.09, 0.86, 240), 0.86 + 0.14 * np.sin(np.linspace(0.02, np.pi / 2, 40))])
    return grid_mesh(fin_bend(fin_point(a[:, None], c[None], up[None]), side), True, True)

def fluke_volume(side):
    c, up = loop_c(44)
    u = np.concatenate([np.linspace(0, 0.87, 220), 0.87 + 0.13 * np.sin(np.linspace(0.02, np.pi / 2, 40))])
    P = fluke_point(u[:, None], c[None], up[None])
    P[..., 2] = P[..., 2] * side - side * 0.15
    return grid_mesh(P, True, True)

def level_set(mesh, vox, band):
    v, q, t = mesh
    g = vdb.FloatGrid.createLevelSetFromPolygons(v, triangles=t, quads=q, transform=vdb.createLinearTransform(voxelSize=vox), halfWidth=band)
    return g

def dense(g, lo, dim):
    a = np.empty(dim, np.float32)
    g.copyToArray(a, ijk=tuple(int(i) for i in lo))
    return a

def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * h * k / 6

def ellipsoid(X, centre, axes, radii):
    d = np.stack([X[i] - centre[i] for i in range(3)], -1) @ np.array(axes).T
    q = d / np.array(radii)
    k0 = np.linalg.norm(q, axis=-1)
    k1 = np.linalg.norm(q / np.array(radii), axis=-1)
    return (k0 * (k0 - 1) / np.maximum(k1, 1e-6)).astype(np.float32)

def grow(vox):
    """Body, fins and muscle run together into one surface."""
    body, fl = body_volume(), [fluke_volume(1), fluke_volume(-1)]
    fins = [fin_volume(1), fin_volume(-1)]
    thin = 3.0
    G = level_set(body, vox, thin)
    for m in fins + fl:
        G.combine(level_set(m, vox, thin), lambda a, b: min(a, b))
    bg = vox * thin
    def patch(box, parts, k, extra=None):
        lo = np.floor(np.array(box[0]) / vox).astype(int)
        hi = np.ceil(np.array(box[1]) / vox).astype(int)
        dim = tuple(hi - lo)
        band = max(k) / vox + 2
        out = dense(level_set(parts[0], vox, band), lo, dim)
        for m, kk in zip(parts[1:], k):
            out = smin(out, dense(level_set(m, vox, band), lo, dim), kk)
        if extra is not None:
            X = np.meshgrid(*[(lo[i] + np.arange(dim[i])) * vox for i in range(3)], indexing='ij')
            for e, kk in extra(X):
                out = smin(out, e, kk)
        G.copyFromArray(np.clip(out, -bg, bg), ijk=tuple(int(i) for i in lo), tolerance=0.0)
    for side, f in zip((1, -1), fins):
        z = sorted([side * 1.4, side * 8.5])
        def muscle(X, side=side):
            # the deltoid: a long low mound from over the shoulder blade down on to the arm; and the breast muscle under it
            m = fin_matrix(0.05)
            out = np.array(m.to_3x3())
            ax = out[:, 2] * np.array([1, 1, side])
            fwd = np.array([1.0, 0.05, 0.0])
            fwd = fwd - ax * fwd.dot(ax)
            fwd /= np.linalg.norm(fwd)
            nrm = np.cross(ax, fwd)
            c = np.array(m.translation) * np.array([1, 1, side])
            yield ellipsoid(X, c - ax * 0.35 + np.array([0.05, 0.35, 0]), [ax, fwd, nrm], [2.1, 1.25, 0.85]), 1.5
            yield ellipsoid(X, c + np.array([-0.7, 0.55, -side * 0.75]), [[1, 0.12, 0], [-0.12, 1, 0], [0, 0, 1]], [2.6, 1.3, 1.0]), 1.4
        patch(([-21, -8.2, z[0]], [-7, 2.6, z[1]]), [body, f], [1.15], muscle)
    patch(([-44.6, -2.6, -7.6], [-34.5, 2.6, 7.6]), [body] + fl, [0.7, 0.7])
    G.prune()
    v, q = G.convertToQuads(isovalue=0.0)
    return np.array(v, float), np.array(q, int)

# ---------------------------------------------------------------- Blender meshes
to_b = lambda p: np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)
to_w = lambda p: np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1)

def new_object(name, v, f):
    me = bpy.data.meshes.new(name)
    me.from_pydata(to_b(v).tolist(), [], [list(map(int, q)) for q in f])
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob

def coords(me):
    a = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', a)
    return to_w(a.reshape(-1, 3).astype(float))

def set_coords(me, p):
    me.vertices.foreach_set('co', to_b(p).astype(np.float32).ravel())
    me.update()

def normals(me):
    a = np.empty(len(me.vertices) * 3, np.float32)
    me.vertex_normals.foreach_get('vector', a)
    return to_w(a.reshape(-1, 3).astype(float))

def edges_of(me):
    e = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get('vertices', e)
    return e.reshape(-1, 2)

def relax(p, e, steps, weight=1.0):
    """Even the mesh out along the surface and across it, keeping its volume (Taubin)."""
    n = len(p)
    deg = np.bincount(e.ravel(), minlength=n)[:, None]
    for _ in range(steps):
        for lam in (0.5, -0.52):
            acc = np.zeros_like(p)
            for k in range(3):
                acc[:, k] = np.bincount(e[:, 0], p[e[:, 1], k], n) + np.bincount(e[:, 1], p[e[:, 0], k], n)
            p = p + (acc / deg - p) * lam * weight
    return p

# ---------------------------------------------------------------- what is where on the skin
# Each point carries: _BIO belly 0 .. back 1, share along a limb, share across it, its face; _FEA groove / 16, groove strength, metres
# from the lip, half metres from the eye; _MIX how much it is limb, shoulder crease, open sky, part / 4 (0 skin, 3 barnacle, 4 eye)
def pleat(s, f):
    """Throat grooves: [groove coordinate, strength]. The outermost follows the lip and dips under the flipper."""
    edge = np.where(s < 0.15, lerp(1.28, 1.46, smoothstep(0.02, 0.14, s)), np.where(s < 0.34, lerp(1.46, 1.02, smoothstep(0.15, 0.325, s)), lerp(1.02, 0.6, smoothstep(0.34, 0.57, s))))
    q = f / edge
    along = smoothstep(0.012, 0.045, s) * (1 - smoothstep(0.5, 0.585, s + 0.03 * (1 - q)))
    return q * 12.5 + 0.5, along * (1 - smoothstep(0.96, 1.06, q))

EYE_AT = {side: side_at(EYE['s'], EYE['y'], side) for side in (1, -1)}

def limb_fields(p, fin_bvh):
    """kind (1 flipper, 2 fluke), share along, share across, face (+1 top, -1 under), how much it is limb, and the flipper's pull on the skin."""
    n = len(p)
    q = fin_unbend(p) / L
    a = q[:, 2] / FIN['length']
    lead, trail = fin_lead(clamp(a)), fin_trail(clamp(a))
    c = clamp((lead - q[:, 0]) / (lead - trail))
    near = np.full(n, 9.0)
    sel = np.nonzero((p[:, 0] < -6) & (p[:, 0] > -27) & (np.abs(p[:, 2]) > 1.2) & (p[:, 1] < 2.6))[0]
    for i in sel:
        hit = fin_bvh.find_nearest((p[i, 0], p[i, 1], abs(p[i, 2])))
        if hit[0] is not None: near[i] = hit[3]
    on = (a > 0.02) & (near < 0.6)
    w = smoothstep(0.07, 0.2, a) * (1 - smoothstep(0.1, 0.45, near))
    pull = smoothstep(0.0, 0.2, a) * (1 - smoothstep(0.1, 1.3, near))
    face = clamp(q[:, 1] / 0.004, -1, 1)
    kind = np.where(on, 1.0, 0.0)
    # flukes
    u = np.abs(p[:, 2]) / (H * L)
    tail = (p[:, 0] < -0.915 * L)
    fl, ft = fluke_lead(clamp(u)), fluke_edge(clamp(u))
    cf = clamp((fl - p[:, 0] / L) / np.maximum(fl - ft, 1e-4))
    wf = smoothstep(0.05, 0.16, u) * tail
    ff = clamp((p[:, 1] / L - fluke_bow(clamp(u), cf, fl - ft)) / 0.0025, -1, 1)
    isf = tail & (u > 0.03)
    return dict(kind=np.where(isf, 2.0, kind), a=np.where(isf, clamp(u), clamp(a)), c=np.where(isf, cf, c), face=np.where(isf, ff, face),
                w=np.where(isf, wf, w), pull=np.where(isf, 0, pull), fin_a=a, u=np.where(isf, u, 0))

JOINT = np.array(fin_matrix(0.0).translation)
TH0 = 1.24
def folds_at(x, y):
    """Skin gathered at the shoulder, read on the flank: creases that start under the eye, run back and wrap over the top of the arm.
    Gives the depth of the creases (0..1) and how full the rolls between them are."""
    dx, dy = x - (JOINT[0] + 0.1), y - (JOINT[1] + 0.15)
    r, th = np.hypot(dx, dy), np.arctan2(dy, dx)                # 0 ahead, pi/2 up, pi behind
    th = np.where(th < -2.2, th + 2 * np.pi, th)
    ahead = dx * math.sin(TH0) - dy * math.cos(TH0)             # metres along the straight part
    straight = ahead > 0
    f = np.where(straight, dx * math.cos(TH0) + dy * math.sin(TH0), r)
    go = np.where(straight, ahead, -(th - TH0) * 1.5)           # one coordinate along the whole crease
    cut, puff = np.zeros_like(x), np.zeros_like(x)
    for i, (rad, depth, g0, g1) in enumerate([(0.52, 0.6, 0.9, 4.3), (0.84, 0.85, 0.2, 4.6), (1.2, 1.0, -1.9, 4.0), (1.5, 0.55, -0.5, 2.1), (1.74, 0.85, -2.3, 2.7), (2.2, 0.5, -1.7, 1.0)]):
        wob = (noise(go * 0.55 + i * 7.3, 0 * x + i * 3.1, 0 * x + 5) - 0.5) * 0.34 + (noise(go * 2.1, 0 * x + i * 5.7, 0 * x + 1) - 0.5) * 0.07
        win = smoothstep(g0, g0 + 1.0, go) * (1 - smoothstep(g1 - 1.5, g1, go)) * (0.55 + 0.45 * smoothstep(0.25, 0.6, noise(go * 0.9, 0 * x + i * 2.3, 0 * x + 8)))
        e = f + wob - rad
        cut = np.maximum(cut, depth * win * gauss(e / np.where(e > 0, 0.05, 0.075)))
        puff = np.maximum(puff, depth * win * gauss((e + 0.17) / 0.14))
    # behind the arm the hide is drawn toward the armpit
    fan = 1 - np.abs(((th * 3.4 + (noise(r * 1.3, th * 2, 0 * x + 3) - 0.5) * 1.3) % 1) - 0.5) * 2
    back = smoothstep(2.55, 3.0, th) * (1 - smoothstep(3.5, 4.0, th)) * smoothstep(0.9, 1.3, r) * (1 - smoothstep(1.7, 2.7, r))
    cut = np.maximum(cut, 0.35 * back * np.power(1 - fan, 5))
    return cut, puff

def knobs():
    r = np.random.default_rng(12)
    out = []
    on_top = lambda s, zf: plain(s, math.asin(max(-0.999, min(0.999, zf))))
    for i in range(9): out.append((on_top(0.026 + i * 0.0175 + (r.random() - 0.5) * 0.004, (r.random() - 0.5) * 0.06), 0.0044 * (0.8 + r.random() * 0.4) * (1 - i * 0.035)))
    for side in (-1, 1):
        for i in range(11): out.append((on_top(0.02 + i * 0.0155 + (r.random() - 0.5) * 0.004, side * (0.62 + (r.random() - 0.5) * 0.09)), 0.0042 * (0.75 + r.random() * 0.5)))
        for i in range(5): out.append((on_top(0.035 + i * 0.026 + (r.random() - 0.5) * 0.006, side * (0.34 + (r.random() - 0.5) * 0.12)), 0.0031 * (0.7 + r.random() * 0.5)))
        for i in range(9):
            s = 0.016 + i * 0.0165 + (r.random() - 0.5) * 0.005
            out.append((side_at(s, float(mouth_at(s)) - 0.011 - r.random() * 0.007, side), 0.0037 * (0.7 + r.random() * 0.6)))
    out.append((plain(0.013, math.pi), 0.0085))
    for i in range(7): out.append((plain(0.008 + r.random() * 0.022, math.pi + (r.random() - 0.5) * 1.5), 0.0035 * (0.7 + r.random() * 0.7)))
    return out

def sculpt(p, n, limb):
    """Push the skin in and out along its normal (metres). Also returns what the painter wants to know."""
    s = -p[:, 0] / L
    y, z = p[:, 1] / L, p[:, 2] / L
    on_body = 1 - smoothstep(0.1, 0.6, limb['w'])
    a = angle_of(clamp(s, 0.0005, 1.02), y, z)
    back = np.abs(a - np.pi) / np.pi
    side = np.abs(z) / np.maximum(width_at(s), 1e-4)
    d = np.zeros(len(p))
    # lips: the lower one stands out and up over a deep crease
    my = mouth_at(s)
    m = (y - my) * lerp(1, 0.62, smoothstep(0.17, 0.2, s))
    lips = smoothstep(0.002, 0.02, s) * (1 - smoothstep(0.165, 0.215, s)) * smoothstep(0.3, 0.6, side + (1 - smoothstep(0, 0.03, s)))
    d += lips * (-0.0054 * gauss(m / 0.0034) + 0.0046 * gauss((m + 0.0072) / 0.005) - 0.0012 * smoothstep(0, 0.006, m) * (1 - smoothstep(0.01, 0.034, m)))
    mouth = np.where(lips > 0.05, np.minimum(np.abs(m) * L, 9), 9)
    # knobs, one hair to each
    head = np.nonzero(s < 0.21)[0]
    h = p[head] / L
    for c, r in knobs():
        q = ((h - c) ** 2).sum(1) / (r * r)
        d[head] += r * 0.62 * np.exp(-q * 1.5)
    # throat: broad round pleats with narrow gaps, each wandering a very little
    q, on = pleat(s, np.abs(a - np.pi))
    q = q + (noise(p[:, 0] * 0.22, np.floor(q + 0.5) * 1.7, 0 * q + 2) - 0.5) * 0.34
    on = on * np.where(s < 0.235, lerp(1, smoothstep(0.004, 0.011, my - y), 1 - smoothstep(0.213, 0.235, s)), 1) * on_body
    d += on * 0.0024 * (np.power(np.sin(q * np.pi) ** 2 + 0.012, 0.3) - 0.74)
    # blowholes
    d -= 0.0048 * gauss((s - 0.213) / 0.009) * gauss((np.abs(z) - 0.0042) / 0.0017) * smoothstep(0.0, 0.02, y)
    d *= on_body
    # shoulder folds
    cut, puff = folds_at(p[:, 0], y * L)
    flank = smoothstep(0.55, 0.8, side) * (1 - smoothstep(0.15, 0.6, limb['w']))
    flank = flank * (1 - on)
    d += flank * (puff * 0.0012 - cut * 0.0019)
    d *= L
    # the eye: a swelling, lids with a rim, and two or three folds round them
    eye = np.full(len(p), 9.0)
    for sd, e in EYE_AT.items():
        c = np.array(e) * L
        near = np.nonzero(((p - c) ** 2).sum(1) < 2.6 ** 2)[0]
        u, v = p[near, 0] - c[0], p[near, 1] - c[1]
        u, v = u * 0.97 + v * 0.22, v * 0.97 - u * 0.22       # the front corner sits a little lower
        rr = np.hypot(u, v)
        # almond: the opening narrows to its corners
        rho = np.hypot(u / 0.25, v / (0.135 * (1 - 0.35 * np.minimum(np.abs(u) / 0.25, 1) ** 2)))
        e2 = np.hypot(u / 0.3, v / 0.2)
        brk = 0.45 + 0.55 * smoothstep(0.3, 0.6, noise(u * 3 + 7, v * 3, 0 * u + sd))
        k = 0.17 * gauss(rr / 0.62) - 0.13 * (1 - smoothstep(0.7, 1.02, rho)) + 0.034 * gauss((rho - 1.3) / 0.22)
        # one crease over the upper lid, one bag under the lower, and crow's feet behind: broken, never full rings
        turn = np.arctan2(v, u)
        soft = (noise(u * 2.2 + 4, v * 2.2, 0 * u + sd + 2) - 0.5) * 0.45
        over, under, tail = smoothstep(-0.1, 0.45, v / np.maximum(rr, 0.05)), smoothstep(0.05, 0.6, -v / np.maximum(rr, 0.05)), smoothstep(0.3, 0.9, -u / np.maximum(rr, 0.05))
        k -= 0.034 * over * brk * gauss((e2 + soft * 0.6 - 1.5) / 0.15)
        k -= 0.026 * under * brk * gauss((e2 + soft - 1.75) / 0.17)
        k -= 0.016 * over * brk * gauss((e2 + soft - 2.35) / 0.2)
        k -= 0.02 * tail * smoothstep(0.35, 0.5, rr) * (1 - smoothstep(0.7, 1.15, rr)) * np.power(np.abs(np.cos(turn * 7.5 + soft * 4)), 6)
        d[near] += k
        eye[near] = np.minimum(eye[near], rho * 0.25)
    return d, dict(back=back, q=q, pleat=on, mouth=mouth, eye=eye, cut=cut * flank)

# ---------------------------------------------------------------- build
def build():
    for ob in list(bpy.data.objects): bpy.data.objects.remove(ob)
    hi_v, hi_q = grow(0.05)
    say(f'grown: {len(hi_v)} points')
    hi = BVHTree.FromPolygons(hi_v.tolist(), hi_q.tolist())
    v, q = grow(0.115)
    ob = new_object('SM_Whale', v, q)
    me = ob.data
    fv, fq, ft = fin_volume(1)
    fin_bvh = BVHTree.FromPolygons(fv.tolist(), fq.tolist() + ft.tolist())

    def project(p):
        out = p.copy()
        for i in range(len(p)):
            hit = hi.find_nearest(p[i])
            if hit[0] is not None: out[i] = hit[0]
        return out

    p = project(relax(coords(me), edges_of(me), 6))
    set_coords(me, p)
    # finer where the camera goes close: the head and throat, the shoulder, then again round the eyes
    for level in range(2):
        p = coords(me)
        s = -p[:, 0] / L
        if level == 0:
            a = angle_of(clamp(s, 0.0005, 1.02), p[:, 1] / L, p[:, 2] / L)
            _, on = pleat(s, np.abs(a - np.pi))
            r = np.hypot(p[:, 0] - JOINT[0], p[:, 1] - JOINT[1])
            want = (s < 0.245) | (on > 0.06) | ((r < 3.1) & (np.abs(p[:, 2]) > 1.6)) | ((s > 0.915))
        else:
            want = np.zeros(len(p), bool)
            for e in EYE_AT.values(): want |= ((p - np.array(e) * L) ** 2).sum(1) < 1.0
            mline = np.abs(p[:, 1] / L - mouth_at(s)) < 0.007
            want |= mline & (s < 0.215) & (s > 0.002)
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.verts.ensure_lookup_table()
        faces = [f for f in bm.faces if all(want[x.index] for x in f.verts)]
        edges = list({e for f in faces for e in f.edges})
        bmesh.ops.subdivide_edges(bm, edges=edges, cuts=1, use_grid_fill=True, use_only_quads=False)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        me.update()
        p = project(relax(coords(me), edges_of(me), 2))
        set_coords(me, p)
        say(f'remeshed, level {level}: {len(p)} points')
    # the projected skin carries the facets of the volume it came from: ease them out
    set_coords(me, relax(coords(me), edges_of(me), 5))

    p, n = coords(me), normals(me)
    d, _ = sculpt(p, n, limb_fields(p, fin_bvh))
    set_coords(me, p + n * d[:, None])
    say('sculpted')
    fine = me.copy()
    p = thin_out(ob, p, d)
    me.shade_smooth()
    n = normals(me)
    limb = limb_fields(p, fin_bvh)
    _, skin = sculpt(p, n, limb)
    unfold(ob, limb)
    add_parts(ob, p, limb, skin, fine)
    return ob

TRIS = 230000
def thin_out(ob, smooth, d):
    """Fewer triangles where the skin is plain, all of them where it is folded. Returns the unsculpted place of every point left."""
    me = ob.data
    at = me.attributes.new('smooth', 'FLOAT_VECTOR', 'POINT')
    at.data.foreach_set('vector', smooth.astype(np.float32).ravel())
    e = edges_of(me)
    bend = np.zeros(len(smooth))
    np.maximum.at(bend, e[:, 0], np.abs(d[e[:, 0]] - d[e[:, 1]]))
    np.maximum.at(bend, e[:, 1], np.abs(d[e[:, 0]] - d[e[:, 1]]))
    want = clamp(0.25 + bend / 0.03)
    for c in EYE_AT.values(): want = np.maximum(want, 1 - smoothstep(0.7, 1.3, np.linalg.norm(smooth - np.array(c) * L, axis=1)))
    g = ob.vertex_groups.new(name='plain')
    w = np.round(1 - 0.85 * want, 2)
    for val in np.unique(w): g.add(np.nonzero(w == val)[0].tolist(), float(val), 'REPLACE')
    before = sum(len(f.vertices) - 2 for f in me.polygons)
    mod = ob.modifiers.new('thin', 'DECIMATE')
    mod.ratio, mod.use_collapse_triangulate = TRIS / before, True
    mod.vertex_group, mod.vertex_group_factor = 'plain', 1.0
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier='thin')
    ob.vertex_groups.clear()
    a = np.empty(len(me.vertices) * 3, np.float32)
    me.attributes['smooth'].data.foreach_get('vector', a)
    me.attributes.remove(me.attributes['smooth'])
    p = a.reshape(-1, 3).astype(float)
    eye = sum((np.linalg.norm(p - np.array(c) * L, axis=1) < 0.8).sum() for c in EYE_AT.values())
    say(f'thinned: {before} -> {len(me.polygons)} triangles, {len(p)} points, {eye} of them round the eyes')
    return p

# ---------------------------------------------------------------- seams and unfolding
def unfold(ob, limb):
    me = ob.data
    p = coords(me)
    label = np.where(p[:, 2] >= 0, 0, 1)
    isl = limb['w'] > 0.5
    label = np.where(isl, 2 + (limb['kind'] == 2) * 4 + (p[:, 2] < 0) * 2 + (limb['face'] < 0), label)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    lab = np.zeros(len(bm.faces), int)
    for f in bm.faces:
        l = [label[v.index] for v in f.verts]
        lab[f.index] = max(set(l), key=l.count)
    # tidy the borders: a face that disagrees with most of its neighbours joins them
    for _ in range(8):
        new = lab.copy()
        for f in bm.faces:
            l = [lab[g.index] for e in f.edges for g in e.link_faces if g is not f]
            if l:
                best = max(set(l), key=l.count)
                if best != lab[f.index] and l.count(best) * 2 > len(l): new[f.index] = best
        if (new == lab).all(): break
        lab = new
    seams = 0
    for e in bm.edges:
        e.seam = bool(len(e.link_faces) == 2 and lab[e.link_faces[0].index] != lab[e.link_faces[1].index])
        seams += e.seam
    bm.to_mesh(me)
    bm.free()
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    me.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='ANGLE_BASED', fill_holes=True, margin=0.0)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=0.006)
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers[0].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    say(f'unfolded: {seams} seam edges, uv {uv.min(0).round(3)} .. {uv.max(0).round(3)}')

# ---------------------------------------------------------------- barnacles and eyes, and the numbers each point carries
RINGS = [(1, -0.15), (0.93, 0.3), (0.66, 0.62), (0.42, 0.66), (0.33, 0.4), (0.02, 0.34)]
def add_parts(ob, smooth, limb, skin, fine):
    me = ob.data
    p, n = coords(me), normals(me)
    N = len(p)
    tri = BVHTree.FromPolygons(p.tolist(), [list(f.vertices) for f in me.polygons])
    rand = np.random.default_rng(77)
    V, F, UV, AT = [], [], [], []
    base = N
    def barnacle(at, nrm, r, a_on_fin):
        nonlocal base
        t = np.cross([0, 1, 0], nrm)
        t = t / np.linalg.norm(t) if np.linalg.norm(t) > 0.1 else np.array([1.0, 0, 0])
        b = np.cross(nrm, t)
        spin, M, tilt = rand.random() * 6.28, 10, (rand.random() - 0.5) * 0.4
        for k, (rr, h) in enumerate(RINGS):
            for i in range(M + 1):
                g = spin + i / M * 2 * np.pi
                wob = 1 + math.sin((i % M) * 2.9 + spin) * 0.07
                V.append(at + t * (math.cos(g) * rr * wob + tilt * h) * r + b * math.sin(g) * rr * wob * r + nrm * h * r)
                UV.append((k / 5, i / M))
                AT.append((3, a_on_fin))
        for k in range(len(RINGS) - 1):
            for i in range(M):
                x = base + k * (M + 1) + i
                F.append((x, x + 1, x + M + 2, x + M + 1))
        base += len(RINGS) * (M + 1)
    def set_on(point, r, a_on_fin=0.0):
        hit = tri.find_nearest(point)
        if hit[0] is None: return
        nrm = np.array(hit[1])
        near = np.array(hit[0])
        # the face's own normal points out of a closed skin
        barnacle(near - nrm * r * 0.1, nrm, r, a_on_fin)
    def clump(s, a, spread, count, size):
        for _ in range(count):
            dd, t = rand.random() ** 0.6 * spread, rand.random() * 6.28
            s1 = min(0.97, max(0.004, s + math.cos(t) * dd))
            a1 = a + math.sin(t) * dd / max(0.03, float(width_at(s1))) * 0.8
            set_on(plain(s1, a1) * L, size * (0.4 + rand.random() ** 1.6 * 1.1))
    clump(0.017, math.pi, 0.016, 54, 0.15)
    clump(0.031, math.pi + 0.5, 0.011, 20, 0.12)
    clump(0.026, math.pi - 0.55, 0.011, 24, 0.12)
    for sg in (1, -1):
        # along the jaw they come in uneven colonies, not in a row
        for s, a, spread, count, size in ((0.028, 1.4, 0.006, 11, 0.1), (0.047, 1.3, 0.011, 24, 0.12), (0.094, 1.44, 0.005, 7, 0.09), (0.118, 1.25, 0.012, 16, 0.1), (0.155, 1.0, 0.004, 5, 0.12)):
            j = rand.random(3)
            clump(s + (j[0] - 0.5) * 0.02, math.pi + sg * (a + (j[1] - 0.5) * 0.2), spread, int(count * (0.6 + j[2] * 0.7)), size)
        clump(0.62, math.pi + sg * 0.3, 0.012, 12, 0.09)
    for side in (1, -1):
        for i in range(10):
            a0 = (i + 0.75) / 10.6
            if a0 < 0.1: continue
            for _ in range(int(2 + rand.random() * 10)):
                a = min(0.97, max(0.08, a0 + (rand.random() - 0.5) * 0.04))
                q = fin_point(a, rand.random() ** 2 * 0.05, 1 if rand.random() < 0.5 else -1)
                set_on(fin_bend(q, side), 0.08 * (0.45 + rand.random() * 0.9), a)
    count = len(V) // 66
    # eyes: the ball sits inside its lids
    for sd, e in EYE_AT.items():
        hit = tri.find_nearest(np.array(e) * L)
        c = np.array(e) * L
        ids = np.nonzero(((smooth - c) ** 2).sum(1) < 0.5 ** 2)[0]
        nn = n[ids].mean(0)
        nn /= np.linalg.norm(nn)
        lid = p[ids][skin['eye'][ids] > 0.25]
        rim = ((lid - c) @ nn)[np.hypot(lid[:, 0] - c[0], lid[:, 1] - c[1]) < 0.34].mean()
        c = c + nn * (rim - 0.155)
        f = np.array([1.0, 0, 0]) - nn * nn[0]
        f /= np.linalg.norm(f)
        u = np.cross(nn, f) * (1 if np.cross(nn, f)[1] > 0 else -1)
        A, B = 18, 28
        for i in range(A + 1):
            for j in range(B + 1):
                t, g = i / A * np.pi, j / B * 2 * np.pi
                V.append(c + f * math.sin(t) * math.cos(g) * 0.27 + u * math.sin(t) * math.sin(g) * 0.2 + nn * math.cos(t) * 0.15)
                UV.append((i / A, j / B))
                AT.append((4, 0.0))
        for i in range(A):
            for j in range(B):
                x = base + i * (B + 1) + j
                F.append((x, x + B + 1, x + B + 2, x + 1) if np.dot(np.cross(f, u), nn) > 0 else (x, x + 1, x + B + 2, x + B + 1))
        base += (A + 1) * (B + 1)
    say(f'{count} barnacles')

    V, UV, AT = np.array(V), np.array(UV), np.array(AT)
    ex = new_object('parts', V, np.array(F) - N)
    ex.data.uv_layers.new(name='UVMap')
    li = np.empty(len(ex.data.loops), np.int32)
    ex.data.loops.foreach_get('vertex_index', li)
    ex.data.uv_layers[0].data.foreach_set('uv', UV[li].astype(np.float32).ravel())
    ex.data.shade_smooth()

    def put(me, name, cols):
        at = me.attributes.new(name, 'FLOAT_COLOR', 'POINT')
        at.data.foreach_set('color', np.stack(np.broadcast_arrays(*cols), -1).astype(np.float32).ravel())
    zero = np.zeros(N)
    put(me, '_BIO', (skin['back'], limb['a'], limb['c'], limb['face']))
    put(me, '_FEA', (clamp(skin['q'] / 16), skin['pleat'], clamp(skin['mouth']), clamp(skin['eye'] / 2)))
    put(me, '_MIX', (limb['w'], skin['cut'], zero + 1, zero))
    k = len(V)
    put(ex.data, '_BIO', (np.zeros(k), AT[:, 1], np.zeros(k), np.zeros(k)))
    put(ex.data, '_FEA', (np.zeros(k), np.zeros(k), np.ones(k), np.ones(k)))
    put(ex.data, '_MIX', (np.zeros(k), np.zeros(k), np.ones(k), AT[:, 0] / 4))

    # what the rig needs, before the join
    ob['skin_points'] = N
    global PULL
    PULL = dict(pull=np.concatenate([limb['pull'], (AT[:, 1] > 0.05) * 1.0]), a=np.concatenate([limb['fin_a'], AT[:, 1]]), u=np.concatenate([limb['u'], np.zeros(k)]))
    bpy.ops.object.select_all(action='DESELECT')
    ex.select_set(True)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.join()
    # the skin keeps the light of the fine sculpt: its normals are read off the mesh from before the thinning
    fp, fn = coords(fine), normals(fine)
    tree = BVHTree.FromPolygons(fp.tolist(), [list(f.vertices) for f in fine.polygons])
    corners = [list(f.vertices) for f in fine.polygons]
    q, out = coords(me), normals(me)
    for i in range(N):
        hit = tree.find_nearest(q[i])
        if hit[0] is None: continue
        ids = corners[hit[2]]
        w = 1 / (np.linalg.norm(fp[ids] - np.array(hit[0]), axis=1) + 1e-4) ** 2
        m = (fn[ids] * w[:, None]).sum(0)
        out[i] = m / max(np.linalg.norm(m), 1e-6)
    e = edges_of(me)
    e = e[(e < N).all(1)]
    soft = out.copy()
    np.add.at(soft, e[:, 0], out[e[:, 1]] * 0.18)
    np.add.at(soft, e[:, 1], out[e[:, 0]] * 0.18)
    out = soft / np.maximum(np.linalg.norm(soft, axis=1, keepdims=True), 1e-6)
    me.normals_split_custom_set_from_vertices(to_b(out).tolist())
    say('normals taken from the fine sculpt')

# ---------------------------------------------------------------- how open each point is to the sky, baked on the GPU
def use_gpu():
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for d in prefs.devices: d.use = d.type == 'OPTIX' and 'NVIDIA' in d.name
    names = [d.name for d in prefs.devices if d.use]
    if not names: raise SystemExit('no NVIDIA OptiX device: refusing to bake on the CPU')
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'GPU'
    say('cycles on', names)

def bake_shade(ob):
    use_gpu()
    sc, me = bpy.context.scene, ob.data
    sc.cycles.samples = 96
    sc.world = sc.world or bpy.data.worlds.new('World')
    sc.world.light_settings.distance = 3.2
    mat = bpy.data.materials.new('M_Whale_Skin')
    mat.use_nodes = True
    me.materials.append(mat)
    col = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT')
    me.color_attributes.active_color = col
    sc.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='AO')
    n = len(me.vertices)
    a = np.empty(n * 4, np.float32)
    me.color_attributes['AO'].data.foreach_get('color', a)
    ao = a.reshape(-1, 4)[:, 0]
    m = np.empty(n * 4, np.float32)
    me.attributes['_MIX'].data.foreach_get('color', m)
    m = m.reshape(-1, 4)
    m[:, 2] = ao
    me.attributes['_MIX'].data.foreach_set('color', m.ravel())
    me.color_attributes.remove(me.color_attributes['AO'])
    say(f'shade baked: {ao.min():.2f} .. {ao.max():.2f}, mean {ao.mean():.2f}')

# ---------------------------------------------------------------- the rig: a spine, four bones to a flipper, two to a fluke
SPINE = 24
S_MAX = 1.06
FIN_BONES = [0.0, 0.33, 0.62, 0.88]
FLUKE_BONES = [0.35, 0.75]
def rig(ob):
    arm = bpy.data.armatures.new('ARM_Whale')
    ro = bpy.data.objects.new('ARM_Whale', arm)
    bpy.context.scene.collection.objects.link(ro)
    bpy.ops.object.select_all(action='DESELECT')
    ro.select_set(True)
    bpy.context.view_layer.objects.active = ro
    bpy.ops.object.mode_set(mode='EDIT')
    at = lambda p: Vector(to_b(np.array(p, float)).tolist())
    def bone(name, head, tail, parent, joined=False):
        b = arm.edit_bones.new(name)
        b.head, b.tail, b.parent, b.use_connect = at(head), at(tail), parent, joined
        return b
    step = S_MAX / (SPINE - 1)
    prev = None
    spine = []
    for i in range(SPINE):
        x = -i * step * L
        prev = bone(f'spine_{i:02d}', (x, 0, 0), (x - step * L, 0, 0), prev, i > 0)
        spine.append(prev)
    for side, tag in ((1, 'R'), (-1, 'L')):
        pts = [np.array(fin_matrix(a).translation) * [1, 1, side] for a in FIN_BONES + [1.0]]
        prev = spine[round(FIN['s'] / step)]
        for i in range(len(FIN_BONES)): prev = bone(f'{tag}_fin_{i}', pts[i], pts[i + 1], prev)
        prev = spine[round(0.985 / step)]
        for i, u in enumerate(FLUKE_BONES):
            x = -0.985 * L
            prev = bone(f'{tag}_fluke_{i}', (x, 0, side * u * H * L), (x, 0, side * (u + 0.25) * H * L), prev)
    bpy.ops.object.mode_set(mode='OBJECT')
    ro['rest'] = [REST['droop'], REST['sweep'], REST['pitch'], REST['flex']]
    ro['fin_bones'] = FIN_BONES
    ro['fluke_bones'] = FLUKE_BONES
    ro['spine'] = [SPINE, S_MAX]

    # weights: along the spine by distance, handed over to the flipper through the shoulder, and to the flukes along their span
    p = coords(ob.data)
    n = len(p)
    W = np.zeros((n, SPINE + 2 * len(FIN_BONES) + 2 * len(FLUKE_BONES)))
    names = [f'spine_{i:02d}' for i in range(SPINE)] + [f'{t}_fin_{i}' for t in 'RL' for i in range(len(FIN_BONES))] + [f'{t}_fluke_{i}' for t in 'RL' for i in range(len(FLUKE_BONES))]
    f = clamp(-p[:, 0] / L / step, 0, SPINE - 1.0001)
    mid = np.round(f).astype(int)
    k = f - mid
    r = np.arange(n)
    pull, a, u = PULL['pull'], PULL['a'], PULL['u']
    flu = smoothstep(0.05, 0.4, u)
    own = (1 - pull) * (1 - flu)
    for o, w in ((-1, 0.5 * (0.5 - k) ** 2), (0, 0.75 - k * k), (1, 0.5 * (0.5 + k) ** 2)): np.add.at(W, (r, np.clip(mid + o, 0, SPINE - 1)), w * own)
    left = (p[:, 2] < 0).astype(int)
    fb = np.array(FIN_BONES)
    j = np.clip(np.searchsorted(fb, a, side='right') - 1, 0, len(fb) - 2)
    kk = clamp((a - fb[j]) / (fb[j + 1] - fb[j]))
    b0 = SPINE + left * len(fb)
    W[r, b0 + j] += (1 - kk) * pull
    W[r, b0 + j + 1] += kk * pull
    b1 = SPINE + 2 * len(fb) + left * len(FLUKE_BONES)
    kf = clamp((u - FLUKE_BONES[0]) / (FLUKE_BONES[1] - FLUKE_BONES[0]))
    W[r, b1] += (1 - kf) * flu
    W[r, b1 + 1] += kf * flu
    # four influences at most, and they add up to one
    drop = np.argsort(-W, 1)[:, 4:]
    np.put_along_axis(W, drop, 0, 1)
    W /= W.sum(1, keepdims=True)
    for c, name in enumerate(names):
        g = ob.vertex_groups.new(name=name)
        ids = np.nonzero(W[:, c] > 0.002)[0]
        vals = np.round(W[ids, c], 3)
        for val in np.unique(vals): g.add(ids[vals == val].tolist(), float(val), 'REPLACE')
    mod = ob.modifiers.new('Armature', 'ARMATURE')
    mod.object = ro
    ob.parent = ro
    say(f'rigged: {len(names)} bones, {n} points')
    return ro

# ---------------------------------------------------------------- a look at it
def preview(ob, folder):
    sc, me = bpy.context.scene, ob.data
    use_gpu()
    mat = me.materials[0]
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    at = nt.nodes.new('ShaderNodeAttribute')
    at.attribute_name = '_BIO'
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.3, 0.5
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (0.5, 0.48, 0.45, 1), (0.09, 0.09, 0.1, 1)
    nt.links.new(at.outputs['Color'], sep.inputs[0])
    nt.links.new(sep.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.42
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle = 4, 0.02
    sun.rotation_euler = (math.radians(52), 0, math.radians(38))
    sc.collection.objects.link(sun)
    sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.35, 0.5, 0.8, 1)
    sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.6
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 1280, 720
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'AgX'
    views = {
        'side': ((-19, 3, 46), (-19, -1, 0), 45), 'shoulder': ((-7, 2, 15), (-12.6, -2.6, 4.2), 40), 'eye': ((-7.2, -0.6, 8.6), (-8.9, -1.5, 3.6), 30),
        'below': ((-8, -26, 12), (-17, 0, 0), 50), 'front': ((12, 1, 13), (-8, -1, 0), 40), 'flukes': ((-56, 9, 12), (-38, 0, 0), 40),
    }
    for name, (eye, look, fov) in views.items():
        e, l = Vector(to_b(np.array(eye, float)).tolist()), Vector(to_b(np.array(look, float)).tolist())
        cam.location = e
        cam.rotation_euler = (l - e).to_track_quat('-Z', 'Y').to_euler()
        cam.data.angle = math.radians(fov * 1.5)
        sc.render.filepath = f'{folder}/bl-{name}.png'
        bpy.ops.render.render(write_still=True)
    say('previews in', folder)

def main():
    ob = build()
    bake_shade(ob)
    ro = rig(ob)
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    ro.select_set(True)
    bpy.context.view_layer.objects.active = ro
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_skins=True, export_animations=False,
                              export_attributes=True, export_extras=True, export_materials='NONE', export_normals=True, export_tangents=False, export_texcoords=True)
    say('wrote', OUT)
    if PREVIEW: preview(ob, PREVIEW)

main()
