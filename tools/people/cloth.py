"""Clothes: a loose skin over the body that hangs from its widest points, with folds."""
import numpy as np
import scipy.sparse as sp
from scipy.interpolate import LinearNDInterpolator, NearestNDInterpolator
from scipy.ndimage import gaussian_filter, map_coordinates
from mesh import Mesh, normals, tuck

sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
_r = np.random.default_rng(11); _N = _r.random((32, 32, 32))
def noise(x, y, z=0): # smooth, 0 to 1, repeating every 32
    p = np.stack(np.broadcast_arrays(x, y, z)).astype(float); return map_coordinates(_N, p.reshape(3, -1) % 32, order=1, mode='grid-wrap').reshape(p.shape[1:])

def round_(th, k, a, b, c=0): return noise(k * np.cos(th) + a, k * np.sin(th) + b, c) # the same all the way round

class Hang:
    """how far cloth stands off an axis, by angle and height: over the body, and straight down from wherever it was pushed out"""
    def __init__(s, P, axis, y0, y1, ease, fall, soft=(1.2, 2.), tight=None):
        s.axis, s.y0, s.y1 = axis, y0, y1; cx, cz = axis(P[:, 1]); dx, dz = P[:, 0] - cx, P[:, 2] - cz; th, r = np.arctan2(dz, dx), np.hypot(dx, dz)
        T = np.concatenate([th - 2 * np.pi, th, th + 2 * np.pi]) * .16; Y = np.tile(P[:, 1], 3); R = np.tile(r, 3); s.nt, s.ny = 72, max(8, int((y1 - y0) / .012)); gt, gy = np.meshgrid(np.arange(s.nt) / s.nt * 2 * np.pi - np.pi, np.linspace(y0, y1, s.ny), indexing='ij')
        g = LinearNDInterpolator(np.stack([T, Y], 1), R)(gt * .16, gy); m = np.isnan(g); g[m] = NearestNDInterpolator(np.stack([T, Y], 1), R)(gt[m] * .16, gy[m]); ys = gy[0]; s.body = g
        e = ease(ys) if callable(ease) else np.full(s.ny, ease); k = fall(ys) if callable(fall) else np.full(s.ny, fall); h = g + e; dy = (y1 - y0) / (s.ny - 1)
        for j in range(s.ny - 2, -1, -1): h[:, j] = np.maximum(h[:, j], h[:, j + 1] - k[j] * dy)
        s.h = np.maximum(gaussian_filter(h, soft, mode=('wrap', 'nearest')), g + e * .7)
        if tight: s.h = tight(s.h, g, ys)
    def at(s, th, y):
        t = (th + np.pi) / (2 * np.pi) * s.nt; j = np.clip((y - s.y0) / (s.y1 - s.y0) * (s.ny - 1), 0, s.ny - 1); return map_coordinates(np.concatenate([s.h, s.h[:1]], 0), [t % s.nt, j], order=1, mode='nearest')
    def polar(s, P): cx, cz = s.axis(P[:, 1]); dx, dz = P[:, 0] - cx, P[:, 2] - cz; return cx, cz, np.arctan2(dz, dx), np.hypot(dx, dz)

class Tailor:
    """cuts garments once, from the average body, then fits them to any body of the same mesh"""
    def __init__(s, B, V0, arm, leg):
        from snap import tris
        q = tris(B.faces('helper-tights')); s.T = Mesh(sp.identity(len(V0)), q, arm=arm, leg=leg).compact().halve(); s.V0 = V0; s.P0 = s.T.at(V0)
    def cut(s, neck, hem, sleeve, finer=False): # a top. neck: middle, how far it opens forward and sideways, and how low it goes
        T, P = s.T, s.P0; a = T.A['arm']; f = np.where(a > .5, P[:, 1] - sleeve, P[:, 1] - hem); x, y, z = P.T; hole = np.hypot((x - neck[0]) / neck[1], z / neck[2]) - 1; return s.whole(T.clip(np.minimum(np.minimum(f, 1.50 - .040 * sm(.02, .06, x) * sm(.055, .035, np.abs(z)) - y), np.where(y > neck[3] + .115 * sm(0, -.05, x - neck[0]), hole, 1))))
    def whole(s, m): # without loose scraps
        from scipy.sparse.csgraph import connected_components; E = np.concatenate([m.F[:, :2], m.F[:, 1:]]); c = connected_components(sp.csr_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), (m.n, m.n)), False)[1]; return Mesh(m.M, m.F[c[m.F[:, 0]] == np.bincount(c[m.F[:, 0]]).argmax()], **m.A).compact()
    def legs(s, waist, cuff): T, P = s.T, s.P0; keep = T.F[(T.A['arm'][T.F] < .5).all(1)]; t = Mesh(T.M, keep, **T.A).compact(); y = t.at(s.V0)[:, 1]; return t.clip(np.minimum(waist - y, y - cuff))

