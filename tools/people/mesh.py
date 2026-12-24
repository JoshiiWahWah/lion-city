"""Meshes whose every vertex is a recipe over the base body, so one set of triangles fits everybody."""
import heapq
import numpy as np
import scipy.sparse as sp

class Mesh:
    def __init__(s, M, F, **attr): s.M, s.F, s.A = sp.csr_matrix(M), np.asarray(F, int), attr # attr: per-vertex numbers carried along
    @property
    def n(s): return s.M.shape[0]
    def at(s, V): return s.M @ V
    def take(s, S, F): return Mesh(S @ s.M, F, **{k: S @ v for k, v in s.A.items()}) # S: new vertices as mixes of the old
    def compact(s):
        u, inv = np.unique(s.F, return_inverse=True); S = sp.csr_matrix((np.ones(len(u)), (np.arange(len(u)), u)), (len(u), s.n)); return s.take(S, inv.reshape(-1, 3))
    def halve(s): # every triangle into four
        E = np.sort(np.concatenate([s.F[:, [0, 1]], s.F[:, [1, 2]], s.F[:, [2, 0]]]), 1); u, inv = np.unique(E, axis=0, return_inverse=True); inv = inv.reshape(-1); m = len(s.F); a, b, c = inv[:m] + s.n, inv[m:2 * m] + s.n, inv[2 * m:] + s.n
        S = sp.vstack([sp.identity(s.n), sp.csr_matrix((np.full(2 * len(u), .5), (np.repeat(np.arange(len(u)), 2), u.reshape(-1))), (len(u), s.n))]).tocsr(); f = s.F
        return s.take(S, np.concatenate([np.stack(q, 1) for q in ((f[:, 0], a, c), (a, f[:, 1], b), (c, b, f[:, 2]), (a, b, c))]))
    def clip(s, f): # keep the side where f > 0, cutting triangles through
        f = np.where(np.abs(f) < 1e-7, 1e-7, f); keep = f[s.F] > 0; k = keep.sum(1); out = [s.F[k == 3]]; edge = {}; rows = []
        def cut(i, j):
            q = (min(i, j), max(i, j))
            if q not in edge: edge[q] = s.n + len(rows); rows.append((q[0], q[1], f[q[0]] / (f[q[0]] - f[q[1]])))
            return edge[q]
        new = []
        for t, h in zip(s.F[(k == 1) | (k == 2)], keep[(k == 1) | (k == 2)]):
            if h.sum() == 1: i = int(np.where(h)[0][0]); a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; new.append((a, cut(a, b), cut(a, c)))
            else: i = int(np.where(~h)[0][0]); a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; p, q = cut(a, b), cut(a, c); new += [(p, b, c), (p, c, q)]
        if new: out.append(np.array(new))
        r = np.array(rows).reshape(-1, 3); m = len(r); S = sp.vstack([sp.identity(s.n), sp.csr_matrix((np.concatenate([1 - r[:, 2], r[:, 2]]), (np.tile(np.arange(m), 2), np.concatenate([r[:, 0], r[:, 1]]).astype(int))), (m, s.n))]).tocsr()
        return s.take(S, np.concatenate(out)).compact()
    def rim(s): # directed boundary edges
        E = np.concatenate([s.F[:, [0, 1]], s.F[:, [1, 2]], s.F[:, [2, 0]]]); k = E[:, 0] * s.n + E[:, 1]; r = E[:, 1] * s.n + E[:, 0]; return E[~np.isin(k, r)]
    def smoother(s): # one step of evening out; edges only move along themselves
        E = np.concatenate([s.F[:, [0, 1]], s.F[:, [1, 2]], s.F[:, [2, 0]]]); E = np.concatenate([E, E[:, ::-1]]); A = sp.csr_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), (s.n, s.n)); A.data[:] = 1; r = s.rim(); b = np.zeros(s.n, bool); b[r.reshape(-1)] = 1
        R = sp.csr_matrix((np.ones(2 * len(r)), (np.concatenate([r[:, 0], r[:, 1]]), np.concatenate([r[:, 1], r[:, 0]]))), (s.n, s.n)); A = sp.diags((~b).astype(float)) @ A + R; return sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1e-9)) @ A
    def lips(s, P, deep=.016, thick=.005): # a turned-in edge at every opening. Returns (mesh, how far each vertex goes in, along what)
        r = s.rim(); N = normals(P, s.F); u, inv = np.unique(r, return_inverse=True); inv = inv.reshape(-1, 2); m = len(u); d = np.zeros((s.n, 3)); E = np.concatenate([s.F[:, [0, 1]], s.F[:, [1, 2]], s.F[:, [2, 0]]]); E = np.concatenate([E, E[:, ::-1]]); np.add.at(d, E[:, 0], P[E[:, 1]] - P[E[:, 0]])
        S = sp.vstack([sp.identity(s.n)] + [sp.csr_matrix((np.ones(m), (np.arange(m), u)), (m, s.n))] * 2).tocsr(); a, b = inv[:, 0] + s.n, inv[:, 1] + s.n; e0, e1 = r[:, 0], r[:, 1]
        F = np.concatenate([s.F, np.stack([e1, e0, a], 1), np.stack([e1, a, b], 1), np.stack([b, a, a + m], 1), np.stack([b, a + m, b + m], 1)]); q = s.take(S, F); lip = np.zeros(q.n); lip[s.n:s.n + m] = thick; lip[s.n + m:] = thick * 1.3; up = np.zeros(q.n); up[s.n + m:] = deep; q.lip, q.up, q.src = lip, up, np.concatenate([np.arange(s.n), u, u]); q.rims, q.along = u, s.along(inv, m); return q
    def along(s, e, m): A = sp.csr_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (m, m)); return sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A # each edge vertex's neighbours along the edge
    def even(s, P, n=5): u, e = np.unique(s.rim(), return_inverse=True); A = s.along(e.reshape(-1, 2), len(u)); P = P.copy(); q = P[u]; [q := q * .5 + (A @ q) * .5 for _ in range(n)]; P[u] = q; return P # hems and necklines without nicks

