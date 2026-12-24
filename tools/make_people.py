"""Makes 3d/data/people.bin: the people of the 3D game, from MakeHuman's body (CC0) and clothes, hair and shoes made here.

usage: python -I tools/make_people.py <folder with MakeHuman's files> 3d/data/people.bin [set ...]
needs: numpy, scipy (pip install --user numpy scipy)
The folder holds MakeHuman's own paths (makehuman/data/3dobjs/base.obj, .../rigs, .../targets); see 3d/data/LICENSE.md.
"""
import gzip, json, os, pickle, site, struct, sys, time
sys.path += [site.getusersitepackages(), os.path.join(os.path.dirname(os.path.abspath(__file__)), 'people')]
import numpy as np
from body import *
from body import _tw
from mesh import Mesh, normals, simplify, shade, tuck
from cloth import *
import hair as hr, parts as pt
from parts import Part, SHIRT, PANTS, SKIN, HAIR, SHOE, GLOVE, LENS, FRAME, WHITE, EYE, SOLE, ACCENT, SCREEN, BAG
from snap import tris

SCALP = 14
# what can be switched on and off, one bit each (3d/js/human.js has the same list)
PARTS = ['body', 'forearm', 'calf', 'foot', 'tee', 'collar', 'long', 'legs', 'shorts', 'shoes', 'slides', 'hairA', 'hairB', 'hairC', 'cap', 'glasses', 'pack', 'bag', 'card', 'phone', 'skirt', 'longskirt', 'scarf']
SMILE = {'mouth-corner-puller': .38}
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
NECK_M, NECK_W = (-.022, .078, .080, 1.33), (-.022, .082, .088, 1.33)
def cuffed(h, g, ys): w = sm(.915, .900, ys); return h * (1 - w) + (g + .007) * w
TEE_M = dict(ease=lambda y: .016 + .010 * sm(1.25, .9, y), fall=.10, sleeve_ease=lambda y: .012 + .012 * sm(1.34, 1.18, y), sleeve_fall=.05, hem=.845, sleeve=1.165, folds=1.)
TEE_W = dict(ease=lambda y: .007 + .007 * sm(1.2, .9, y), fall=.80, sleeve_ease=lambda y: .009 + .008 * sm(1.34, 1.2, y), sleeve_fall=.10, hem=.900, sleeve=1.215, folds=.8)
LONG_M = dict(ease=lambda y: .017 + .010 * sm(1.25, .9, y), fall=.11, sleeve_ease=lambda y: .013, sleeve_fall=.14, hem=.835, sleeve=.862, folds=1., cuff=cuffed)
LONG_W = dict(LONG_M, ease=lambda y: .008 + .009 * sm(1.2, .9, y), fall=.70, hem=.875)
LEGS_M = dict(ease=lambda y: .010 + .008 * sm(.5, .1, y), fall=.17, cuff_y=.10, drop=.055, folds=1.); LEGS_W = dict(LEGS_M, ease=lambda y: .006 + .006 * sm(.5, .1, y), fall=.34)
SHORTS = dict(ease=lambda y: .016 + .010 * sm(.7, .5, y), fall=.05, cuff_y=.515, drop=0, folds=1.)

