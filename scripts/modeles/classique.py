"""Classique : le village de Tanca, colombages, pierre et tuiles plates."""

import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import decors  # noqa: E402
from atelier import Model, paint, save, team  # noqa: E402

CREAM = paint('#fff1d6', 0.26)
STONE = paint('#b3a999')
STONE2 = paint('#9a9082')
TIMBER = paint('#6b4630')
DOOR = paint('#7d5233')
GLOW = paint('#ffd987', gloss=0.2, glow=0.75)
LEAF = paint('#6f9f42')
LEAF2 = paint('#8dbb55')
BLOOM = paint('#f08a7a')
BLOOM2 = paint('#ffe08a')
GOLD = paint('#f2c14e', gloss=0.5)

TONES = (1.0, 0.92, 1.04, 0.86, 0.97)


def gable(k, x, z, w, d, eave, rise, over=0.055, rows=5, cols=6, seed=1):
    """Toit à deux pans, pignon vers le joueur, égout adouci ; chaque tuile a sa nuance."""
    rnd = random.Random(seed)
    half = w / 2 + over
    # Pente forte au faîte, plus douce en bas.
    tilt = [1.0 - 0.13 * i * (4 / (rows - 1)) * 0.85 for i in range(rows)]
    run = half / sum(math.cos(a) for a in tilt)
    drop = sum(math.sin(a) for a in tilt) * run
    top = eave + rise
    scale = (rise + 0.045) / drop
    length = d + 2 * over
    for s in (1, -1):
        px, py = 0.0, top
        for i, a in enumerate(tilt):
            nx, ny = px + math.cos(a) * run, py - math.sin(a) * run * scale
            ang = math.atan2(py - ny, nx - px)
            step = math.hypot(nx - px, py - ny)
            n = cols
            for j in range(n):
                cz = z - length / 2 + (j + 0.5) * length / n
                k.box(x + s * (px + nx) / 2, (py + ny) / 2 - 0.004, cz, step * 1.24, 0.024, length / n - 0.004, team(rnd.choice(TONES) * (1 if i % 2 else 0.95)), 0.004, (0, 0, -s * (ang - 0.07)), 1, plain=True)
            px, py = nx, ny
    k.rod((x, top + 0.02, z - length / 2 - 0.004), (x, top + 0.02, z + length / 2 + 0.004), 0.0205, team(0.74), 10)
    # Pignon, et la planche de rive qui le borde.
    k.prism(x, 0, z, [(-w / 2, eave - 0.02), (w / 2, eave - 0.02), (0.0, top - 0.03)], d - 0.006, CREAM, 0.002)
    return top


def pane(k, x, y, z, w, h, box=True):
    k.box(x, y - 0.007, z, w + 0.018, h + 0.016, 0.014, TIMBER, 0.003)
    k.box(x, y, z + 0.004, w, h, 0.012, GLOW, 0.002)
    k.box(x, y, z + 0.011, 0.006, h, 0.005, TIMBER, 0.001)
    k.box(x, y + h / 2 - 0.003, z + 0.011, w, 0.006, 0.005, TIMBER, 0.001)
    if box:
        k.box(x, y - 0.024, z + 0.014, w + 0.02, 0.016, 0.022, DOOR, 0.003)
        for i, p in enumerate((BLOOM, LEAF2, BLOOM2)):
            k.blob(x + (i - 1) * w * 0.4, y - 0.004, z + 0.018, 0.0105, p, 0.9, i + 2)


def cottage(k, x, z, w, d, h, rise, seed=1, cols=6):
    f = z + d / 2
    k.box(x, 0, z, w + 0.05, 0.045, d + 0.05, STONE, 0.012, seg=2)
    k.box(x, 0.03, z, w, h, d, CREAM, 0.004)
    top = gable(k, x, z, w, d, h + 0.02, rise, cols=cols, seed=seed)
    # Colombages : poteaux, sablière et croix de Saint-André.
    for s in (-1, 1):
        k.box(x + s * (w / 2 - 0.008), 0.04, f - 0.002, 0.02, h - 0.02, 0.016, TIMBER, 0.003)
        k.box(x + s * w * 0.245, 0.04, f - 0.002, 0.014, h - 0.02, 0.012, TIMBER, 0.002)
        for zz in (z - d * 0.46, z, z + d * 0.46):
            k.box(x + s * (w / 2 + 0.001), 0.04, zz, 0.012, h - 0.02, 0.016, TIMBER, 0.002)
        k.box(x + s * (w / 2 + 0.002), h * 0.42, z + d * 0.23, 0.014, 0.07, 0.07, TIMBER, 0.003)
        k.box(x + s * (w / 2 + 0.004), h * 0.42 + 0.009, z + d * 0.23, 0.014, 0.052, 0.052, GLOW, 0.002)
        k.box(x + s * w * 0.13, h + 0.045, f - 0.001, 0.012, rise * 0.62, 0.012, TIMBER, 0.002, (0, 0, s * 0.62))
    k.box(x, h + 0.008, f, w + 0.01, 0.02, 0.018, TIMBER, 0.003)
    # Porte en arc, seuil et lanterne.
    k.box(x, 0.035, f + 0.002, 0.082, 0.088, 0.018, STONE2, 0.004)
    k.rod((x, 0.122, f - 0.006), (x, 0.122, f + 0.011), 0.041, STONE2, 14)
    k.box(x, 0.035, f + 0.007, 0.06, 0.086, 0.018, DOOR, 0.003)
    k.rod((x, 0.12, f), (x, 0.12, f + 0.016), 0.03, DOOR, 14)
    k.box(x, 0, f + 0.05, 0.13, 0.026, 0.06, STONE, 0.007)
    # Œil-de-bœuf.
    k.rod((x, h + rise * 0.46, f - 0.004), (x, h + rise * 0.46, f + 0.008), 0.034, TIMBER, 14)
    k.rod((x, h + rise * 0.46, f), (x, h + rise * 0.46, f + 0.013), 0.0235, GLOW, 14)
    return top