def tuck(q, P, N): # move lip vertices in, given the outer surface's positions and normals (made for the mesh before lips)
    d = np.zeros_like(P); k = len(P); F = q.F; E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); E = E[(E < k).all(1)]; E = np.concatenate([E, E[:, ::-1]]); np.add.at(d, E[:, 0], P[E[:, 1]] - P[E[:, 0]]); d -= N * (d * N).sum(1, keepdims=True); d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9); N = N.copy()
    for V in (N, d): # the same way all along an edge
        v = V[q.rims]
        for _ in range(8): v = v * .5 + (q.along @ v) * .5
        V[q.rims] = v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)
    return P[q.src] - N[q.src] * q.lip[:, None] + d[q.src] * q.up[:, None]

def normals(P, F):
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); N = np.zeros_like(P)
    for k in range(3): np.add.at(N, F[:, k], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)

def simplify(P, F, want, care=None, keep=None):
    """fewer triangles, by dropping vertices onto a neighbour (so every vertex left is an old one). care: how much each vertex matters. Returns the faces left."""
    n = len(P); care = np.ones(n) if care is None else care; F = F.copy(); alive = np.ones(len(F), bool); Q = np.zeros((n, 4, 4))
    e1, e2 = P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]; nn = np.cross(e1, e2); ar = np.linalg.norm(nn, axis=1); nn /= np.maximum(ar, 1e-15)[:, None]; pl = np.concatenate([nn, -(nn * P[F[:, 0]]).sum(1, keepdims=True)], 1); K = pl[:, :, None] * pl[:, None, :] * ar[:, None, None]
    for k in range(3): np.add.at(Q, F[:, k], K)
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); T = np.tile(np.arange(len(F)), 3); key = np.minimum(E[:, 0], E[:, 1]) * n + np.maximum(E[:, 0], E[:, 1]); u, c = np.unique(key, return_counts=True); rim = np.isin(key, u[c == 1]); onrim = np.zeros(n, bool); onrim[E[rim].reshape(-1)] = 1
    for (a, b), t in zip(E[rim], T[rim]): # rims keep their line
        d = P[b] - P[a]; m = np.cross(d, nn[t]); l = np.linalg.norm(m)
        if l > 1e-12: m /= l; p = np.append(m, -m @ P[a]); k = np.outer(p, p) * (d @ d) * 6; Q[a] += k; Q[b] += k
    vf = [set() for _ in range(n)]
    for i, t in enumerate(F.tolist()):
        for v in t: vf[v].add(i)
    H = np.concatenate([P, np.ones((n, 1))], 1); ver = np.zeros(n, int); gone = np.zeros(n, bool); heap = []; fixed = np.zeros(n, bool) if keep is None else keep.copy()
    def push(a, b): # a onto b
        if fixed[a] or (onrim[a] and not onrim[b]): return
        q = Q[a] + Q[b]; d = P[a] - P[b]; heapq.heappush(heap, ((H[b] @ q @ H[b] + 1e-7 * (d @ d)) * care[a], a, b, ver[a], ver[b]))
    nb = lambda v: {w for t in vf[v] for w in F[t].tolist()} - {v}
    for a, b in {(int(x), int(y)) for x, y in np.concatenate([E, E[:, ::-1]])}: push(a, b)
    left = len(F)
    while left > want and heap:
        c, a, b, va, vb = heapq.heappop(heap)
        if gone[a] or gone[b] or ver[a] != va or ver[b] != vb: continue
        A, B_ = nb(a), nb(b); common = A & B_; shared = vf[a] & vf[b]
        if len(common) != len(shared) or not shared or len(A) < 3: continue
        bad = False
        for t in vf[a] - shared: # no triangle may turn over
            v = [P[w] for w in F[t]]; w = [P[b] if x == a else P[x] for x in F[t]]; n0 = np.cross(v[1] - v[0], v[2] - v[0]); n1 = np.cross(w[1] - w[0], w[2] - w[0]); l0, l1 = np.linalg.norm(n0), np.linalg.norm(n1)
            if l1 < 1e-12 or n0 @ n1 < .25 * l0 * l1: bad = True; break
        if bad: continue
        for t in shared:
            alive[t] = False; left -= 1
            for v in F[t]: vf[v].discard(t)
        for t in list(vf[a]): F[t][F[t] == a] = b; vf[b].add(t)
        vf[a] = set(); gone[a] = True; Q[b] += Q[a]; ver[b] += 1
        for w in nb(b): push(b, w); push(w, b)
    return F[alive]

