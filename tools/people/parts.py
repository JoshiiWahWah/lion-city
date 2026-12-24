"""Everything people wear and carry that isn't cut from cloth. A part knows how to fit itself to any body."""
import numpy as np
from scipy.spatial import cKDTree
from body import HEAD
from cloth import sm, noise, Hang, torso_axis, wear_top, wear_legs, finish
from mesh import normals, Mesh
import hair as hr

SHIRT, PANTS, SKIN, HAIR, SHOE, GLOVE, LENS, FRAME, WHITE, EYE, SOLE, ACCENT, SCREEN, BAG = range(14)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

class Part:
    """name, mat, F, fit(V, done) -> positions; limb and w may be given, or come from the nearest skin"""
    def __init__(s, name, mat, F, fit, uv=None, rnd=None, limb=None, w=None, normal=None, follow=None, open_=False): s.name, s.mat, s.F, s.fit, s.uv, s.rnd, s.limb, s.w, s.normal, s.follow, s.open = name, mat, np.asarray(F, int), fit, uv, rnd, limb, w, normal, follow, open_

def grid(nu, nv, wrap=True): # nu round, nv along
    a = np.arange(nv - 1)[:, None] * nu + np.arange(nu if wrap else nu - 1)[None]; b = np.arange(nv - 1)[:, None] * nu + (np.arange(nu if wrap else nu - 1)[None] + 1) % nu; a, b = a.reshape(-1), b.reshape(-1); return np.concatenate([np.stack([a, b, a + nu], 1), np.stack([b, b + nu, a + nu], 1)])
def loft(rings, caps=(1, 1)): # rings: v x u x 3
    R = np.asarray(rings, float); nv, nu = R.shape[:2]; P, F = R.reshape(-1, 3), grid(nu, nv); P, F = [P], [F]; k = nv * nu
    for on, r, flip in ((caps[0], 0, 0), (caps[1], nv - 1, 1)):
        if on: P.append(R[r].mean(0)[None]); a = r * nu + np.arange(nu); b = r * nu + (np.arange(nu) + 1) % nu; F.append(np.stack([a, np.full(nu, k), b], 1) if not flip else np.stack([a, b, np.full(nu, k)], 1)); k += 1
    P, F = np.concatenate(P), np.concatenate(F); return outward(P, F)
def outward(P, F): # turn a closed shape right side out
    v = (P[F[:, 0]] * np.cross(P[F[:, 1]] - P.mean(0), P[F[:, 2]] - P.mean(0))).sum(); c = P.mean(0); v = np.einsum('ij,ij->i', P[F[:, 0]] - c, np.cross(P[F[:, 1]] - c, P[F[:, 2]] - c)).sum(); return P, (F if v > 0 else F[:, [1, 0, 2]])
def tube(path, r, n=5, closed=False): # a cord along points
    p = np.asarray(path, float); t = unit(np.roll(p, -1, 0) - np.roll(p, 1, 0)) if closed else unit(np.gradient(p, axis=0)); a = unit(np.cross(t, np.where(np.abs(t[:, 1:2]) > .9, [[1., 0, 0]], [[0, 1., 0]]))); b = np.cross(t, a); w = np.arange(n) / n * 6.2832; R = p[:, None] + (a[:, None] * np.cos(w)[None, :, None] + b[:, None] * np.sin(w)[None, :, None]) * (np.asarray(r).reshape(-1, 1, 1) if np.ndim(r) else r)
    if closed: R = np.concatenate([R, R[:1]])
    return loft(R, (0, 0) if closed else (1, 1))