def chimney(k, x, z, y0, y1):
    k.box(x, y0, z, 0.07, y1 - y0, 0.07, STONE, 0.01, seg=2)
    for i, (dx, dy) in enumerate(((0.036, 0.62), (0.036, 0.85), (-0.036, 0.75))):
        k.box(x + dx, y0 + (y1 - y0) * dy, z + (i - 1) * 0.014, 0.008, 0.016, 0.026, STONE2, 0.003)
    k.box(x, y1 - 0.004, z, 0.092, 0.022, 0.092, STONE2, 0.006)
    k.cyl(x, y1 + 0.016, z, 0.021, 0.018, 0.026, paint('#b9674a'), 10)
    return [x, y1 + 0.05, z]


def bush(k, x, z, r=0.042, seed=1):
    k.blob(x, r * 0.8, z, r, LEAF, 0.95, seed)
    k.blob(x + r * 0.75, r * 0.6, z + r * 0.5, r * 0.68, LEAF2, 0.95, seed + 3)
    k.blob(x + r * 0.4, r * 1.35, z + r * 0.6, 0.01, BLOOM, 1, 2)
    k.blob(x - r * 0.4, r * 1.1, z + r * 0.75, 0.009, BLOOM2, 1, 2)


home = Model('settlement')
cottage(home, 0, 0, 0.27, 0.3, 0.155, 0.185, seed=4)
home.marks['flue'] = chimney(home, 0.078, -0.07, 0.22, 0.42)
bush(home, -0.165, 0.13, 0.042, 2)

city = Model('city')
cottage(city, 0.1, 0.03, 0.26, 0.28, 0.185, 0.17, seed=9)
city.marks['flue'] = chimney(city, 0.175, -0.035, 0.25, 0.44)
# Tour ronde : pierre en bas, encorbellement de bois, toit en cloche à écailles.
TX, TZ = -0.155, -0.03
city.lathe(TX, 0, TZ, [(0.137, 0), (0.135, 0.04), (0.112, 0.07), (0.104, 0.26), (0.104, 0.36)], STONE, 20)
for a, y in ((0.3, 0.12), (1.0, 0.2), (0.8, 0.09), (-0.6, 0.1), (1.7, 0.15), (0.1, 0.27)):
    city.box(TX + math.sin(a) * 0.106, y, TZ + math.cos(a) * 0.106, 0.036, 0.02, 0.014, STONE2, 0.004, (0, a, 0))
city.lathe(TX, 0.35, TZ, [(0.104, 0), (0.126, 0.022), (0.126, 0.11)], CREAM, 20)
for i in range(10):
    a = i * math.pi / 5 + 0.15
    city.box(TX + math.sin(a) * 0.126, 0.372, TZ + math.cos(a) * 0.126, 0.014, 0.092, 0.01, TIMBER, 0.002, (0, a, 0))
for y in (0.362, 0.452):
    city.cyl(TX, y, TZ, 0.131, 0.131, 0.016, TIMBER, 20)
for a in (0.46, -0.17, 1.1):
    city.box(TX + math.sin(a) * 0.127, 0.386, TZ + math.cos(a) * 0.127, 0.036, 0.052, 0.012, GLOW, 0.002, (0, a, 0))
for a in (0.15, -0.85):
    city.box(TX + math.sin(a) * 0.106, 0.195, TZ + math.cos(a) * 0.106, 0.046, 0.076, 0.016, TIMBER, 0.004, (0, a, 0))
    city.box(TX + math.sin(a) * 0.109, 0.204, TZ + math.cos(a) * 0.109, 0.03, 0.058, 0.016, GLOW, 0.002, (0, a, 0))
bell = [(0.172, 0.462), (0.132, 0.515), (0.099, 0.585), (0.066, 0.67), (0.03, 0.765)]
rnd = random.Random(5)
for j, ((r0, y0), (r1, y1)) in enumerate(zip(bell, bell[1:])):
    city.lathe(TX, 0, TZ, [(r1 * 0.9, y0 + 0.004), (r0, y0), (r0 + 0.002, y0 + 0.016), (r1 * 1.02, y1 + 0.016)], team((1.0, 0.86, 0.96, 0.84)[j]), 20)
    n = 13 - j * 2
    for i in range(n):
        a = (i + 0.5 * (j % 2)) * 2 * math.pi / n
        lean = math.atan2(r0 - r1, y1 - y0)
        r = r0 * 0.72 + r1 * 0.28
        y = y0 * 0.72 + y1 * 0.28
        city.box(TX + math.sin(a) * (r + 0.004), y - 0.02, TZ + math.cos(a) * (r + 0.004), 2 * math.pi * r0 / n * 0.62, 0.046, 0.012, team(rnd.choice(TONES)), 0.003, (-lean, a, 0), 1, plain=True)
city.lathe(TX, 0.76, TZ, [(0.031, 0), (0.026, 0.03), (0.0, 0.075)], team(0.9), 14)
city.blob(TX, 0.85, TZ, 0.02, GOLD, 1, 2, 0)
bush(city, 0.265, 0.17, 0.036, 6)
bush(city, -0.06, 0.12, 0.034, 9)

save('classique.bin', [home, city] + decors.classic())