class Wardrobe:
    def __init__(s, B, people):
        s.B, s.people = B, people; s.F = tris(B.faces('body')); s.V, s.x = [], []
        for p in people:
            U = shape(B, p) + expression(B, p, SMILE); V, s.arm, s.leg, _, s.J = stand(B, U, splay=max(0, p.get('weight', 0)) * 3.2); s.V.append(V); s.x.append((p, U))
        s.V0 = np.mean(s.V, 0); s.T = Tailor(B, s.V0, s.arm, s.leg); s.H = hr.Head(s.V0, s.F); s.skin = np.unique(s.F); s.parts = []; s.refs = {'skin': (s.V0, s.F, s.arm)}
        y = s.V0[:, 1]; s.headix = s.skin[(y[s.skin] > 1.50) & (np.abs(s.V0[s.skin, 2]) < .1)]; s.scalpix = s.skin[(y[s.skin] > 1.60)]; s.upix = s.skin[(y[s.skin] > 1.10) & (s.arm[s.skin] < .5)]
        p, U = s.x[0]; Vb = s.V[0]; k = max(0, p.get('weight', 0)) * 3.2; s.moves = {'blink': stand(B, U + expression(B, p, {'eye-left-closure': 1., 'eye-right-closure': 1.}), splay=k)[0] - Vb, 'talk': stand(B, U + expression(B, p, {'mouth-open': .42, 'mouth-part-later': .3}), splay=k)[0] - Vb, 'fist': (stand(B, U, FIST, k)[0] - Vb) * (s.arm > .6)[:, None]}
        s.moves['blink'] *= sm(1.6, 1.62, y)[:, None]; s.moves['talk'] *= (sm(1.625, 1.60, y) * sm(1.45, 1.5, y))[:, None]
    # skin: some of the body's own triangles
    def bare(s, name, keep, n, mat=SKIN, off=0., care=None): f = s.F[keep]; u, inv = np.unique(f, return_inverse=True); f = inv.reshape(-1, 3); f = simplify(s.V0[u], f, n, care(s.V0[u]) if care else None) if n < len(f) else f; q = Part(name, mat, f, (lambda V, done: V[u] + (normals(V, s.F)[u] * off if off else 0))); q.src = u; s.parts.append(q)
    def ys(s): return s.V0[s.F][:, :, 1]
    def garment(s, name, m, wear, o, n, mat, key=None, care=None):
        P0 = wear(m, s.V0, s.T, o); q, lip = finish(m, P0); f = simplify(lip(P0), q.F, n, care(lip(P0)) if care else None); key = key or name; s.refs[key] = (P0, m.F, m.A['arm']); src = m
        def fit(V, done): done[key] = wear(m, V, s.T, o); return tuck(q, done[key], normals(done[key], m.F))
        from scipy.spatial import cKDTree
        hemmed = np.clip(cKDTree(P0[np.unique(m.rim())]).query(P0)[0] / .06, 0, 1)[q.src] # how far from an edge, for hems and seams
        a, l = q.A['arm'], q.A['leg']; side = P0[q.src, 2] > 0; s.parts.append(Part(name, mat, f, fit, uv=np.stack([0 * hemmed, hemmed], 1), limb=np.where(a > .02, np.where(side, 3, 4), np.where(l > .02, 6 if mat == SHIRT else np.where(side, 1, 2), 0)), w=np.where(a > .02, a, l))); s.parts[-1].key = key; return P0
    def add(s, *ps): s.parts += [p for q in ps for p in (q if isinstance(q, list) else [q])]
    def less(s, n, *names): # thin out parts already added
        for p in s.parts:
            if p.name in names and p.mat != EYE and len(p.F) > n: P = p.fit(s.V0, s.done0()); p.F = simplify(P, p.F, n)
    def done0(s): return {'skin': s.V0, **{k: v[0] for k, v in s.refs.items()}}
    def hairdo(s, name, style, n, width, steps, segs, seed=5, where=None, thin=None, extra=None, turn=.5, fat=.22, capoff=.004, capn=9999):
        rng = np.random.default_rng(seed); r = s.H.roots(n, rng, where); ln = hr.grow(s.H, r, style, rng, steps); pick = np.linspace(0, steps, segs + 1).round().astype(int); rb = [hr.ribbons(s.H, ln[:, pick], np.full(n, width), rng, fat, turn)]
        if extra: rb.append(hr.ribbons(s.H, extra(rng), np.full(extra.n, extra.width), rng, fat, 2.))
        P, F, N, uv, rnd = hr.join(*rb); s.parts.append(Part(name, HAIR, F, pt.ride(P, s.V0, s.upix if P[:, 1].min() < 1.48 else s.headix, 10, .012), uv=uv, rnd=rnd, limb=0, w=0., normal=N))
        P, F, N, uv, rnd = hr.cap(s.H, capoff, thin); F = simplify(P, F, capn) if capn < len(F) else F; s.parts.append(Part(name, SCALP, F, pt.ride(P, s.V0, s.scalpix, 6), uv=np.clip(uv, 0, 1), rnd=rnd, limb=0, w=0.))
    def head(s, n, neck, extra=.035, low=1.345, bare=False): # the face matters most. bare: shoulders too
        ys, V = s.ys(), s.V0; c = V[s.F].mean(1); ex = np.where(c[:, 0] < neck[0] + .01, .002, extra); inn = (np.hypot((c[:, 0] - neck[0]) / (neck[1] + ex), c[:, 2] / (neck[2] + ex)) < 1) & ((c[:, 0] > neck[0] - .01) | (c[:, 1] > 1.42)); k = (ys > low).all(1) & (bare | (s.arm[s.F] < .4).all(1) & (inn | (c[:, 1] > 1.47))); ao = shade(V, s.H.N, [(V, s.F)], 40, .06, .004); k &= ~((ao[s.F] < .10).all(1) & (c[:, 1] > 1.54) & (c[:, 1] < 1.625) & (np.abs(c[:, 2]) < .04)); s.ao_skin = ao
        def care(P): d = np.minimum(np.hypot(np.abs(P[:, 2]) - .031, (P[:, 1] - 1.645) * 1.3), np.hypot(P[:, 2], P[:, 1] - 1.595)); return 1 + 14 * np.exp(-(d / .030) ** 2) * (P[:, 0] > .06) + 2 * (np.abs(P[:, 2]) > .073)
        s.bare('body', k, n, care=care)
    def limbs(s, hands, fore, calf, foot, glove=False):
        ys, a, l = s.ys(), s.arm[s.F], s.leg[s.F]
        if hands: s.bare('body', (a > .6).all(1) & (ys < .90).all(1), hands)
        if fore: s.bare('forearm', (a > .6).all(1) & (ys > .865).all(1) & (ys < 1.275).all(1), fore)
        if calf: s.bare('calf', (l > .6).all(1) & (ys > .085).all(1) & (ys < .60).all(1), calf)
        if foot: s.bare('foot', (l > .6).all(1) & (ys < .115).all(1), foot)
    def shoes(s, name='shoes'): (u, uf), (o, of) = pt.sneaker(); s.pair(name, SHOE, u, uf); s.pair(name, SOLE, o, of)
    def pair(s, name, mat, P, F): Q, G = pt._feet(P, F); s.parts.append(Part(name, mat, G, lambda V, done: Q, limb=np.where(Q[:, 2] > 0, 1, 2), w=1.))
    def slides(s): foot = s.skin[(s.V0[s.skin, 1] < .13) & (s.V0[s.skin, 2] > 0)]; (u, uf), (o, of) = pt.slide(s.V0, foot); s.pair('slides', SHOE, u, uf); s.pair('slides', SOLE, o, of)
    def eyes(s, lash=True): s.parts.append(pt.eyes(s.B, s.V0)); lash and s.parts.append(pt.lashes(s.B, s.V0, s.headix)); s.parts[-1].name = 'body'; s.parts[-2 if lash else -1].name = 'body'
    def specs(s, **k): e = np.unique(s.B.faces('helper-r-eye')); s.add(pt.glasses(s.V0, (s.scalpix, e), **k))
    def pack(s, parts=PARTS):
        """everything, fitted to each person: canonical shape, triangles, how it moves, and each person's difference"""
        t = time.time(); D0 = {'skin': s.V0}; Ps = [p.fit(s.V0, D0) for p in s.parts]; Ds = []
        for V in s.V: d = {'skin': V}; Ds.append([p.fit(V, d) for p in s.parts])
        body = [(s.V0, s.F)]; still = [(s.V0, s.F[~((s.arm[s.F] > .5) & (s.V0[s.F][:, :, 1] < 1.24)).any(1)])]; out = {k: [] for k in ('P', 'N', 'I', 'X', 'F')}; idn = [[] for _ in s.V]; rows = {m: [[], []] for m in s.moves}; k = 0; from scipy.spatial import cKDTree
        near = cKDTree(s.V0[s.skin]); wear = [(P, p.F) for p, P in zip(s.parts, Ps) if p.name in ('tee', 'legs', 'long', 'skirt', 'longskirt', 'shorts')]
        for i, (p, P) in enumerate(zip(s.parts, Ps)):
            u, inv = np.unique(p.F, return_inverse=True); F = inv.reshape(-1, 3); n = len(u); N = p.normal[u] if p.normal is not None else normals(P, p.F)[u]; q = s.skin[near.query(P[u])[1]]
            if p.limb is None: a, l = s.arm[q], s.leg[q]; side = P[u, 2] > 0; none = p.follow is not None; limb = np.where(a > .02, np.where(side, 3, 4), np.where(l > .02, np.where(side, 1, 2), 0)) * (not none); w = np.where(a > .02, a, l) * (not none)
            else: limb = np.broadcast_to(p.limb, (len(P),))[u]; w = np.broadcast_to(p.w, (len(P),))[u]
            solids = (body if p.mat in (SKIN, GLOVE) else still) + ([(P, p.F)] if p.mat in (SHIRT, PANTS, HAIR, SHOE) and p.follow != 'skirt' else []); # thin things would only shade themselves
            ao = shade(P[u], N, solids, 40) if p.mat != EYE else np.ones(n); ao = np.maximum(ao, .62) if p.mat == WHITE else ao
            if p.mat == SKIN and p.name == 'body': ao = ao * .5 + shade(P[u], N, body, 40, .06, .004) * .5
            uv = p.uv[u] if p.uv is not None else np.zeros((n, 2)); rnd = p.rnd[u] if p.rnd is not None else np.zeros(n)
            out['P'].append(P[u]); out['N'].append(N); out['I'].append(np.stack([limb, np.full(n, p.mat), np.full(n, parts.index(p.name)), np.clip(w, 0, 1) * 255], 1)); out['X'].append(np.stack([uv[:, 0] * 255, uv[:, 1] * 255, ao * 255, rnd * 255], 1)); out['F'].append(F + k)
            for j in range(len(s.V)): d = Ds[j][i]; nn = p.normal[u] if p.normal is not None else normals(d, p.F)[u]; idn[j].append((d[u] - P[u], nn))
            if hasattr(p, 'src') or p.mat in (FRAME, GLOVE):
                src = p.src[u] if hasattr(p, 'src') else q
                for m, mv in s.moves.items():
                    if m == 'fist' and p.mat == FRAME: continue
                    d = mv[src]; h = np.linalg.norm(d, axis=1) > 2e-4; rows[m][0].append(np.where(h)[0] + k); rows[m][1].append(d[h])
            k += n
        P, N, I, X, F = (np.concatenate(out[q]) for q in 'PNIXF'); assert k < 65536
        N[np.linalg.norm(N, axis=1) < .5] = (0, 1, 0)
        octa = lambda n: (lambda v: np.where(v[:, 2:3] < 0, (1 - np.abs(v[:, 1::-1])) * np.where(v[:, :2] >= 0, 1, -1), v[:, :2]))(np.where(np.abs(n).sum(1, keepdims=True) < .5, [[0, 1., 0]], n) / np.maximum(np.abs(n).sum(1, keepdims=True), .5))
        def texel(d, n): o = np.clip(np.round(octa(n) * 127) + 128, 0, 255).astype(int); return np.concatenate([np.clip(np.round(d / .25 * 32767), -32767, 32767), (o[:, 0] * 256 + o[:, 1] - 32768)[:, None]], 1).astype('<i2')
        ident = np.stack([texel(np.concatenate([a for a, _ in q]), np.concatenate([b for _, b in q])) for q in idn]); worst = max(np.abs(np.concatenate([a for a, _ in q])).max() for q in idn)
        arr = dict(pos=np.round(P / 2 * 32767).astype('<i2'), nrm=np.round(np.concatenate([N, 0 * N[:, :1]], 1) * 127).astype('i1'), info=np.clip(np.round(I), 0, 255).astype('u1'), aux=np.clip(np.round(X), 0, 255).astype('u1'), idx=F.astype('<u2'), ident=ident)
        q = s.skin[(np.abs(s.V0[s.skin, 2]) < .006) & (s.V0[s.skin, 0] > .07) & (s.V0[s.skin, 1] > 1.54) & (s.V0[s.skin, 1] < 1.62)]; mv = -s.moves['talk'][q, 1]; y = s.V0[q, 1]; low = mv > mv.max() * .45; e = s.V0[np.unique(s.B.faces('helper-r-eye'))]; arr['face'] = np.array([(y[low].max() + y[~low & (y > y[low].max())].min()) / 2, (e[:, 1].min() + e[:, 1].max()) / 2, (e[:, 2].min() + e[:, 2].max()) / 2], '<f4'); print('   mouth, eyes:', arr['face'].round(4), flush=True) # where the face is painted
        for m, (ix, d) in rows.items():
            if ix: arr[m + 'I'] = np.concatenate(ix).astype('<u2'); arr[m + 'D'] = np.round(np.concatenate(d) / .25 * 32767).astype('<i2')
        print(f'   {len(P)} points, {len(F)} triangles, {len(s.V)} people, furthest from the average {worst:.3f} m, {time.time() - t:.0f} s', {parts[int(i)]: int((I[F[:, 0], 2] == i).sum()) for i in np.unique(I[:, 2])}, flush=True); return arr