def shade(P, N, solids, rays=48, reach=.35, cell=.008, seed=3):
    """how open to the light each point is, 0 to 1: rays through a grid filled by the solids [(P, F)]"""
    lo = np.array([-.6, -.1, -.6]); dim = (np.array([1.2, 2.1, 1.2]) / cell).astype(int); G = np.zeros(dim, bool)
    for Q, F in solids:
        a, b, c = Q[F[:, 0]], Q[F[:, 1]], Q[F[:, 2]]; k = int(np.ceil(np.linalg.norm(np.concatenate([b - a, c - a]), axis=1).max() / cell * .8)) + 1; k = min(k, 14)
        for i in range(k + 1):
            for j in range(k + 1 - i):
                q = ((a + (b - a) * (i / k) + (c - a) * (j / k) - lo) / cell).astype(int); q = q[((q >= 0) & (q < dim)).all(1)]; G[q[:, 0], q[:, 1], q[:, 2]] = 1
    r = np.random.default_rng(seed); d = r.normal(size=(rays, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); d[:, 1] = np.where(r.random(rays) < .55, np.abs(d[:, 1]), d[:, 1]); open_, tot = np.zeros(len(P)), np.zeros(len(P)); steps = int(reach / cell / .8)
    for v in d:
        w = np.maximum(N @ v, 0); ok = w > .02; hit = np.zeros(len(P), bool)
        for s in range(steps):
            q = ((P + N * cell * 1.9 + v * (s * cell * .8) - lo) / cell).astype(int); i = ((q >= 0) & (q < dim)).all(1); h = np.zeros(len(P), bool); h[i] = G[q[i, 0], q[i, 1], q[i, 2]]; hit |= h
        open_ += w * ok * ~hit; tot += w * ok
    return open_ / np.maximum(tot, 1e-6)