torso_axis = lambda y: (np.interp(y, [.8, 1.0, 1.2, 1.4], [-.012, -.004, -.006, -.018]), 0 * y)
def arm_axis(side): return lambda y: (np.interp(y, [.77, 1.12, 1.4], [.004, 0., -.004]), side * np.interp(y, [.77, 1.12, 1.40], [.222, .196, .166]))
def leg_axis(side): return lambda y: (np.interp(y, [.08, .3, .5, .92], [-.012, -.022, -.002, 0]), side * np.interp(y, [.08, .92], [.088, .090]))

def wear_top(m, V, T, o):
    """o: ease, fall (how far the cloth comes back in per metre), sleeve_ease, sleeve_fall, hem, sleeve, folds, cuff"""
    P = m.at(V); P0 = m.at(T.V0); N = normals(P, m.F); a = m.A['arm']; Tv = T.T.at(V); ta, tl = T.T.A['arm'], T.T.A['leg']; hem, slv = o['hem'], o['sleeve']; out = P + N * (.010 + .004 * a)[:, None]
    body = ta < .30; H = Hang(Tv[body & (Tv[:, 1] > hem - .06)], torso_axis, hem - .05, 1.40, o['ease'], o['fall'], tight=o.get('tight')); cx, cz, th, r = H.polar(P); th0 = np.arctan2(P0[:, 2] - torso_axis(P0[:, 1])[1], P0[:, 0] - torso_axis(P0[:, 1])[0]); y = P[:, 1]; f = o['folds']
    k = f * sm(1.24, hem, y); fold = (.0075 * np.sin(5 * th0 + 1.1 + 2.2 * noise(y * 5, 3)) + .0055 * np.sin(9 * th0 - 2 + 3 * noise(y * 6, 9)) + .003 * np.sin(17 * th0 + 4 * noise(y * 8, 5))) * k + f * .010 * (round_(th0, 2.6, y * 9 + 5, y * 11 + 5, 7) - .5) * sm(1.36, 1.2, y) + f * .006 * (round_(th0, 3.6, 9, 9, y * 30) - .5) * sm(1.02, .92, y)
    rr = np.maximum(H.at(th, y) + fold, r + .004); D = np.stack([cx + np.cos(th) * rr, y, cz + np.sin(th) * rr], 1); w = (1 - sm(.12, .42, a)) * sm(1.375, 1.30, y); out = out * (1 - w)[:, None] + D * w[:, None]
    for side in (1, -1):
        q = (Tv[:, 2] * side > 0) & (ta > .55) & (Tv[:, 1] > slv - .06); H = Hang(Tv[q], arm_axis(side), slv - .05, 1.37, o['sleeve_ease'], o['sleeve_fall'], tight=o.get('cuff')); cx, cz, th, r = H.polar(P); t0 = np.arctan2((P0[:, 2] - arm_axis(side)(P0[:, 1])[1]) * side, P0[:, 0] - arm_axis(side)(P0[:, 1])[0])
        long = slv < 1.05; e = np.exp(-((y - 1.13) / .06) ** 2) if long else 0; fold = f * (.0045 * np.sin(4 * t0 + 6 * noise(y * 7, side + 4)) * sm(1.36, 1.24, y) + .011 * (round_(t0, 1.6, y * 16 + 5, y * 10 + 5, 5 + side) - .5) + (.006 * np.sin(y * 150 + 2.4 * np.cos(t0)) * e * sm(-.4, 1, np.cos(t0)) + .004 * np.sin(y * 170 + 3 * np.cos(t0 + 1)) * sm(1.0, slv + .05, y) * sm(slv + .02, slv + .05, y) if long else 0))
        rr = np.maximum(H.at(th, y) + fold, r + .003); D = np.stack([cx + np.cos(th) * rr, y, cz + np.sin(th) * rr], 1); w = sm(.55, .85, a) * sm(1.40, 1.32, y) * (P[:, 2] * side > 0); out = out * (1 - w)[:, None] + D * w[:, None]
    S = m.smoother()
    pin = sm(.10, .4, a) * (1 - sm(.7, .95, a)) + sm(1.27, 1.36, y) * .9 # the shoulder seam and yoke get evened out most
    for i in range(10): d = S @ out - out; out = out + d * np.clip(.12 + .6 * pin, 0, .7)[:, None] * (1 if i < 3 else pin.clip(0, 1)[:, None])
    return out if o.get('raw') else m.even(out)

