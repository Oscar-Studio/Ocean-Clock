"""Bake a periodic RG volume with gradient + cellular shape and erosion channels.
Run with Python 3, NumPy and SciPy. No input images or remote assets.
"""
from pathlib import Path
from itertools import product
import numpy as np
from scipy.spatial import cKDTree

rng = np.random.default_rng(1708)
n = 128
uv = np.arange(n, dtype=np.float32) / n

def gradient(freq):
    gradients = rng.normal(size=(freq, freq, freq, 3)).astype(np.float32)
    gradients /= np.linalg.norm(gradients, axis=-1)[..., None]
    i = np.floor(uv * freq).astype(int)
    f = (uv * freq) % 1
    w = f**3 * (10 + f * (6*f - 15))
    field = np.zeros((n,n,n), dtype=np.float32)
    for corner in product(range(2), repeat=3):
        indices = np.ix_(*[(i+j) % freq for j in corner])
        weights = np.ix_(*[w if j else 1-w for j in corner])
        offsets = np.ix_(*[f-j for j in corner])
        g = gradients[indices]
        field += sum(g[...,k] * off for k,off in enumerate(offsets)) * (weights[0]*weights[1]*weights[2])
    return field

def cells(freq):
    pts = np.indices((freq,)*3).reshape(3,-1).T
    sites = (pts + rng.random(pts.shape)) / freq
    tree = cKDTree(sites, boxsize=1.0)
    grid = np.stack(np.meshgrid(uv, uv, uv, indexing='ij'), axis=-1)
    distance = tree.query(grid, workers=4)[0]
    return 0.52 - distance.astype(np.float32) * freq

base = sum(gradient(4<<i) * 0.49**i for i in range(4))
detail = sum(cells(6<<i) * 0.55**i for i in range(4))
volume = np.stack([0.5 + 0.6*base + 0.28*detail, 0.5 + 0.88*detail], axis=-1)
print(np.mean(volume, axis=(0,1,2)), np.std(volume, axis=(0,1,2)))
np.clip(volume * 255 + 0.5, 0, 255).astype(np.uint8).tofile(Path(__file__).resolve().parents[1] / 'src' / 'perlin-worley.bin')