def box(c, h, e=.35, n=10): # a rounded box: a squashed ball
    u = np.linspace(-np.pi / 2, np.pi / 2, n // 2 + 2)[1:-1]; w = np.arange(n + 2) / (n + 2) * 2 * np.pi; f = lambda v: np.sign(v) * np.abs(v) ** e; R = np.stack([np.stack([f(np.cos(a)) * f(np.cos(w)) * h[0], np.full(len(w), f(np.sin(a)) * h[1]), f(np.cos(a)) * f(np.sin(w)) * h[2]], 1) for a in u]) + np.asarray(c); return loft(R)
def join(*ms):
    P, F, k = [], [], 0
    for p, f in ms: P.append(p); F.append(np.asarray(f) + k); k += len(p)
    return np.concatenate(P), np.concatenate(F)

def ride(P, V0, ix, k=8, soft=.004): # carried by the nearest vertices of ix
    d, q = cKDTree(V0[ix]).query(P, k=k); w = 1 / (d + soft); w /= w.sum(1, keepdims=True); i = np.asarray(ix)[q]; return lambda V, done=None: P + (w[..., None] * (V[i] - V0[i])).sum(1)
def stuck(P, name, ref, off): # lying on a garment, `off` above it
    P0, F0 = ref[:2]; N0 = normals(P0, F0); d, i = cKDTree(P0).query(P, k=4); w = 1 / (d + .003); w /= w.sum(1, keepdims=True); m = (w[..., None] * P0[i]).sum(1); n = unit((w[..., None] * N0[i]).sum(1)); r = P - m; r -= n * (r * n).sum(1, keepdims=True); off = np.asarray(off).reshape(-1, 1) if np.ndim(off) else off
    def fit(V, done): Q = done[name]; N = normals(Q, F0); return (w[..., None] * Q[i]).sum(1) + r + unit((w[..., None] * N[i]).sum(1)) * off
    return fit
def band(path, width, up=None, across=2): # a flat strap along a path; up: which way it faces
    p = np.asarray(path, float); t = unit(np.gradient(p, axis=0)); u = unit(np.asarray(up, float)) if up is not None else np.tile([1., 0, 0], (len(p), 1)); s = unit(np.cross(t, u)); k = np.linspace(-.5, .5, across + 1); R = p[:, None] + s[:, None] * k[None, :, None] * width; n = across + 1; F = grid(n, len(p), False); return R.reshape(-1, 3), F

def facing(P, F, mid=(-.01, None, 0)): # a single sheet, its front away from the body
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); c = P[F].mean(1) - [mid[0], 0, mid[2]]; c = c * [1, 0, 1] if mid[1] is None else c - [0, mid[1], 0]; return F if (n * c).sum() > 0 else F[:, [1, 0, 2]]
def lay(p, S, off, rad=.017): # push points out until they clear the cloth under them
    Q, N, A, K = S; d, i = K.query(p, k=20); w = np.exp(-(d / .02) ** 2) + 1e-12; n = unit((w[..., None] * N[i]).sum(1)); v = Q[i] - p[:, None]; h = (v * n[:, None]).sum(-1); far = np.linalg.norm(v - h[..., None] * n[:, None], axis=-1); h = np.where((far < rad) | (np.arange(20) == 0), h, -1).max(1); return p + n * (h + off)[:, None], n, (w * A[i]).sum(1) / w.sum(1)
def cloth_at(done, refs, names): # the garments a thing may lie on, sleeves left out
    q, n, a = [], [], []
    for k in names: P, F, A = done[k], refs[k][1], refs[k][2]; m = A < .4; on = np.zeros(len(P), bool); on[F] = True; m &= on; q.append(P[m]); n.append(normals(P, F)[m]); a.append(A[m])
    q = np.concatenate(q); return q, np.concatenate(n), np.concatenate(a), cKDTree(q)
def strap(part, mat, refs, names, path, width, off=.006, n=30, across=2, soft=3):
    """a flat strap over whatever top is worn"""
    names = [k for k in names if k in refs]; path = np.asarray(path, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]; t = np.linspace(0, L[-1], n); path = np.stack([np.interp(t, L, path[:, k]) for k in range(3)], 1)
    def fit(V, done, arm=False):
        S = cloth_at(done, refs, names); c = path
        for _ in range(3):
            c, nn, _a = lay(c, S, off)
            for _ in range(soft): c = np.concatenate([c[:1], c[1:-1] * .5 + (c[:-2] + c[2:]) * .25, c[-1:]])
        c, nn, a = lay(c, S, off); nn = unit(np.stack([np.convolve(np.pad(nn[:, k], 2, 'edge'), np.ones(5) / 5, 'valid') for k in range(3)], 1)); s = unit(np.cross(np.gradient(c, axis=0), nn)); R = []; W = []
        for k in np.linspace(-.5, .5, across + 1): p, _n, a = lay(c + s * k * np.reshape(width, (-1, 1)), S, off); R.append(p); W.append(a)
        return np.stack(W, 1).reshape(-1) if arm else np.stack(R, 1).reshape(-1, 3)
    D = {k: refs[k][0] for k in names}; P0 = fit(None, D); a = fit(None, D, True); return Part(part, mat, facing(P0, grid(across + 1, n, False)), fit, limb=np.where(a > .02, np.where(P0[:, 2] > 0, 3, 4), 0), w=a, follow='torso')