def everyday(B, people, women, far):
    W = Wardrobe(B, people); T = W.T; neck = NECK_W if women else NECK_M; tee, long, legs = (TEE_W, LONG_W, LEGS_W) if women else (TEE_M, LONG_M, LEGS_M); k = (lambda a, b: b if far else a)
    W.head(k(3000, 430), neck); W.eyes(not far); W.limbs(k(1500, 200), k(420, 90), k(420, 90), k(900, 130))
    W.garment('tee', T.cut(neck, tee['hem'], tee['sleeve']), wear_top, tee, k(1700, 240), SHIRT); W.garment('long', T.cut(neck, long['hem'], long['sleeve']), wear_top, long, k(2300, 330), SHIRT); W.garment('legs', T.legs(tee['hem'] + .045, .10), wear_legs, dict(legs, top=tee['hem']), k(1800, 250), PANTS); W.garment('shorts', T.legs(tee['hem'] + .045, .515), wear_legs, dict(SHORTS, top=tee['hem']), k(800, 130), PANTS)
    W.add(pt.collar(W.refs, ('tee', 'long'), neck, W.V0, W.skin)); W.shoes(); W.slides(); W.specs(); W.add(pt.backpack(W.refs), pt.sling(W.refs), pt.lanyard(W.refs, neck), pt.phone())
    c = k(9999, 90)
    if women:
        W.hairdo('hairA', hr.long, k(120, 34), k(.030, .058), 9, k(6, 3), capn=c); W.hairdo('hairB', hr.bob, k(125, 34), k(.028, .055), 8, k(5, 3), capn=c)
        ex = lambda rng: hr.tail(W.H, rng, ex.n)[:, ::k(1, 3)]; ex.n, ex.width = k(24, 7), k(.024, .045); W.hairdo('hairC', hr.tied, k(90, 26), k(.026, .050), 6, k(3, 2), extra=ex, capn=c)
        W.add(pt.skirt('skirt', PANTS, T, .50, .20, .945, nt=k(44, 16), ny=k(11, 5), top=tee['hem']), pt.skirt('longskirt', PANTS, T, .13, .12, .945, nt=k(44, 16), ny=k(13, 5), top=tee['hem']), pt.scarf(T, W.V0, W.H, W.upix)); W.less(k(1500, 260), 'scarf')
    else:
        W.hairdo('hairA', hr.crop, k(290, 56), k(.0135, .032), 4, k(3, 2), capn=c); W.hairdo('hairB', hr.sidepart, k(210, 46), k(.017, .040), 6, k(4, 2), capn=c)
        W.hairdo('hairC', hr.crop, k(130, 28), k(.0135, .034), 3, k(2, 1), where=lambda x, y, z: y < 1.668, thin=lambda x, y, z: sm(1.672, 1.700, y), capn=c); W.add(pt.cap(W.H, W.V0, W.scalpix))
    if far: W.less(60, 'collar', 'pack', 'bag', 'card', 'glasses', 'slides'); W.less(110, 'shoes', 'cap'); W.less(30, 'phone')
    return W.pack()

