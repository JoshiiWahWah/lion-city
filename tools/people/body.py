"""The human body: MakeHuman's CC0 base mesh, shaped into different people and stood in the game's rest pose.

Out of here everything is in the game's frame: metres, x forward, y up, z to the person's right, feet on y = 0, arms hanging.
"""
import json, os
import numpy as np

# where the vertex shader in 3d/js/human.js puts the joints
HIP, KNEE, ANKLE, SHOULDER, ELBOW, PALM = .92, .50, .085, 1.40, 1.12, .77
TOP, SOLE, SHZ, PALMZ = 1.745, .022, .166, .226
HEAD = (.006, 1.645) # the middle of the skull

class Base:
    def __init__(s, root):
        s.D = os.path.join(root, 'makehuman', 'data'); V, F, G, g = [], [], [], None
        for l in open(os.path.join(s.D, '3dobjs', 'base.obj'), encoding='utf-8'):
            t = l.split()
            if not t: continue
            if t[0] == 'v': V.append([float(a) for a in t[1:4]])
            elif t[0] == 'g': g = t[1]
            elif t[0] == 'f': F.append([int(a.split('/')[0]) - 1 for a in t[1:]]); G.append(g)
        s.V, s.F, s.G = np.array(V), np.array(F), np.array(G); s.T = {}
        sk = json.load(open(os.path.join(s.D, 'rigs', 'default.mhskel'), encoding='utf-8')); s.bones, s.joints = sk['bones'], sk['joints']
        w = json.load(open(os.path.join(s.D, 'rigs', 'default_weights.mhw'), encoding='utf-8'))['weights']; s.names = list(s.bones); s.W = np.zeros((len(s.V), len(s.names)))
        for b, l in w.items():
            a = np.array(l); s.W[a[:, 0].astype(int), s.names.index(b)] = a[:, 1]
        z = s.W.sum(1); bare = np.where(z < 1e-6)[0]; full = np.where(z > 1e-6)[0]
        from scipy.spatial import cKDTree # parts the rig doesn't mention (some helpers) follow the nearest skin
        s.W[bare] = s.W[full[cKDTree(s.V[full]).query(s.V[bare])[1]]]; s.W /= s.W.sum(1, keepdims=True)
        s.order = []; done = set()
        while len(s.order) < len(s.names):
            for b in s.names:
                p = s.bones[b]['parent']
                if b not in done and (p is None or p in done): s.order.append(b); done.add(b)
    def target(s, name):
        if name not in s.T:
            a = np.array([[float(q) for q in l.split()] for l in open(os.path.join(s.D, 'targets', *name.split('/')) + '.target', encoding='utf-8') if l.strip() and l[0] != '#']).reshape(-1, 4)
            d = np.zeros_like(s.V); d[a[:, 0].astype(int)] = a[:, 1:]; s.T[name] = d
        return s.T[name]
    def faces(s, *groups): return s.F[np.isin(s.G, groups)]

def shape(B, p):
    """p: female, old (0 young, 1 old), race {asian, caucasian, african}, muscle and weight (-1 to 1), more {target: amount}"""
    V = B.V.copy(); g = 'female' if p['female'] else 'male'; race = p['race']; tot = sum(race.values())
    mix = lambda v, hi, lo: [(k, w) for k, w in (('average', 1 - abs(v)), (hi, max(0, v)), (lo, max(0, -v))) if w > 0]
    for age, a in (('young', 1 - p.get('old', 0)), ('old', p.get('old', 0))):
        if a <= 0: continue
        for r, w in race.items(): V += B.target(f'macrodetails/{r}-{g}-{age}') * (w / tot * a)
        for m, wm in mix(p.get('muscle', 0), 'max', 'min'):
            for k, wk in mix(p.get('weight', 0), 'max', 'min'): V += B.target(f'macrodetails/universal-{g}-{age}-{m}muscle-{k}weight') * (a * wm * wk)
    for t, w in p.get('more', {}).items(): V += B.target(t) * w
    return V