def wear_legs(m, V, T, o):
    P = m.at(V); P0 = m.at(T.V0); N = normals(P, m.F); Tv = T.T.at(V); ta, tl = T.T.A['arm'], T.T.A['leg']; cuff = o['cuff_y']; f = o['folds']; out = P + N * .008; full = cuff < .2; y = P[:, 1]
    def ankle(h, g, ys): # the hem goes over the shoe, not along the foot
        k = np.searchsorted(ys, .165); h = h.copy(); 
        if full: h[:, :k] = h[:, k:k + 1] + .004 * (1 - ys[:k] / .165) + .012 * sm(.165, .06, ys[:k]) * np.maximum(0, np.cos(np.arange(h.shape[0]) / h.shape[0] * 2 * np.pi - np.pi))[:, None]
        return o['tight'](h, g, ys) if o.get('tight') else h
    H = Hang(Tv[(ta < .3) & (Tv[:, 1] > .74)], torso_axis, .76, 1.06, .008, .9); cx, cz, th, r = H.polar(P); rr = np.maximum(H.at(th, y) , r + .003); w = sm(.80, .90, y); out = out * (1 - w)[:, None] + np.stack([cx + np.cos(th) * rr, y, cz + np.sin(th) * rr], 1) * w[:, None]
    for side in (1, -1):
        q = (Tv[:, 2] * side > -.002) & (tl > .5) & (ta < .3) & (Tv[:, 1] > .06) & (Tv[:, 1] < .88); H = Hang(Tv[q], leg_axis(side), max(.05, cuff - .04), .84, o['ease'], o['fall'], tight=ankle); cx, cz, th, r = H.polar(P); ax = leg_axis(side)(P0[:, 1]); t0 = np.arctan2((P0[:, 2] - ax[1]) * side, P0[:, 0] - ax[0])
        low = sm(.34, .10, y) if cuff < .2 else 0; knee = np.exp(-((y - .47) / .10) ** 2); top = np.exp(-((y - .78) / .08) ** 2)
        fold = f * (.007 * np.sin(y * 62 + 1.8 * np.cos(t0 - .6) + 2 * round_(t0, 1.8, y * 9 + 5, 5, side + 3)) * low + .0055 * np.sin(y * 85 - 2.2 * np.cos(t0)) * knee * sm(.2, -.9, np.cos(t0)) + .006 * np.sin(y * 70 + 5 * np.abs(t0)) * top * sm(.1, .9, np.cos(t0)) + .012 * (round_(t0, 1.7, y * 6 + 5, y * 8 + 9 + side * 3, 11) - .5) + .005 * np.sin(3 * t0 + 5 * noise(y * 4, 6)) * sm(.8, .5, y))
        rr = np.maximum(H.at(th, y) + fold, (r + .003) * (y > .17)); D = np.stack([cx + np.cos(th) * rr, y - (o['drop'] * sm(.24, cuff, y) if full else 0), cz + np.sin(th) * rr], 1); D[:, 2] = np.where(D[:, 2] * side < .0035, .0035 * side, D[:, 2]); w = (P[:, 2] * side > 0) * sm(.875, .80, y); out = out * (1 - w)[:, None] + D * w[:, None]
    if o.get('top'): out -= np.stack([out[:, 0] + .006, 0 * y, out[:, 2]], 1) / np.hypot(out[:, 0] + .006, out[:, 2])[:, None] * (.013 * sm(o['top'] - .012, o['top'] + .020, y))[:, None] # stay under the shirt
    S = m.smoother(); pin = np.exp(-((y - .84) / .055) ** 2)
    for i in range(8): d = S @ out - out; out = out + d * np.clip(.10 + .55 * pin, 0, .6)[:, None] * (1 if i < 3 else pin[:, None])
    return m.even(out)

def finish(m, P): # with turned-in edges
    q = m.lips(P); return q, lambda P: tuck(q, P, normals(P, m.F))
