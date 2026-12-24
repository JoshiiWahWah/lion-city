"""Hair: ribbons of strands combed from the scalp, plus the cap of hair they grow out of."""
import numpy as np
import scipy.sparse as sp
from scipy.spatial import cKDTree
from cloth import sm, noise
from mesh import normals, Mesh
from body import HEAD

C = np.array([HEAD[0], HEAD[1], 0.])
def hairline(x): return np.interp(x - C[0], [-.08, -.045, -.015, .008, .022, .036, .060, .078, .105], [1.545, 1.552, 1.585, 1.632, 1.640, 1.652, 1.688, 1.699, 1.702])
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

class Head:
    def __init__(s, V, F): # V: a body, F: its skin triangles
        s.V, s.F = V, F; s.N = normals(V, F); s.ix = np.unique(F[(V[F][:, :, 1] > 1.18).all(1)]); s.tree = cKDTree(V[s.ix])
    def out(s, p, soft=5): # distance outside the skin, and which way is out
        d, k = s.tree.query(p, k=soft); w = 1 / (d + .004); w /= w.sum(1, keepdims=True); i = s.ix[k]; n = unit((s.N[i] * w[..., None]).sum(1)); return ((p[:, None] - s.V[i]) * s.N[i] * w[..., None]).sum((1, 2)), n
    def scalp(s, x, y, z): return (y > hairline(x)) & ~((np.abs(z) > .0755) & (y < 1.682) & (np.abs(x - C[0] - .012) < .046))
    def roots(s, n, rng, where=None):
        T = s.V[s.F]; m = T.mean(1); k = s.scalp(*m.T) & (m[:, 1] > 1.5)
        if where is not None: k &= where(*m.T)
        T, f = T[k], s.F[k]; a = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1); c = rng.choice(len(T), n * 14, p=a / a.sum()); u, v = rng.random((2, len(c))); q = u + v > 1; u[q], v[q] = 1 - u[q], 1 - v[q]; P = T[c, 0] + (T[c, 1] - T[c, 0]) * u[:, None] + (T[c, 2] - T[c, 0]) * v[:, None]
        got = [0]; d = np.linalg.norm(P - P[0], axis=1) # spread them evenly
        for _ in range(n - 1): i = int(d.argmax()); got.append(i); d = np.minimum(d, np.linalg.norm(P - P[i], axis=1))
        return P[got]

def grow(H, roots, style, rng, steps=7):
    """style(root) gives, per strand: length, lift, comb(p, root), pull (gravity), stand (how far off the skin), wave"""
    st = style(roots); n = len(roots); L = st['length'] * (1 + (rng.random(n) - .5) * st.get('uneven', .25)); d0, N0 = H.out(roots); p = roots + N0 * .001; line = [p]; dr = unit(N0 * st['lift'][:, None] + st['comb'](p, roots) * (1 - st['lift'])[:, None] + rng.normal(size=(n, 3)) * .05); ds = (L / steps)[:, None]; ph = rng.random(n) * 6.28
    for k in range(steps):
        t = (k + 1) / steps; d, N = H.out(p); near = sm(1.50, 1.60, p[:, 1])[:, None]; c = st['comb'](p, roots); c = c - N * (c * N).sum(1, keepdims=True) * near; dr = dr - N * np.maximum((dr * N).sum(1, keepdims=True), 0) * near * min(1, .25 + t); dr = unit(dr + c * st.get('hold', .5) + np.array([0, -1., 0]) * st['pull'][:, None]); side = unit(np.cross(dr, N)); q = p + (dr + side * (st['wave'] * np.cos(ph + t * st.get('turns', 6.)))[:, None]) * ds; d, N = H.out(q); need = st['stand'] * (.35 + .65 * min(1, t * 2.2)); low = sm(1.505, 1.47, q[:, 1])[:, None]; way = np.where(roots[:, 0] - C[0] > st.get('split', .03), 1., -1.); N = unit(N * (1 - low) + low * (N * [0, 0, .25] + np.stack([way, 0 * way, 0 * way], 1)))
        zf = .071 * sm(1.525, 1.56, q[:, 1]) + .004; face = (q[:, 0] - C[0] > .030) & (q[:, 1] < st.get('brow', 1.655)) & (np.abs(q[:, 2]) < zf) & (q[:, 1] > 1.50); q[:, 2] += face * (np.sign(q[:, 2] + 1e-6) * zf - q[:, 2]) * .8; q[:, 0] -= face * .006; push = np.maximum(need - d, 0) - np.maximum(d - need * 1.35 - .002, 0) * .75 * sm(1.585, 1.645, q[:, 1]); q = q + N * push[:, None]; dr = unit(q - p); p = q; line.append(p)
    return np.stack(line, 1) # strands x points x 3