def expression(B, p, units):
    d = np.zeros_like(B.V); tot = sum(p['race'].values())
    for u, k in units.items():
        for r, w in p['race'].items(): d += B.target(f'expression/units/{r}/{u}') * (w / tot * k)
    return d

unit = lambda v: v / np.linalg.norm(v)
def rot(axis, a): # about an axis, radians
    x, y, z = unit(np.asarray(axis, float)); c, s = np.cos(a), np.sin(a); K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + s * K + (1 - c) * K @ K
def frame(a, b): # a, and b made square to it
    a = unit(a); c = unit(np.cross(a, b)); return np.stack([a, np.cross(c, a), c], 1)
def twist(R, axis, k): # a k-th of the turn R makes about axis, in front of the part that only swings
    from scipy.spatial.transform import Rotation as Q
    r = Q.from_matrix(R); q = r.as_quat(); d = np.dot(q[:3], unit(axis)) * unit(axis); n = np.array([*d, q[3]]); n /= np.linalg.norm(n)
    t = Q.from_quat(n); swing = r * t.inv(); return (swing * Q.from_rotvec(t.as_rotvec() * k)).as_matrix()

RELAX = {1: (8, 6, 6), 2: (10, 16, 10), 3: (14, 20, 14), 4: (17, 23, 16), 5: (18, 26, 18)} # finger bends, degrees per joint
FIST = {1: (22, 38, 42), 2: (66, 88, 48), 3: (70, 92, 52), 4: (74, 94, 54), 5: (76, 94, 54)}