def onto(W, name, P, F, off, mat, part='body', ref='tee'): # something flat lying on a garment
    g = pt.stuck(P, ref, W.refs[ref], off); W.add(Part(part, mat, F if ref == 'legs' else pt.facing(P, F), g, follow=None if ref == 'legs' else 'torso'))
def curve(pts, n): pts = np.array(pts, float); t = np.linspace(0, len(pts) - 1, n); from scipy.interpolate import PchipInterpolator; return PchipInterpolator(np.arange(len(pts)), pts)(t)
def puff(W, P, h): # a pocket: its edges on the cloth, its middle standing off
    def fit(V, done): S = pt.cloth_at(done, W.refs, ['legs']); q, n, _ = pt.lay(P, S, .0005, .010); n = n.reshape(11, 9, 3).mean(1, keepdims=True).repeat(9, 1).reshape(-1, 3); return q + n / np.linalg.norm(n, axis=1, keepdims=True) * h[:, None]
    return fit
def pockets(W): # cargo pockets on the thighs
    for s in (1, -1):
        a, b = np.linspace(-1, 1, 9), np.linspace(-1, 1, 11); A, Y = np.meshgrid(a, b); edge = np.minimum(1, 6 * np.minimum(1 - np.abs(A), 1 - np.abs(Y))); flap = sm(.44, .52, Y); th = A * .62; P = np.stack([np.sin(th) * .115 + .004, .600 + Y * .085, s * (.095 + np.cos(th) * .115)], -1).reshape(-1, 3); F = pt.grid(9, 11, False); F = F if s > 0 else F[:, [1, 0, 2]]; n = np.cross(P[F[0, 1]] - P[F[0, 0]], P[F[0, 2]] - P[F[0, 0]]); F = F if n[2] * s > 0 else F[:, [1, 0, 2]]; W.add(Part('pocket', PANTS, F, puff(W, P, (.009 * edge + .005 * flap * (edge > .5)).reshape(-1)), limb=1 if s > 0 else 2, w=1.))