# ---- feet
def _outline(n, grow=0.): # round the sole, heel to toe and back. Right foot, middle on z = 0
    t = np.arange(n) / n * 2 * np.pi; x = -np.cos(t); L = np.interp(x, [-1, -.8, -.45, -.1, .3, .62, .88, 1], [0, .74, .86, .82, 1.0, .96, .60, 0]); c = np.interp(x, [-1, 0, 1], [0, .002, -.008]); w = np.interp(x, [-1, -.8, -.45, -.1, .3, .62, .88, 1], [0, .029, .034, .033, .044, .043, .029, 0]); return np.stack([.060 + x * (.133 + grow), c + np.sign(np.sin(t)) * (w + grow * (w > 0))], 1)
def _feet(P, F): # a right foot's shape for both feet, turned out a little
    a = np.radians(4); Q = P.copy(); Q[:, 0], Q[:, 2] = P[:, 0] * np.cos(a) - P[:, 2] * np.sin(a), P[:, 0] * np.sin(a) + P[:, 2] * np.cos(a) + .083; M = Q * [1, 1, -1]; return np.concatenate([Q, M]), np.concatenate([F, F[:, [1, 0, 2]] + len(P)])
def sneaker():
    o = [_outline(26, g) for g in (-.004, .002, .003, -.001, -.006)]; ys = [.003, .008, .020, .030, .031]; toe = lambda x: .009 * sm(.13, .20, x); sole = loft([np.stack([q[:, 0], y + toe(q[:, 0]), q[:, 1]], 1) for q, y in zip(o, ys)])
    xs = np.array([-.071, -.066, -.052, -.030, -.005, .020, .042, .062, .085, .110, .135, .158, .176, .187]); top = np.interp(xs, [-.071, -.060, -.03, .02, .045, .07, .11, .15, .187], [.080, .104, .104, .098, .094, .084, .066, .056, .034]); R = []
    q = _outline(200, -.001); q = q[np.argsort(q[:, 0])]; hw = np.interp(xs, q[q[:, 1] > 0][:, 0], q[q[:, 1] > 0][:, 1]); lw = -np.interp(xs, q[q[:, 1] < 0][:, 0], q[q[:, 1] < 0][:, 1])
    for x, h, a, b in zip(xs, top, hw, lw):
        w = np.linspace(0, np.pi, 11); c, s = np.cos(w), np.sin(w); e = np.sign(c) * np.abs(c) ** .75; y0 = .026 + toe(x); narrow = 1 - .22 * np.clip((h - .06) / .045, 0, 1) * s ** 2; R.append(np.stack([np.full(11, x), y0 + (h - y0) * s ** .85, np.where(e > 0, e * a, e * b) * narrow], 1))
    up = loft([np.concatenate([r, r[::-1][1:-1] * [1, 0, .8] + [0, .024, 0]]) for r in R]); return up, sole
def slide(V0, skin): # a slipper: a slab and a band over the foot
    o = [_outline(24, g) for g in (-.002, .003, .002, -.004)]; sole = loft([np.stack([q[:, 0], np.full(len(q), y), q[:, 1]], 1) for q, y in zip(o, [.002, .008, .018, .021])]); f = V0[skin]; a = np.radians(-4); g = f - [0, 0, .083]; g = np.stack([g[:, 0] * np.cos(a) - g[:, 2] * np.sin(a), g[:, 1], g[:, 0] * np.sin(a) + g[:, 2] * np.cos(a)], 1); g = g[(g[:, 1] < .12) & (np.abs(g[:, 2]) < .06)]; R = []
    for lay in (.0065, .0015):
        for x in (.052, .070, .090, .110, .122):
            q = g[np.abs(g[:, 0] - x) < .016]; w = np.linspace(-.12, np.pi + .12, 13); r = [max((q[:, 2] * np.cos(k) + (q[:, 1] - .024) * np.sin(k)).max(), .012) for k in w]; R.append(np.stack([np.full(13, x), .024 + np.sin(w) * r, np.cos(w) * r], 1) + np.stack([0 * w, np.sin(w), np.cos(w)], 1) * lay)
    A = R[:5] + R[5:][::-1]; P = np.concatenate(A); n = 13; F = grid(n, 10, False); F = np.concatenate([F, np.concatenate([np.stack([117 + np.arange(12), 118 + np.arange(12), np.arange(12)], 1), np.stack([118 + np.arange(12), 1 + np.arange(12), np.arange(12)], 1)])]); c = P.mean(0) * [1, .3, 1]; v = np.einsum('ij,ij->i', P[F[:, 0]] - c, np.cross(P[F[:, 1]] - c, P[F[:, 2]] - c))[:96].sum(); return (P, F if v > 0 else F[:, [1, 0, 2]]), sole