def ribbons(H, lines, width, rng, fat=.22, turn=0.):
    """flat strips along the strands, three vertices across. Returns P, F, N, uv, rnd"""
    n, m = lines.shape[:2]; T = unit(np.gradient(lines, axis=1)); flat = lines.reshape(-1, 3); _, No = H.out(flat, 8); No = No.reshape(n, m, 3); far = sm(1.50, 1.40, lines[..., 1:2]); No = unit(No * (1 - far * .6) + unit(lines - C) * .7); S = unit(np.cross(T, No)); U = np.cross(S, T); a = (rng.random(n) - .5) * turn; S, U = S * np.cos(a)[:, None, None] + U * np.sin(a)[:, None, None], U * np.cos(a)[:, None, None] - S * np.sin(a)[:, None, None]
    v = np.linspace(0, 1, m); w = (width * (.8 + .5 * rng.random(n)))[:, None] * np.interp(v, [0, .25, .7, 1], [.75, 1, .9, .45])[None]; P, N, uv = [], [], []
    for u, b in ((-1, 0), (0, fat), (1, 0)): P.append(lines + S * (u * w / 2)[..., None] + U * (b * w)[..., None]); N.append(unit(No + U * .5 + S * u * .55)); uv.append(np.stack([np.full((n, m), u * .5 + .5), np.broadcast_to(v, (n, m))], -1))
    P, N, uv = (np.stack(q, 2).reshape(-1, q[0].shape[-1]) for q in (P, N, uv)); i = np.arange(n)[:, None, None] * m * 3 + np.arange(m - 1)[None, :, None] * 3 + np.arange(2)[None, None]; i = i.reshape(-1); F = np.concatenate([np.stack([i, i + 1, i + 3], 1), np.stack([i + 1, i + 4, i + 3], 1)]); nn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); flip = (nn * N[F[:, 0]]).sum(1) < 0; F[flip] = F[flip][:, [1, 0, 2]]
    return P, F, N, uv, np.repeat(rng.random(n), m * 3)

def cap(H, off=.004, thin=None): # the skin of the scalp again, a little out and hair-coloured. v: how thin it gets (0 full, 1 bare)
    V, F = H.V, H.F; m = V[F].mean(1); k = (m[:, 1] > hairline(m[:, 0]) - .012) & (m[:, 1] > 1.5) & ~((np.abs(m[:, 2]) > .0765) & (m[:, 1] < 1.678) & (np.abs(m[:, 0] - C[0] - .012) < .044)); f = F[k]; u, inv = np.unique(f, return_inverse=True); P = V[u] + H.N[u] * off; edge = P[:, 1] - hairline(P[:, 0]); v = sm(.012, -.010, edge)
    if thin is not None: v = np.maximum(v, thin(*P.T))
    return P, inv.reshape(-1, 3), H.N[u], np.stack([np.full(len(u), -1.), v], 1), np.full(len(u), .5)

def join(*parts):
    o = [[] for _ in range(5)]; k = 0
    for P, F, N, uv, r in parts: o[0].append(P); o[1].append(F + k); o[2].append(N); o[3].append(uv); o[4].append(r); k += len(P)
    return tuple(np.concatenate(q) for q in o)

# ---- the styles. side: sign of z (1 the person's right)
def _st(n, **k): return {a: (np.full(n, float(b)) if np.isscalar(b) and a not in ('hold', 'uneven', 'turns', 'split', 'brow') else b) for a, b in k.items()}
def crop(r): # short, brushed forward and up at the front
    x, y, z = (r - C).T; top = sm(.02, .07, y); n = len(r)
    return _st(n, length=.013 + .024 * top + .014 * sm(.03, .09, x) * top, lift=.30 * top + .04, comb=lambda p, q: unit(np.stack([.9 * top + .1, -.25 - .6 * (1 - top), .9 * (z / .08) * top + .15 * np.sin(q[:, 0] * 60 + q[:, 2] * 40)], 1)), pull=.05, stand=.003 + .011 * top + .005 * sm(.05, .09, x) * top, wave=.07, hold=.6, uneven=.35)
def sidepart(r): # parted on the left, swept over to the right and back
    x, y, z = (r - C).T; top = sm(.015, .06, y); over = np.where(z > -.030, 1., -1.); n = len(r)
    return _st(n, length=.018 + .050 * top + .02 * sm(.02, .08, x) * top, lift=.45 * top + .04, comb=lambda p, q: unit(np.stack([-.45 * top + .35 * sm(.05, .09, x), -.55 * (1 - top) - .1, over * (.95 * top + .1)], 1)), pull=.10 + .12 * (1 - top), stand=.004 + .018 * top + .006 * top * sm(.04, .09, x), wave=.10, hold=.45)