HERO = dict(old=.0, race={A: .92, C: .08})
CHENG_M = dict(HERO, female=0, muscle=-.05, weight=-.30, more={'head/head-oval': .7, 'head/head-fat-decr': .25, 'chin/chin-width-decr': .25})
CHENG_F = dict(HERO, female=1, muscle=-.15, weight=-.28, more={'head/head-oval': .8, 'head/head-fat-decr': .15})
CARGO = dict(ease=lambda y: .018 + .014 * sm(.7, .1, y), fall=.02, cuff_y=.10, drop=.062, folds=1.35)
def cheng_m(B):
    W = Wardrobe(B, [CHENG_M]); T = W.T; neck = (-.022, .080, .084, 1.33); o = dict(TEE_M, ease=lambda y: .022 + .012 * sm(1.25, .9, y), fall=.04, sleeve_ease=lambda y: .018 + .018 * sm(1.34, 1.16, y), sleeve_fall=.0, hem=.835, sleeve=1.125, folds=1.25)
    W.head(5200, neck); W.eyes(); W.limbs(2600, 700, 0, 0); W.garment('tee', T.cut(neck, o['hem'], o['sleeve']), wear_top, o, 4200, SHIRT); W.garment('legs', T.legs(.885, .10), wear_legs, dict(CARGO, top=o['hem']), 3600, PANTS); pockets(W); W.shoes(); W.specs()
    ys = W.ys(); W.bare('body', (W.arm[W.F] > .6).all(1) & (ys < .885).all(1) & (ys > .722).all(1), 1500, GLOVE, .0017)
    W.hairdo('hairA', hr.shag(1., 1.), 250, .021, 8, 6, seed=9, turn=.9)
    n = 150; W.add(pt.strap('body', WHITE, W.refs, ['tee'], curve([[-.09, 1.462, -.01], [-.05, 1.472, .070], [.02, 1.436, .078], [.068, 1.36, .060], [.105, 1.27, .028], [.115, 1.225, 0], [.105, 1.27, -.028], [.068, 1.36, -.060], [.02, 1.436, -.078], [-.05, 1.472, -.070], [-.09, 1.462, .01]], 90), .0026 + .0022 * (np.arange(n) % 2), .0022, n, 1))
    for p in W.parts: p.name = 'body'
    return W.pack()