# ---- the face
def eyes(B, V0):
    P, F, uv, E = [], [], [], []; k = 0
    for side in 'lr':
        ix = np.unique(B.faces(f'helper-{side}-eye')); c = (V0[ix].min(0) + V0[ix].max(0)) / 2; r = (V0[ix][:, 2].max() - V0[ix][:, 2].min()) / 2 * 1.005; c[0] = V0[ix][:, 0].max() - r * 1.04; a = np.concatenate([[0], np.linspace(.12, 1.45, 8)]); w = np.arange(14) / 14 * 6.2832; q = np.array([[np.cos(b), np.sin(b) * np.sin(t), np.sin(b) * np.cos(t)] for b in a for t in w]); bulge = 1 + .035 * np.exp(-(np.repeat(a, 14) / .36) ** 4)
        p = c + q * r * bulge[:, None]; f = grid(14, len(a)); n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); f = f if (n * q[f[:, 1]]).sum() > 0 else f[:, [1, 0, 2]]; P.append(p); F.append(f + k); uv.append(q[:, [2, 1]] * .5 + .5); E.append((ix, len(p))); k += len(p)
    P0 = np.concatenate(P)
    def fit(V, done): return P0 + np.concatenate([np.tile((V[i] - V0[i]).mean(0), (n, 1)) for i, n in E])
    return Part('eyes', EYE, np.concatenate(F), fit, uv=np.concatenate(uv))
def lashes(B, V0, skin):
    from snap import tris
    f = tris(B.faces('helper-l-eyelashes-2', 'helper-r-eyelashes-2')); u, inv = np.unique(f, return_inverse=True); near = np.asarray(skin)[cKDTree(V0[skin]).query(V0[u])[1]]; t = .62; f = inv.reshape(-1, 3); two = lambda V: V[u] * t + V[near] * (1 - t) + [.0006, 0, 0]
    tip = np.linalg.norm(V0[u] - V0[near], axis=1); tip = np.clip(tip / np.percentile(tip, 95), .03, 1) # root to tip, for the strands
    return Part('eyes', FRAME, f, lambda V, done: two(V), uv=np.stack([V0[u][:, 2] * 5 + .5, tip], 1))
def glasses(V0, ix, dark=False, big=1.):
    ey = V0[ix[1]]; y, x, z = (ey[:, 1].min() + ey[:, 1].max()) / 2 - .003, ey[:, 0].max() + .013, (ey[:, 2].min() + ey[:, 2].max()) / 2 + .002; a = np.arange(20) / 20 * 6.2832; e = .62; sg = lambda v: np.sign(v) * np.abs(v) ** e; ms, ls = [], []
    for s in (1, -1): ring = np.stack([x - .10 * np.abs(sg(np.cos(a)) * .0245 * big + (z - .0) * 1) ** 1.0 * .35 + .004, y + sg(np.sin(a)) * .0195 * big, s * (z + sg(np.cos(a)) * .0245 * big)], 1); ms.append(tube(ring, .0015, 5, True)); ls.append((np.concatenate([ring, ring.mean(0)[None]]), np.stack([np.arange(20), (np.arange(20) + 1) % 20, np.full(20, 20)], 1)[:, [0, 1, 2] if s > 0 else [1, 0, 2]])); o = s * (z + .0245 * big); ms.append(tube([[x - .012, y + .007, o], [x - .030, y + .009, s * .0745], [.040, y + .008, s * .0815], [.004, y + .004, s * .083]], .0016, 4))
    ms.append(tube([[x + .001, y + .006, -(z - .0245 * big)], [x + .005, y + .009, 0], [x + .001, y + .006, z - .0245 * big]], .0014, 4)); P, F = join(*ms); out = [Part('glasses', FRAME, F, ride(P, V0, ix[0]))]
    if dark: P, F = join(*ls); n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); F[n[:, 0] < 0] = F[n[:, 0] < 0][:, [1, 0, 2]]; out.append(Part('glasses', LENS, F, ride(P, V0, ix[0]), uv=np.stack([P[:, 2] * 0, (P[:, 1] - y) / .04 / big + .5], 1)))
    return out

