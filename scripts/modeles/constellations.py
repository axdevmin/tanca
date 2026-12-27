"""Constellations : base sous verrière et station à grand anneau."""

import math
import os
import sys

from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from atelier import Model, paint, save, team  # noqa: E402

HULL = paint('#f3f0ea', 0.14, gloss=0.18)
HULL2 = paint('#cfcbd8', 0.1, gloss=0.15)
JOINT = paint('#5b5270')
GLASS = paint('#79d6f2', 0.0, gloss=0.8)
GLOW = paint('#ffe29a', glow=0.85)
CELL = paint('#1f3f8c', gloss=0.7)
GOLD = paint('#ffcf5e', glow=0.6)
LEAF = paint('#6fc25a')


def torus(k, y, R, r, p, n=30, m=10, sq=1.0):
    pts = [(R + math.cos(a) * r, y + math.sin(a) * r * sq) for a in (i * 2 * math.pi / m for i in range(m))]
    pts.append(pts[0])
    k.lathe(0, 0, 0, pts, p, n)


# ── Base : dôme nervuré, serre et sas ──
home = Model('settlement')
home.lathe(0, 0, 0, [(0.18, -0.02), (0.235, 0.014), (0.235, 0.042), (0.205, 0.068), (0.17, 0.072)], HULL, 8)
for i in range(8):
    a = (i + 0.5) * math.pi / 4
    home.box(math.sin(a) * 0.212, 0.012, math.cos(a) * 0.212, 0.05, 0.026, 0.022, JOINT if i % 2 else HULL2, 0.005, (0, a, 0))
dome = [(0.166 * math.cos(t), 0.068 + 0.185 * math.sin(t)) for t in (i * math.pi / 2 / 7 for i in range(8))]
home.lathe(0, 0, 0, dome, team(1.0, 0.35), 24)
for i in range(6):
    a = i * math.pi / 3 + math.pi / 6
    pts = [(math.sin(a) * (r + 0.003), y, math.cos(a) * (r + 0.003)) for r, y in dome[:-1]] + [(0, 0.257, 0)]
    for p, q in zip(pts, pts[1:]):
        home.rod(p, q, 0.0075, HULL, 5)
torus(home, 0.078, 0.17, 0.013, HULL, 24, 6)
home.cyl(0, 0.246, 0, 0.034, 0.026, 0.018, HULL, 14, 0.004)
for a in (-0.62, 0.62, -1.7, 1.7):
    t = 0.62
    home.blob(math.sin(a) * 0.143, 0.165, math.cos(a) * 0.143, 0.033, GLOW, 1, 3, 0)
# Sas tourné vers le joueur.
home.box(0, 0.03, 0.17, 0.105, 0.105, 0.09, HULL, 0.018, seg=3)
home.box(0, 0.045, 0.216, 0.056, 0.07, 0.008, GLOW, 0.003)
home.box(0, 0.138, 0.175, 0.07, 0.012, 0.075, team(0.9), 0.005)
# Serre sur le côté.
home.cyl(0.19, 0.04, 0.03, 0.05, 0.05, 0.016, HULL2, 14, 0.004)
home.blob(0.19, 0.07, 0.03, 0.026, LEAF, 1, 4)
home.lathe(0.19, 0.055, 0.03, [(0.0465, 0.0), (0.044, 0.02), (0.03, 0.04), (0.0, 0.048)], GLASS, 14)
home.rod((-0.05, 0.25, -0.03), (-0.07, 0.37, -0.03), 0.006, JOINT, 6)
home.blob(-0.07, 0.38, -0.03, 0.02, GOLD, 1, 2, 0)
home.marks['air'] = [1, 0, 0]

# ── Station : tour, grand anneau et ailes solaires ──
city = Model('city')
city.lathe(0, 0, 0, [(0.05, -0.03), (0.09, 0.0), (0.122, 0.05), (0.1, 0.12), (0.098, 0.3), (0.134, 0.345), (0.134, 0.4), (0.12, 0.425)], HULL, 18)
city.lathe(0, 0, 0, [(0.124, 0.42), (0.108, 0.48), (0.066, 0.535), (0.0, 0.56)], team(1, 0.35), 18)
for y in (0.13, 0.27):
    city.cyl(0, y, 0, 0.106, 0.106, 0.018, JOINT, 18)
torus(city, 0.2, 0.275, 0.048, team(1, 0.25), 32, 10)
torus(city, 0.2, 0.275, 0.0495, HULL, 32, 4, 0.32)
for i in range(16):
    a = i * math.pi / 8
    city.box(math.sin(a) * 0.29, 0.232, math.cos(a) * 0.29, 0.034, 0.014, 0.018, GLOW, 0.003, (0, a, 0))
for i in range(4):
    a = i * math.pi / 2 + math.pi / 4
    city.box(math.sin(a) * 0.165, 0.18, math.cos(a) * 0.165, 0.044, 0.038, 0.17, HULL2, 0.008, (0, a, 0))
for i in range(9):
    a = (i - 4) * 0.42
    city.box(math.sin(a) * 0.134, 0.357, math.cos(a) * 0.134, 0.03, 0.03, 0.01, GLOW, 0.002, (0, a, 0))
for s in (-1, 1):
    city.rod((s * 0.1, 0.39, 0), (s * 0.24, 0.39, 0), 0.009, JOINT, 6)
    city.box(s * 0.325, 0.383, 0, 0.18, 0.013, 0.145, HULL, 0.003, (0.5, 0, 0), 1, plain=True)
    for i in range(3):
        for j in (-1, 1):
            c, n = math.cos(0.5), math.sin(0.5)
            city.box(s * 0.325 + (i - 1) * 0.056, 0.383 + 0.007 * c - j * 0.034 * n, 0.007 * n + j * 0.034 * c, 0.049, 0.013, 0.061, CELL, 0.002, (0.5, 0, 0), 1, plain=True)
city.rod((0, 0.55, 0), (0, 0.61, 0), 0.007, JOINT, 6)
city.blob(0, 0.62, 0, 0.024, GOLD, 1, 2, 0)
city.marks['air'] = [1, 0, 0]

save('constellations.bin', [home, city])