def cheng_f(B):
    W = Wardrobe(B, [CHENG_F]); T = W.T; tt = T.T; P0 = T.P0; a = tt.A['arm']; o = dict(ease=lambda y: .010 + .004 * sm(1.2, 1.1, y), fall=.30, sleeve_ease=lambda y: .012 + .030 * np.exp(-((y - 1.265) / .035) ** 2), sleeve_fall=.0, hem=1.10, sleeve=1.205, folds=.4, raw=True)
    W.head(6200, NECK_W, low=1.285, bare=True); W.eyes(); W.limbs(2600, 700, 0, 0); ys = W.ys(); W.bare('body', (ys > .95).all(1) & (ys < 1.14).all(1) & (W.arm[W.F] < .3).all(1), 700)
    y = P0[:, 1]; m = tt.clip(np.minimum(np.where(a > .5, y - o['sleeve'], y - o['hem']), 1.338 - .012 * sm(.04, .0, np.abs(P0[:, 2])) * (P0[:, 0] > 0) - y)); m0 = m.at(T.V0); from scipy.spatial import cKDTree; e = cKDTree(m0[np.unique(m.rim())]).query(m0)[0]; ph = np.where(m.A['arm'] > .5, np.arctan2(np.abs(m0[:, 2]) - .18, m0[:, 0]) * 11, np.arctan2(m0[:, 2], m0[:, 0]) * 24)
    def ruche(m, V, T, o): P = wear_top(m, V, T, o); N = normals(P, m.F); fr = sm(.024, .0, e); r = .0030 * np.sin(m0[:, 1] * 2 * np.pi / .026) * (1 - fr) + .0022 * np.sin(ph * 2.7 + 3 * noise(m0[:, 1] * 30, 1)) * (1 - fr) + fr * (.010 + .0075 * np.sin(ph)); return P + N * r[:, None] * [1, .35, 1]
    W.garment('tee', m, ruche, o, 5200, SHIRT); W.garment('legs', T.legs(1.0, .10), wear_legs, CARGO, 3600, PANTS); pockets(W); W.shoes(); W.specs(dark=True, big=1.22)
    W.hairdo('hairA', hr.shag(1.35, 1.0), 260, .021, 8, 6, seed=4, turn=.8)
    for s in (1, -1): W.add(pt.strap('body', WHITE, W.refs, ['skin'], curve([[.088, 1.318, s * .080], [.060, 1.385, s * .090], [.0, 1.432, s * .098], [-.055, 1.41, s * .092], [-.10, 1.325, s * .080]], 40), .0075, .0022, 40, 1))
    W.add(pt.strap('body', FRAME, W.refs, ['skin'], curve([[-.085, 1.462, 0], [-.05, 1.468, .055], [.02, 1.430, .064], [.066, 1.378, .036], [.084, 1.340, .008], [.084, 1.336, 0], [.084, 1.340, -.008], [.066, 1.378, -.036], [.02, 1.430, -.064], [-.05, 1.468, -.055], [-.085, 1.462, 0]], 80), .0032, .0018, 80, 1)); D = W.done0()
    def ball(c, h, mat, ref, off, limb=0): P, F = pt.box(c, h, 1., 10); g = pt.stuck(np.array([c], float), ref, W.refs[ref], off); W.add(Part('body', mat, F, lambda V, done: P + (g(V, done) - np.array([c]) if ref else 0), limb=limb, w=float(limb > 0)))
    for z in (-.062, -.028, .028, .062): P, F = pt.box([0, 0, 0], [.013, .013, .013], 1., 14); P = P * (1 + .28 * np.sin(P @ np.array([[900.], [700.], [800.]]))); g = pt.stuck(np.array([[.115, 1.322, z]]), 'tee', W.refs['tee'], .012); W.add(Part('body', WHITE, F, (lambda P, g: lambda V, done: P + g(V, done))(P, g), limb=0, w=0.))
    ball([.112, 1.300, 0], [.004, .013, .009], FRAME, 'tee', .016)
    a = np.arange(20) / 20 * 6.2832; wr = W.V0[W.skin]; wr = wr[(np.abs(wr[:, 1] - .872) < .012) & (wr[:, 2] < 0) & (W.arm[W.skin] > .6)]; c = wr.mean(0); ring = np.stack([c[0] + np.cos(a) * (np.ptp(wr[:, 0]) / 2 + .003), np.full(20, .872), c[2] + np.sin(a) * (np.ptp(wr[:, 2]) / 2 + .003)], 1); P, F = pt.tube(ring, .0042, 5, True); W.add(Part('body', FRAME, F, lambda V, done: P, limb=4, w=1.)); G, H = pt.box([c[0], .872, c[2] - np.ptp(wr[:, 2]) / 2 - .005], [.015, .015, .004], .5, 10); W.add(Part('body', FRAME, H, lambda V, done: G, limb=4, w=1.))
    for s in (1, -1): h = np.stack([.012 + np.cos(a) * .013, 1.592 + np.sin(a) * .013, np.full(20, s * .079)], 1); P2, F2 = pt.tube(h, .0012, 4, True); W.add(Part('body', WHITE, F2, pt.ride(P2, W.V0, W.scalpix), limb=0, w=0.))
    for p in W.parts: p.name = 'body'
    return W.pack()