# ---- round the neck, on the head
def collar(refs, names, neck, V0, skin, spread=.10, tall=.033, flap=.046, mat=ACCENT, point=.55, flat=False): # flat: a round one lying on the shoulders
    """a shirt collar: a stand round the neck and a leaf folded down over the shirt"""
    names = [k for k in names if k in refs]; P0, F0 = refs[names[0]][:2]; m = Mesh(np.eye(len(P0)), F0); r = m.rim(); r = np.unique(r[(P0[r][:, :, 1] > 1.36).all(1)]); r = r[np.argsort(np.arctan2(P0[r, 2], P0[r, 0] - neck[0]))]; th = np.arctan2(P0[r, 2], P0[r, 0] - neck[0]); n = 38; w = np.linspace(spread, 2 * np.pi - spread, n); w = np.where(w > np.pi, w - 2 * np.pi, w); front = np.minimum(np.abs(w), 1.6) - spread; tip = np.exp(-front / .30); skin = np.asarray(skin)[(V0[skin, 1] > 1.40) & (V0[skin, 1] < 1.52) & (np.abs(V0[skin, 2]) < .085)]
    sth = np.arctan2(V0[skin, 2], V0[skin, 0] - neck[0]); near = np.abs((sth[None] - w[:, None] + np.pi) % (2 * np.pi) - np.pi) < .22; dirn = np.stack([np.cos(w), 0 * w, np.sin(w)], 1); smooth = lambda A: np.stack([np.convolve(np.pad(A[:, k], 2, 'edge'), np.ones(5) / 5, 'valid') for k in range(A.shape[1])], 1)
    def fit(V, done):
        S = cloth_at(done, refs, names); Q = np.max([np.stack([np.interp(w, th, done[names[0]][r, k], period=2 * np.pi) for k in range(3)], 1)], 0); base = smooth(Q); s = V[skin]; up = tall * (1 - .30 * tip); y = base[:, 1] + up; rad = np.hypot(s[:, 0] - neck[0], s[:, 2]); by = np.abs(s[None, :, 1] - y[:, None]) < .022; rs = np.where(near & by, rad[None], 0).max(1); rb = np.hypot(base[:, 0] - neck[0], base[:, 2]); rs = np.where(rs > .02, rs, rb - .012); top = np.stack([neck[0] + dirn[:, 0] * 0, y, 0 * y], 1) + dirn * np.minimum(smooth(np.maximum(rs + .007, rb - .022)[:, None])[:, 0], rb + .002)[:, None]
        fl = flap * (1 + point * tip); land = base + dirn * (fl * .80)[:, None] - np.stack([0 * w, fl * (.35 + .75 * tip), 0 * w], 1) + np.stack([0 * w, 0 * w, np.sign(w) * tip * .010], 1) if flat else base + dirn * (.011 + .006 * tip)[:, None] + np.stack([0 * w, -.006 - flap * tip ** 1.5, np.sign(w) * (.016 * tip + .012 * tip ** 3)], 1); land = lay(land, S, .0035)[0]; hi = top + dirn * .0095 - [0, .001, 0]; rows = [base - dirn * .004 - [0, .010, 0], (base + top) / 2 - dirn * .001, top, top + dirn * .005 + [0, .0035, 0], hi]
        for k in (.35, .7): q = hi * (1 - k) + land * k; p = lay(q, S, .004)[0]; up_ = ((p - q) * dirn).sum(1) + (p - q)[:, 1]; rows.append(np.where((up_ > 0)[:, None], p, q))
        return np.concatenate(rows + [land])
    D = {k: refs[k][0] for k in names}; q = fit(V0, D); F = grid(n, 8, False); return Part('collar', mat, F, fit, follow='tight', limb=0, w=0.)