def stand(B, V, curl=RELAX, splay=0.):
    """the shape V in the rest pose, in the game's frame; also each vertex's share of a limb"""
    J = lambda n: V[B.joints[n]].mean(0); head = lambda b: J(B.bones[b]['head']); tail = lambda b: J(B.bones[b]['tail'])
    W = {} # how each bone has turned, in the world
    for s in 'LR':
        o = 1. if s == 'L' else -1.; sh, el, wr = head(f'upperarm01.{s}'), head(f'lowerarm01.{s}'), head(f'wrist.{s}'); up, fo = el - sh, wr - el
        a = np.radians(5.5 + splay); down, fdown = np.array([o * np.sin(a), -np.cos(a), 0]), np.array([o * np.sin(np.radians(3. + splay)), -1, 0.])
        hinge = np.cross(up, fo); thinge = np.cross(down, [0, 0, 1.])
        Ru = frame(down, thinge) @ frame(up, hinge).T; Rf = frame(fdown, thinge) @ frame(fo, hinge).T
        i, p, m = head(f'finger2-1.{s}'), head(f'finger5-1.{s}'), head(f'finger3-1.{s}'); hd, ac = m - wr, i - p; q = np.radians(24)
        Rh = frame(unit(np.array([o * .02, -1, .03])), np.array([-o * np.sin(q), 0, np.cos(q)])) @ frame(hd, ac).T
        rel = Rh @ Rf.T; ax = fdown
        from scipy.spatial.transform import Rotation as Q
        full = Q.from_matrix(Ru); W[f'shoulder01.{s}'] = Q.from_rotvec(full.as_rotvec() * .42).as_matrix(); W[f'clavicle.{s}'] = rot([0, 0, 1], -o * np.radians(3))
        W[f'upperarm01.{s}'] = twist(Ru, up, .5); W[f'upperarm02.{s}'] = Ru; W[f'lowerarm01.{s}'] = Q.from_rotvec(np.asarray(unit(ax)) * _tw(rel, ax) * .3).as_matrix() @ Rf
        W[f'lowerarm02.{s}'] = Q.from_rotvec(np.asarray(unit(ax)) * _tw(rel, ax) * .75).as_matrix() @ Rf; W[f'wrist.{s}'] = Rh
        across = Rh @ unit(ac); inward = np.cross(np.array([0, -1., 0]), across); inward = inward if inward[0] * -o > 0 else -inward # the palm's way
        way = lambda f: Rh @ unit(tail(f'finger{f}-1.{s}') - head(f'finger{f}-1.{s}')); flat3 = lambda d: unit(d - inward * (d @ inward)); mid = flat3(way(3))
        for f in range(1, 6):
            t = 0.; d = flat3(way(f)); shut = rot(inward, np.arctan2(np.cross(d, mid) @ inward, d @ mid) * {1: .52, 2: .85, 3: 0, 4: .85, 5: .85}[f]) # fingers side by side, not spread
            for k in range(3):
                t += np.radians(curl[f][k]); b = f'finger{f}-{k + 1}.{s}'
                if f > 1: axis = np.cross(np.array([0, -1., 0]), inward)
                else: axis = np.cross(Rh @ unit(tail('finger1-3.' + s) - head('finger1-1.' + s)), unit(inward * .6 - across * .8)) # the thumb folds across
                W[b] = rot(axis, t) @ shut @ Rh
        hp, kn, an = head(f'upperleg01.{s}'), head(f'lowerleg01.{s}'), head(f'foot.{s}')
        flat = lambda d, tx: rot([0, 0, 1], np.arctan2(d[0], -d[1]) * -1 + tx) # straighten sideways only
        W[f'upperleg01.{s}'] = W[f'upperleg02.{s}'] = flat(kn - hp, -o * .012) ; W[f'lowerleg01.{s}'] = W[f'lowerleg02.{s}'] = flat(an - kn, -o * .012); W[f'foot.{s}'] = rot([0, 1, 0], -o * np.radians(4))
    R, t0, t1 = {}, {}, {}
    for b in B.order:
        p = B.bones[b]['parent']; R[b] = W.get(b, R[p] if p else np.eye(3)); t0[b] = head(b); t1[b] = R[p] @ (t0[b] - t0[p]) + t1[p] if p else t0[b]
    out = np.zeros_like(V)
    for i, b in enumerate(B.names):
        w = B.W[:, i]; k = w > 0; out[k] += w[k, None] * ((V[k] - t0[b]) @ R[b].T + t1[b])
    # to the game's frame, then onto its joints
    def g(P): P = np.atleast_2d(P); return np.stack([P[:, 2], P[:, 1], -P[:, 0]], 1)
    P = g(out); body = np.unique(B.faces('body')); y0, y1 = P[body, 1].min(), P[body, 1].max(); s = (TOP - SOLE) / (y1 - y0); P[:, 1] -= y0; P *= s; P[:, 1] += SOLE
    def j(b): q = g(t1[b])[0].copy(); q[1] -= y0; q *= s; q[1] += SOLE; return q
    share = lambda *bs: B.W[:, [i for i, n in enumerate(B.names) if n.split('.')[0].startswith(bs)]].sum(1)
    left = B.W[:, [i for i, n in enumerate(B.names) if n.endswith('.L')]].sum(1) > B.W[:, [i for i, n in enumerate(B.names) if n.endswith('.R')]].sum(1)
    arm = np.clip(share('upperarm', 'lowerarm', 'wrist', 'metacarpal', 'finger') + .42 * share('shoulder01'), 0, 1); leg = np.clip(share('upperleg', 'lowerleg', 'foot', 'toe'), 0, 1)
    hp, kn, an, sh, el, wr, md = [(j(b + '.R') + j(b + '.L') * [1, 1, -1]) / 2 for b in ('upperleg01', 'lowerleg01', 'foot', 'upperarm01', 'lowerarm01', 'wrist', 'finger3-1')]
    palm = wr * .35 + md * .65; y = P[:, 1]
    # the shoulder joint sits lower in the mesh once the arm hangs: use its height as posed
    by = np.interp(y, [SOLE, an[1], kn[1], hp[1], sh[1], TOP], [SOLE, ANKLE + SOLE * .5, KNEE, HIP, SHOULDER + .012, TOP]); ay = np.interp(y, [palm[1] - .3, palm[1], el[1], sh[1], sh[1] + .3], [PALM - .3 * (ELBOW - PALM) / (el[1] - palm[1]), PALM, ELBOW, SHOULDER + .012, SHOULDER + .312])
    P[:, 1] = by * (1 - arm) + ay * arm
    bx = np.interp(y, [an[1], kn[1], hp[1], sh[1]], [an[0] + .008, kn[0] + .004, hp[0], sh[0] + .004]); ax = np.interp(y, [palm[1], el[1], sh[1]], [palm[0], el[0], sh[0] + .004])
    P[:, 0] -= bx * (1 - arm) + ax * arm
    side = np.where(P[:, 2] > 0, 1., -1.); az = np.interp(y, [palm[1], el[1], sh[1]], [PALMZ + splay * .006 - palm[2], (SHZ * .45 + PALMZ * .55) + splay * .003 - el[2], SHZ - sh[2]]); P[:, 2] += side * az * arm
    q = P[np.unique(B.faces('body'))]; q = q[q[:, 1] > 1.63]; P[:, 0] -= ((q[:, 0].min() + q[:, 0].max()) / 2 - HEAD[0]) * (lambda t: t * t * (3 - 2 * t))(np.clip((P[:, 1] - 1.40) / .20, 0, 1)) # head over the shoulders, chin up
    lz = np.interp(y, [an[1], kn[1], hp[1]], [.088 - an[2], .088 - kn[2], .094 - hp[2]]); P[:, 2] += side * lz * leg * np.clip((hp[1] + .02 - y) / .25, 0, 1)
    return P, arm, leg, left, {'hip': hp, 'knee': kn, 'ankle': an, 'shoulder': sh, 'elbow': el, 'palm': palm}