def maid(B): # the maid cafe's staff
    L = [dict(female=0, race={'asian': 1}, old=.10, muscle=-.25, weight=-.35, more={'head/head-oval': .7, 'head/head-fat-decr': .2}), dict(female=0, race={'asian': .7, 'caucasian': .3}, old=.12, muscle=-.1, weight=-.2, more={'head/head-oval': .5}), dict(female=0, race={'asian': .7, 'african': .3}, old=.12, muscle=-.2, weight=-.25, more={'head/head-round': .3})]
    W = Wardrobe(B, L); T = W.T; neck = (-.022, .074, .076, 1.33); o = dict(TEE_W, ease=lambda y: .009, fall=.5, sleeve_ease=lambda y: .012 + .026 * np.exp(-((y - 1.30) / .045) ** 2), sleeve_fall=.0, hem=.955, sleeve=1.225, folds=.5); W.head(3000, neck); W.eyes(); W.limbs(1500, 420, 0, 0); W.garment('tee', T.cut(neck, o['hem'], o['sleeve']), wear_top, o, 1700, SHIRT); ys = W.ys(); W.bare('body', (W.leg[W.F] > .5).all(1) & (ys > .06).all(1) & (ys < .66).all(1), 900, PANTS, .0015); W.shoes()
    W.add(pt.skirt('body', SHIRT, T, .53, .44, .985, .013, 56, 12, 11), pt.skirt('body', WHITE, T, .508, .385, .70, .004, 56, 5, 11)); n, m = 21, 9; th = np.linspace(-.80, .80, n); base = pt.skirt('body', SHIRT, T, .60, .44, .985, .013, 56, 12, 11)
    def apron(V, done): Q = base.fit(V, done)[:56 * 12].reshape(12, 56, 3); from scipy.ndimage import map_coordinates as mc; A, Y = np.meshgrid((th + np.pi) / (2 * np.pi) * 56, np.linspace(0, 11, m)); P = np.stack([mc(Q[..., k], [Y, A], order=1) for k in range(3)], -1); P += P * [1, 0, 1] / np.linalg.norm(P * [1, 0, 1], axis=-1, keepdims=True) * .009; return P.reshape(-1, 3)
    F = pt.grid(n, m, False); q = apron(W.V0, W.done0()); W.add(Part('body', WHITE, pt.facing(q, F), apron, limb=6, w=sm(.97, .80, q[:, 1]), follow='skirt'))
    A, Y = np.meshgrid(np.linspace(-1, 1, 9), np.linspace(0, 1, 9)); P = np.stack([.10 + 0 * A, .985 + Y * .285, A * (.055 + .025 * Y)], -1).reshape(-1, 3); onto(W, 'bib', P, pt.grid(9, 9, False), .010, WHITE); W.add(pt.collar(W.refs, ('tee',), neck, W.V0, W.skin, spread=.10, tall=.016, flap=.044, mat=WHITE, point=.10, flat=True))
    a = np.linspace(0, 2 * np.pi, 41); q = np.stack([np.cos(a) * .125, np.full(41, .985), np.sin(a) * .155], 1); b, f = pt.band(q, .030, q * [1, 0, 1], 2); onto(W, 'sash', b, f, .014, WHITE)
    for s in (1, -1): b, f = pt.box([-.165, 1.0, s * .058], [.022, .034, .052], .8, 10); g, h = pt.box([-.170, .90, s * .032], [.008, .080, .020], .6, 8); W.add(Part('body', WHITE, f, (lambda b: lambda V, d: b)(b), limb=0, w=0.), Part('body', WHITE, h, (lambda g: lambda V, d: g)(g), limb=0, w=0.))
    t = np.linspace(-1.15, 1.15, 33); R = [np.stack([.030 + k * .5 + 0 * t, hr.C[1] + np.cos(t) * (.122 + k + z), np.sin(t) * (.101 + k + z)], 1) for k, z in ((0, 0), (.010, .002 * np.sin(np.arange(33) * 2.1)), (.026, .006 * np.sin(np.arange(33) * 2.1)))]; P = np.concatenate(R); F = pt.grid(33, 3, False); W.add(Part('body', WHITE, pt.facing(P, F, (.02, 1.6, 0)), pt.ride(P, W.V0, W.scalpix), limb=0, w=0.)); W.hairdo('hairA', hr.bob, 125, .028, 8, 5)
    for p in W.parts: p.name = 'body'
    return W.pack()