def crown(H, y0, off, n=30, m=9, tilt=.0): # a skullcap from height y0 up. Returns grid positions fitted to H's head
    P = []; ax = H.V[H.ix]; ax = ax[(ax[:, 1] > 1.6) & (np.abs(ax[:, 2]) < .0805)]; a = np.arange(n) / n * 2 * np.pi; D = lambda e: np.stack([np.cos(e) * np.cos(a), np.full(n, np.sin(e)), np.cos(e) * np.sin(a)], 1)
    for e in np.linspace(0, 1, m): v = D(np.arcsin(np.clip((y0 - hr.C[1]) / .1, -.5, .9)) * (1 - e) + e * np.pi / 2 * .985); r = ((ax - hr.C) @ v.T).max(0); P.append(hr.C + v * (r + off)[:, None] + [[0, 0, 0]] + np.stack([0 * a, tilt * np.cos(a) * (1 - e), 0 * a], 1))
    return np.stack(P)
def cap(H, V0, ix):
    R = crown(H, 1.679, .012, tilt=-.004); P, F = loft(R, (0, 1)); t = np.linspace(-1, 1, 11); fr = np.stack([np.interp(t * .95, np.arctan2(R[0][:, 2], R[0][:, 0] - hr.C[0])[o], R[0][o, k]) for k in range(3) for o in [np.argsort(np.arctan2(R[0][:, 2], R[0][:, 0] - hr.C[0]))]], 1); rows = [fr - [0, 0, 0], fr + np.stack([.040 * (1 - t ** 4), -.004 - .010 * t ** 2, 0 * t], 1), fr + np.stack([.072 * np.sqrt(np.maximum(0, 1 - t ** 2)) + .004, -.012 - .012 * t ** 2, 0 * t], 1)]; top = np.stack(rows); br = np.concatenate([top, (top - [0, .003, 0])[::-1]]); bp = br.reshape(-1, 3); bf = grid(11, 6, False); n = np.cross(bp[bf[:, 1]] - bp[bf[:, 0]], bp[bf[:, 2]] - bp[bf[:, 0]])[:40]; bf = bf if n[:, 1].sum() > 0 else bf[:, [1, 0, 2]]; P, F = join((P, F), (bp, bf)); return Part('cap', ACCENT, F, ride(P, V0, ix))
def scarf(T, V0, H, bodyix): # a tudung: over the head, round the face and down over the chest
    nt, ny = 64, 30; th = np.arange(nt) / nt * 2 * np.pi - np.pi; hem = lambda a: 1.265 + .135 * np.sin(a) ** 2 + .02 * (np.cos(a) < 0); ax = lambda y: (np.interp(y, [1.3, 1.5, 1.6], [-.012, .0, .012]), 0 * y); s = np.linspace(0, 1, ny)
    def raw(V):
        q = V[bodyix]; q = q[(q[:, 1] > 1.2)]; X = Hang(q, ax, 1.22, 1.752, .011, .02, (2.2, 2.4)); y = hem(th)[None] + (1.744 - hem(th))[None] * s[:, None]; a = np.tile(th, (ny, 1)); r = X.at(a.reshape(-1), y.reshape(-1)).reshape(a.shape) + .006 * np.sin(6 * a + 2.5 * np.cos(a) + y * 14) * sm(1.56, 1.42, y); cx = ax(y)[0]; P = np.stack([cx + np.cos(a) * r, y, np.sin(a) * r], -1); d = [P]
        for k, e in ((.80, 1.7525), (.52, 1.760), (.2, 1.7635)): d.append(np.stack([cx[-1] + np.cos(th) * r[-1] * k, np.full(nt, e), np.sin(th) * r[-1] * k], 1)[None])
        return np.concatenate(d).reshape(-1, 3)
    P0 = raw(V0); F = grid(nt, ny + 3); F, k = np.concatenate([F, np.stack([(ny + 2) * nt + np.arange(1, nt - 1), (ny + 2) * nt + np.arange(2, nt), np.full(nt - 2, (ny + 2) * nt)], 1)]), 0; n = normals(P0, F); F = F if (n * (P0 - [0, 1.5, 0])).sum() > 0 else F[:, [1, 0, 2]]; e = np.hypot(P0[:, 2] / .060, (P0[:, 1] - 1.617) / .083); f = np.where(P0[:, 0] > .02, e - 1, 1); m = Mesh(np.eye(len(P0)), F).clip(f); q0 = m.at(P0); rim = np.hypot(q0[:, 2] / .060, (q0[:, 1] - 1.617) / .083) - 1; near = sm(.45, .02, rim) * (q0[:, 0] > .02); d, i = cKDTree(V0[bodyix]).query(q0, k=5); i = np.asarray(bodyix)[i]; sk = H.F
    def fit(V, done): N = normals(V, sk); q = m.at(raw(V)); onto = V[i].mean(1) + unit(N[i].mean(1)) * .0045; return q * (1 - near)[:, None] + onto * near[:, None]
    q = m.lips(q0, .010, .004); from mesh import tuck
    return Part('scarf', ACCENT, q.F, lambda V, done: (lambda p: tuck(q, p, normals(p, m.F)))(fit(V, done)), follow='tight')