def shag(long=1., fringe=1.): # a messy wolf cut: layers falling from the crown, a wispy fringe, flicks at the neck
    def f(r):
        x, y, z = (r - C).T; n = len(r); top = sm(.03, .09, y); front = sm(.045, .085, x); back = sm(.0, -.06, x); s = np.sign(z + 1e-6)
        length = .085 + .030 * back + .012 * long * back * sm(.05, -.04, y) + .014 * top; length = length * (1 - front) + front * (.040 + 1.15 * np.maximum(r[:, 1] - 1.70, 0) + .022 * (np.abs(z) / .06) ** 2) * fringe
        crown = C + np.array([-.030, .10, .0])
        def comb(p, q): d = p - crown; d[:, 1] *= .25; e = unit(d); e[:, 2] += .30 * s * front; tail = sm(1.60, 1.53, p[:, 1]); e = unit(e + np.stack([-.2 * back * tail, 0 * tail, s * .55 * tail], 1)); return e
        return _st(n, length=length, lift=.20 + .25 * top, comb=comb, pull=.34 + .10 * front, stand=.010 + .020 * top + .012 * back + .006 * np.abs(z) / .08, wave=.34, hold=.40, uneven=.55, turns=7., brow=1.646)
    return f
def long(r): # long and straight, parted a little off the middle
    x, y, z = (r - C).T; n = len(r); s = np.where(z > .012, 1., -1.); top = sm(.02, .08, y); front = sm(.02, .08, x)
    def comb(p, q): d = np.stack([-.55 - .25 * front, np.full(n, -.1), s * (.75 * top + .25)], 1) * sm(1.60, 1.70, p[:, 1:2]); return d + np.stack([-.10 + 0 * x, -.6 + 0 * x, 0 * x], 1) * sm(1.66, 1.58, p[:, 1:2])
    return _st(n, length=.20 + 1.0 * (r[:, 1] - 1.55) - .02 * front + .05 * top, lift=.16 * top + .05, comb=comb, pull=.55, stand=.008 + .009 * top + .006 * sm(-.02, -.07, x), wave=.05, hold=.55, uneven=.14)
def bob(r): # to the jaw, tucked under, with a fringe
    x, y, z = (r - C).T; n = len(r); s = np.sign(z + 1e-6); top = sm(.02, .08, y); front = np.maximum(sm(.050, .085, x), sm(.0, .04, x) * sm(.068, .048, np.abs(z)))
    def comb(p, q): d = p - (C + np.array([-.02, .1, 0])); d[:, 1] *= .2; low = sm(1.58, 1.54, p[:, 1:2]); return unit(d) * (1 - low) * .8 + np.stack([0 * x, -.3 + 0 * x, -s * .6], 1) * low
    return _st(n, length=(.045 + 1.0 * (r[:, 1] - 1.55) + .055 * top) * (1 - front) + front * (.012 + .62 * np.maximum(r[:, 1] - 1.70, 0)), lift=.10 * top + .05, comb=comb, pull=.52, stand=.012 + .010 * top + .006 * np.abs(z) / .08, wave=.05, hold=.45, uneven=.10, brow=1.664)
TIE = C + np.array([-.098, .034, 0])
def tied(r): # brushed back to a tie
    x, y, z = (r - C).T; n = len(r); D = np.linalg.norm(TIE - r, axis=1)
    return _st(n, length=D * 1.14, lift=.03, comb=lambda p, q: unit(TIE - p), pull=.0, stand=.004 + .005 * sm(.02, .08, y), wave=.03, hold=2.5, uneven=.02)
def tail(H, rng, n, length=.24): # the ponytail itself
    a = rng.random(n) * 6.283; r = np.sqrt(rng.random(n)) * .016; p0 = TIE + np.stack([-.004 + 0 * a, np.cos(a) * r, np.sin(a) * r], 1); t = np.linspace(0, 1, 8)[None, :, None]; out = np.stack([-np.ones(n), .25 + .3 * np.cos(a), .35 * np.sin(a)], 1) * .055; L = length * (.8 + .4 * rng.random(n)); q = p0[:, None] + out[:, None] * (1 - (1 - t) ** 2.4) + np.array([0, -1., 0]) * (t ** 1.45) * L[:, None, None] + np.stack([.030 * np.ones(n), 0 * a, .015 * np.sin(a * 2)], 1)[:, None] * np.sin(t * 2.6) * t
    f = q.reshape(-1, 3); d, N = H.out(f); return (f + N * np.maximum(.012 - d, 0)[:, None]).reshape(q.shape)
def fringe_of(x, y, z): return x - C[0] > .055