def gown(B): # singers on the stages
    W = Wardrobe(B, [WOMEN[0], WOMEN[2], WOMEN[3]]); T = W.T; neck = (-.018, .094, .108, 1.31); o = dict(TEE_W, ease=lambda y: .007, fall=.6, sleeve_ease=lambda y: .009, hem=.93, sleeve=1.275, folds=.35); W.head(3200, neck, .03, 1.31); W.eyes(); W.limbs(1500, 0, 0, 0); ys = W.ys(); W.bare('body', (W.arm[W.F] > .6).all(1) & (ys > .865).all(1) & (ys < 1.33).all(1), 600); W.garment('tee', T.cut(neck, o['hem'], o['sleeve']), wear_top, o, 1700, SHIRT); W.shoes(); W.add(pt.skirt('body', SHIRT, T, .045, .17, 1.0, .010, 52, 15, 8))
    for p in W.parts: p.name = 'body'
    W.hairdo('hairA', hr.long, 120, .030, 9, 6); W.hairdo('hairB', hr.bob, 125, .028, 8, 5); ex = lambda rng: hr.tail(W.H, rng, ex.n); ex.n, ex.width = 24, .024; W.hairdo('hairC', hr.tied, 90, .026, 6, 3, extra=ex); return W.pack()

SETS = {
    'men': lambda B: everyday(B, MEN, 0, 0), 'menFar': lambda B: everyday(B, MEN, 0, 1), 'women': lambda B: everyday(B, WOMEN, 1, 0), 'womenFar': lambda B: everyday(B, WOMEN, 1, 1),
    'chengM': cheng_m, 'chengF': cheng_f, 'maid': maid, 'gown': gown,
}
def job(a): name, root, cache = a; B = pickle.load(open(cache, 'rb')); t = time.time(); r = SETS[name](B); print(name, round(time.time() - t), 's', flush=True); return name, r
def packed(a): # 16-bit numbers as steps from the last one, value by value, low bytes before high: gzip likes that
    q = np.moveaxis(a.reshape(a.shape if a.ndim > 1 else (-1, 1)), -1, 0).astype('<i2').reshape(-1); return np.diff(q, prepend=np.zeros(1, '<i2')).astype('<i2').view('u1').reshape(-1, 2).T.tobytes()
def write(path, sets):
    head, blob = {}, b''
    for n, arr in sets.items():
        head[n] = {}
        for k, a in arr.items():
            if k == 'nrm': continue # everyone's own are in ident
            if k == 'ident': a = a.copy(); a[..., :3] = np.round(a[..., :3] / 8) * 8 # to .06 mm
            blob += b'\0' * (-len(blob) % 4); head[n][k] = [a.dtype.str[1:], len(blob), list(a.shape)]; blob += packed(a) if a.dtype.str[1:] in ('i2', 'u2') else a.tobytes()
    h = json.dumps(dict(src='MakeHuman base mesh and targets, CC0; clothes and hair by Lion City', parts=PARTS, sets=head), separators=(',', ':')).encode(); h += b' ' * (-(len(h) + 4) % 4); z = gzip.compress(struct.pack('<I', len(h)) + h + blob, 9, mtime=0); open(path, 'wb').write(z); print(path, round(len(z) / 1e6, 2), 'MB')
if __name__ == '__main__':
    root, out = sys.argv[1:3]; want = sys.argv[3:] or list(SETS); cache = os.path.join(root, 'base.pkl')
    if not os.path.exists(cache): pickle.dump(Base(root), open(cache, 'wb'))
    from multiprocessing import Pool
    keep = os.path.join(root, 'sets.pkl'); old = pickle.load(open(keep, 'rb')) if os.path.exists(keep) and sys.argv[3:] else {}
    with Pool(min(8, os.cpu_count() - 4, len(want))) as pool: old.update(dict(pool.imap_unordered(job, [(n, root, cache) for n in want])))
    pickle.dump(old, open(keep, 'wb')); write(out, {n: old[n] for n in SETS if n in old})