# ---- skirts
def under_top(P, done, top): # keep the waist of a skirt inside the shirt that hangs over it
    for k in ('tee', 'long'):
        if not done or k not in done: continue
        Q = done[k]; lo = np.percentile(Q[np.abs(Q[:, 2]) < .10][:, 1], 1); q = Q[(Q[:, 1] < lo + .10) & (np.abs(Q[:, 2]) < .24)]; q = q[np.hypot(q[:, 0], q[:, 2]) < .26]; X = Hang(q, torso_axis, lo, lo + .10, 0., 9., (.8, .6)); cx, cz, th, r = X.polar(P.reshape(-1, 3)); y = P[..., 1].reshape(-1); room = map_coordinates_(X, th, y) - .006; n = np.where(y > lo - .012, np.minimum(r, room), r); P = np.stack([cx + np.cos(th) * n, y, cz + np.sin(th) * n], 1).reshape(P.shape)
    return P
def map_coordinates_(X, th, y): X.h = X.body; return X.at(th, np.maximum(y, X.y0 + .004))
def skirt(name, mat, T, hem, flare, waist=1.0, pleat=.006, nt=60, ny=15, waves=9, top=9.): # top: above here a shirt hangs over it
    th = np.arange(nt) / nt * 2 * np.pi - np.pi; s = np.linspace(0, 1, ny) ** .9; y = waist + (hem - waist) * s
    def fit(V, done):
        Tv = T.T.at(V); k = T.T.A['arm'] < .3; X = Hang(Tv[k & (Tv[:, 1] > .60)], torso_axis, .62, 1.08, .008, .35, (1.6, 1.6)); a = np.tile(th, (ny, 1)); yy = np.tile(y[:, None], (1, nt)); base = X.at(a.reshape(-1), np.maximum(yy, .86).reshape(-1)).reshape(a.shape); under = np.where(yy > .64, X.at(a.reshape(-1), np.maximum(yy, .64).reshape(-1)).reshape(a.shape), 0); dn = np.maximum(.86 - yy, 0); r = np.maximum(base + flare * dn, under + .004) + pleat * np.sin(waves * a + 1.2 * np.sin(3 * a)) * sm(.95, hem, yy) + pleat * .5 * np.sin(waves * 2.3 * a) * sm(.8, hem, yy) - .010 * sm(top - .03, top, yy); cx = np.interp(yy, [.8, 1.0], [-.010, -.004]); P = np.stack([cx + np.cos(a) * r, yy, np.sin(a) * r], -1); P = under_top(P, done, top) if top < 9 else P; inn = P[-1] * [.985, 1, .985]; up = inn * [.985, 1, .985] + [0, .025, 0]; return np.concatenate([P.reshape(-1, 3), inn, up])
    F = grid(nt, ny + 2)[:, [1, 0, 2]]; P0 = fit(T.V0, None); n = normals(P0, F[:nt * 8]); F = F if (n[:nt * 6] * (P0[:nt * 6] * [1, 0, 1])).sum() > 0 else F[:, [1, 0, 2]]
    return Part(name, mat, F, fit, limb=6, w=sm(.97, .80, P0[:, 1]), follow='skirt')