def _tw(R, axis): # how far R turns about axis
    from scipy.spatial.transform import Rotation as Q
    q = Q.from_matrix(R).as_quat(); return 2 * np.arctan2(np.dot(q[:3], unit(np.asarray(axis, float))), q[3]) if q[3] >= 0 else 2 * np.arctan2(-np.dot(q[:3], unit(np.asarray(axis, float))), -q[3])

A, C, K = 'asian', 'caucasian', 'african'
MEN = [
    dict(female=0, race={A: 1}, old=.05, muscle=.05, weight=-.25, more={'head/head-oval': .5, 'head/head-scale-horiz-decr': .15}),
    dict(female=0, race={A: 1}, old=.35, muscle=-.1, weight=.30, more={'head/head-round': .6, 'head/head-fat-incr': .3}),
    dict(female=0, race={A: .60, K: .25, C: .15}, old=.10, muscle=.25, weight=.0, more={'head/head-square': .4}),
    dict(female=0, race={C: .62, K: .26, A: .12}, old=.20, muscle=.10, weight=.15, more={'head/head-oval': .5, 'nose/nose-hump-incr': .4}),
    dict(female=0, race={A: .9, C: .1}, old=.75, muscle=-.35, weight=.62, more={'head/head-round': .4, 'head/head-fat-incr': .5}),
    dict(female=0, race={A: .85, C: .15}, old=.95, muscle=-.3, weight=-.35, more={'head/head-rectangular': .3}),
    dict(female=0, race={C: 1}, old=.18, muscle=.30, weight=.05, more={'head/head-rectangular': .4}),
]
WOMEN = [
    dict(female=1, race={A: 1}, old=.0, muscle=-.1, weight=-.25, more={'head/head-oval': .6}),
    dict(female=1, race={A: 1}, old=.25, muscle=-.2, weight=.20, more={'head/head-round': .6}),
    dict(female=1, race={A: .62, K: .23, C: .15}, old=.08, muscle=-.1, weight=.05, more={'head/head-oval': .3, 'head/head-round': .3}),
    dict(female=1, race={C: .62, K: .26, A: .12}, old=.12, muscle=-.1, weight=.10, more={'head/head-oval': .6}),
    dict(female=1, race={A: .9, C: .1}, old=.75, muscle=-.35, weight=.45, more={'head/head-round': .4, 'head/head-fat-incr': .3}),
    dict(female=1, race={A: .9, C: .1}, old=.95, muscle=-.3, weight=-.20, more={}),
    dict(female=1, race={C: 1}, old=.10, muscle=0, weight=-.10, more={'head/head-oval': .4}),
]
