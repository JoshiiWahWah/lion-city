"""A small picture maker for checking meshes without the game."""
import numpy as np
from PIL import Image
def snap(meshes, eye, at, fov=30, size=(520, 780), light=(.5, .7, .4)):
    """meshes: [(P, F(tri), colour)], shaded by smooth normals"""
    W, H = size; img = np.full((H, W, 3), (.55, .62, .70)); zb = np.full((H, W), 1e9); eye, at = np.array(eye, float), np.array(at, float); f = at - eye; f /= np.linalg.norm(f); r = np.cross(f, [0, 1, 0]); r /= np.linalg.norm(r); u = np.cross(r, f); k = H / 2 / np.tan(np.radians(fov) / 2); L = np.array(light) / np.linalg.norm(light)
    for m in meshes:
        P, F, col = m[:3]; N = m[3] if len(m) > 3 else normals(P, F); q = P - eye; z = q @ f; X = np.stack([W / 2 + q @ r / z * k, H / 2 - q @ u / z * k], 1); sh = .28 + .72 * np.clip(N @ L * .5 + .5, 0, 1) ** 1.6 + .10 * np.clip(-(N @ f), 0, 1); C = np.broadcast_to(np.asarray(col, float), (len(P), 3)) * sh[:, None]
        T = X[F]; a, b, c = T[:, 0], T[:, 1], T[:, 2]; ar = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]); ok = (np.abs(ar) > 1e-9) & (z[F].min(1) > .02)
        lo = np.floor(T.min(1)).astype(int); hi = np.ceil(T.max(1)).astype(int); ok &= (hi[:, 0] >= 0) & (hi[:, 1] >= 0) & (lo[:, 0] < W) & (lo[:, 1] < H); back = ar > 0
        for i in np.where(ok)[0]:
            x0, y0, x1, y1 = max(lo[i, 0], 0), max(lo[i, 1], 0), min(hi[i, 0], W - 1), min(hi[i, 1], H - 1)
            if x1 < x0 or y1 < y0: continue
            xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5); A, B_, D = a[i], b[i], c[i]
            w1 = ((B_[0] - xs) * (D[1] - ys) - (B_[1] - ys) * (D[0] - xs)) / ar[i]; w2 = ((D[0] - xs) * (A[1] - ys) - (D[1] - ys) * (A[0] - xs)) / ar[i]; w3 = 1 - w1 - w2; ins = (w1 >= -1e-4) & (w2 >= -1e-4) & (w3 >= -1e-4)
            if not ins.any(): continue
            iz = 1 / (w1 / z[F[i, 0]] + w2 / z[F[i, 1]] + w3 / z[F[i, 2]]); s = zb[y0:y1 + 1, x0:x1 + 1]; t = ins & (iz < s); s[t] = iz[t]
            cc = w1[..., None] * C[F[i, 0]] + w2[..., None] * C[F[i, 1]] + w3[..., None] * C[F[i, 2]]; img[y0:y1 + 1, x0:x1 + 1][t] = cc[t] * ((.35, .2, .5) if back[i] else 1)
    return Image.fromarray((np.clip(img, 0, 1) ** .8 * 255).astype(np.uint8))
def tris(Q): return np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]]) if Q.shape[1] == 4 else Q
def normals(P, F):
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); N = np.zeros_like(P)
    for k in range(3): np.add.at(N, F[:, k], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
def strip(ims):
    w = sum(i.width for i in ims); o = Image.new('RGB', (w, max(i.height for i in ims))); x = 0
    for i in ims: o.paste(i, (x, 0)); x += i.width
    return o