# ---- things carried
def backpack(refs, names=('tee', 'long')):
    name, ref = 'tee', refs['tee']; P0 = ref[0]; b = P0[(P0[:, 0] < -.05) & (np.abs(P0[:, 2]) < .08) & (P0[:, 1] > 1.1) & (P0[:, 1] < 1.35)]; x = b[:, 0].min(); ms = [box([x - .058, 1.205, 0], [.066, .205, .140], .42, 14), box([x - .128, 1.12, 0], [.022, .095, .105], .5, 10)]; P, F = join(*ms); i = np.where((P0[:, 0] < -.05) & (np.abs(P0[:, 2]) < .09) & (P0[:, 1] > 1.05))[0]; out = [Part('pack', BAG, F, lambda V, done: P + np.array([np.minimum((done[name][i] - P0[i])[:, 0].mean(), 0.), 0, 0]), follow='torso', limb=0, w=0.)]
    for s in (1, -1): out.append(strap('pack', BAG, refs, names, [[x + .01, 1.36, s * .072], [-.06, 1.435, s * .080], [.0, 1.44, s * .086], [.05, 1.40, s * .090], [.095, 1.33, s * .092], [.10, 1.24, s * .098], [.085, 1.16, s * .116], [.03, 1.10, s * .140], [-.04, 1.06, s * .140], [-.09, 1.05, s * .11]], .040, .006, 34))
    return out
def sling(refs, s=1, names=('tee', 'long')): # a bag at the hip on a strap across the chest
    ref = refs['tee']; P0 = ref[0]; a = np.linspace(0, 1, 12)[:, None]; bz = lambda p, q, r: (1 - a) ** 2 * p + 2 * a * (1 - a) * q + a ** 2 * r; front = bz(np.array([.02, 1.44, -s * .085]), np.array([.14, 1.26, -s * .02]), np.array([.13, 1.02, s * .035])); back = np.concatenate([[[.085, 1.02, s * .135], [.03, 1.04, s * .15]], bz(np.array([-.05, 1.44, -s * .08]), np.array([-.15, 1.25, 0]), np.array([-.07, 1.08, s * .13]))[::-1]])[::-1]; out = [strap('bag', BAG, refs, names, np.concatenate([back[::-1], front]), .024, .007, 40)]
    yaw = np.radians(38) * s; out_ = np.array([np.cos(yaw), 0, np.sin(yaw)]); P, F = box([0, 0, 0], [.030, .072, .098], .4, 12); i = np.where((P0[:, 1] < 1.03) & (ref[2] < .3) & (P0 @ out_ > .11))[0]; c, sn = np.cos(yaw), np.sin(yaw); P = np.stack([P[:, 0] * c - P[:, 2] * sn, P[:, 1] + .965, P[:, 0] * sn + P[:, 2] * c], 1) + out_ * ((P0[i] @ out_).max() + .020); out.append(Part('bag', BAG, F, lambda V, done: P + out_ * max(0., ((done['tee'][i] - P0[i]) @ out_).mean()), follow='torso', limb=0, w=0.)); return out
def lanyard(refs, neck, names=('tee', 'long')):
    out = [strap('card', ACCENT, refs, names, [[-.085, 1.455, s * .02], [-.055, 1.462, s * .066], [.02, 1.435, s * .080], [.07, 1.38, s * .058], [.115, 1.26, s * .024], [.12, 1.17, s * .004]], .011, .005, 24, 1) for s in (1, -1)]; P, F = box([.11, 1.125, 0], [.0016, .046, .029], .3, 8); at = np.array([[.12, 1.165, 0], [.12, 1.085, 0]])
    def fit(V, done): S = cloth_at(done, refs, [k for k in names if k in refs]); q = lay(at, S, .010)[0]; k = (P[:, 1:2] - 1.085) / .080; return np.stack([(q[1] * (1 - k) + q[0] * k)[:, 0] + P[:, 0] - .11, P[:, 1], P[:, 2]], 1)
    out.append(Part('card', WHITE, F, fit, follow='torso', limb=0, w=0.)); return out
def phone(side=1): P, F = box([.030, .742, side * .200], [.0045, .074, .036], .25, 12); s, g = box([.0352, .742, side * .200], [.0008, .069, .033], .2, 12); return [Part('phone', FRAME, F, lambda V, done: P, limb=3 if side > 0 else 4, w=1.), Part('phone', SCREEN, g, lambda V, done: s, limb=3 if side > 0 else 4, w=1.)]
