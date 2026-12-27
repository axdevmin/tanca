"""Décors des cases, un jeu par mode : une petite scène par terrain, jamais aux teintes des joueurs.

Chaque scène tient dans un rond d'environ 0,2 de rayon et regarde vers z (le joueur).
"""

import math
import random

from atelier import Model, paint

WOOD = paint('#a97a4e')
WOOD2 = paint('#8f6440')
DARK = paint('#5f4330')
PALE = paint('#dcb783')
STONE = paint('#a8a196')
STONE2 = paint('#8f8a82')
ROCK = paint('#8d929b')
ROCK2 = paint('#a6abb2')
IRON = paint('#6b7078')
GLOW = paint('#ffd987')
THATCH = paint('#c79d5e')
THATCH2 = paint('#a97f45')
WALL = paint('#f1e2c4')
LACQUER = paint('#c8402f')
SLATE = paint('#5c6672')
LEAF = paint('#6f9f42')
WATER = paint('#58b4c2')
HOLE = paint('#33281f')


def log(k, a, b, r, p=WOOD2):
    k.rod(a, b, r, p, 8)
    for e, o in ((a, b), (b, a)):
        d = [(x - y) for x, y in zip(e, o)]
        n = math.sqrt(sum(c * c for c in d))
        k.rod(e, [x + c / n * 0.002 for x, c in zip(e, d)], r * 0.8, PALE, 8)


def logs(k, x, z, rows=3, r=0.021, w=0.17, ry=0.0):
    """Tas de bûches, bouts vers le joueur si ry = 0."""
    c, s = math.cos(ry), math.sin(ry)
    for j in range(rows):
        for i in range(rows - j):
            u = (i - (rows - j - 1) / 2) * r * 2.02
            y = r + j * r * 1.75
            log(k, (x + u * c - s * w / 2, y, z - u * s - c * w / 2), (x + u * c + s * w / 2, y, z - u * s + c * w / 2), r, WOOD2 if (i + j) % 2 else WOOD)


def cart(k, x, z, load, y=0.012):
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.rod((x + sx * 0.03, y + 0.013, z + sz * 0.022), (x + sx * 0.036, y + 0.013, z + sz * 0.022), 0.013, DARK, 9)
    k.prism(x, y + 0.02, z, [(-0.028, 0), (0.028, 0), (0.037, 0.045), (-0.037, 0.045)], 0.07, IRON, 0.004)
    for i, (dx, dz) in enumerate(((-0.014, -0.014), (0.015, -0.01), (0, 0.016))):
        k.blob(x + dx, y + 0.064, z + dz, 0.019, load, 0.8, i + 3)


def rails(k, z0, z1, y=0.0):
    n = max(2, round((z1 - z0) / 0.034))
    for i in range(n):
        k.box(0, y, z0 + (i + 0.5) * (z1 - z0) / n, 0.085, 0.007, 0.014, DARK, 0.002)
    for x in (-0.026, 0.026):
        k.box(x, y + 0.006, (z0 + z1) / 2, 0.007, 0.008, z1 - z0, IRON, 0.001)


def portal(k, z, w=0.12, h=0.125, wood=WOOD2):
    k.box(0, 0, z - 0.008, w - 0.01, h, 0.02, HOLE, 0.002)
    for x in (-w / 2, w / 2):
        k.box(x, 0, z, 0.022, h + 0.005, 0.03, wood, 0.004, (0, 0, -0.05 if x > 0 else 0.05))
    k.box(0, h, z + 0.002, w + 0.06, 0.024, 0.036, wood, 0.005)
    k.box(0, h - 0.028, z + 0.024, 0.016, 0.022, 0.012, GLOW, 0.003)


def mound(k, r, h, a, b, seed=1):
    rnd = random.Random(seed)
    for i in range(7):
        t = math.pi * (0.0 + i / 6)
        s = r * (0.42 + rnd.random() * 0.12)
        k.blob(math.cos(t) * r * 0.62, s * 0.35, -math.sin(t) * r * 0.42 - 0.02, s, a if i % 2 else b, 0.9 * h / r, seed + i, 0.2)
    k.blob(0, h * 0.62, -r * 0.35, r * 0.62, b, 0.7, seed + 9, 0.16)


# ───────── Classique : l'île des artisans ─────────

def classic():
    mine = Model('mine')
    mound(mine, 0.2, 0.2, ROCK, ROCK2, 4)
    portal(mine, 0.05)
    rails(mine, 0.04, 0.24)
    cart(mine, 0, 0.16, paint('#c9d3de'))
    for x, z, s in ((0.12, 0.13, 0.03), (0.155, 0.1, 0.022), (-0.13, 0.12, 0.026)):
        mine.blob(x, s * 0.6, z, s, ROCK2, 0.8, 3, 0.22)

    camp = Model('lumber')
    # Auvent de planches, tas de bûches, billot et sa hache.
    for x in (-0.13, 0.05):
        camp.rod((x, 0, 0.0), (x, 0.17, 0.0), 0.009, DARK, 7)
        camp.rod((x, 0, -0.13), (x, 0.115, -0.13), 0.009, DARK, 7)
    for i in range(7):
        camp.box(-0.145 + i * 0.035, 0.143, -0.066, 0.033, 0.013, 0.205, THATCH if i % 2 else THATCH2, 0.003, (-0.4, 0, 0))
    logs(camp, -0.04, -0.066, 3, 0.022, 0.13)
    logs(camp, 0.15, -0.04, 2, 0.024, 0.2, 0.35)
    camp.cyl(0.05, 0, 0.1, 0.03, 0.027, 0.045, WOOD2, 12)
    camp.cyl(0.05, 0.045, 0.1, 0.023, 0.023, 0.003, PALE, 12)
    camp.rod((0.052, 0.052, 0.1), (0.105, 0.105, 0.1), 0.0045, PALE, 6)
    camp.box(0.056, 0.042, 0.1, 0.032, 0.022, 0.009, IRON, 0.002, (0, 0, 0.78))
    for x, z in ((-0.03, 0.12), (0.11, 0.15), (0.0, 0.07)):
        camp.box(x, 0, z, 0.026, 0.008, 0.012, PALE, 0.002, (0, x * 30, 0))

    shed = Model('brickyard')
    # Four en ruche contre son séchoir à briques.
    n = 6
    dome = [(0.105 * math.sqrt(1 - (i / n * 0.94) ** 2.3), 0.19 * i / n) for i in range(n + 1)]
    for i, (a, b) in enumerate(zip(dome, dome[1:])):
        shed.lathe(-0.095, 0, -0.02, [(a[0] * 0.95, a[1]), (a[0] + 0.004, a[1] + 0.006), (b[0] + 0.004, b[1] - 0.004), (b[0] * 0.95, b[1])], paint('#cf835f' if i % 2 else '#dd9a75'), 18)
    shed.cyl(-0.095, 0.17, -0.02, 0.034, 0.03, 0.075, paint('#a9603f'), 12, 0.004)
    shed.box(-0.095, 0, 0.078, 0.08, 0.07, 0.03, paint('#a9603f'), 0.01)
    shed.box(-0.095, 0, 0.088, 0.046, 0.05, 0.024, HOLE, 0.008)
    shed.box(-0.095, 0.002, 0.093, 0.034, 0.018, 0.018, paint('#ff9a3c'), 0.004)
    for x in (0.045, 0.19):
        for z in (-0.09, 0.05):
            shed.rod((x, 0, z), (x, 0.13, z), 0.008, DARK, 6)
    for s in (-1, 1):
        shed.box(0.1175 + s * 0.05, 0.142, -0.02, 0.12, 0.012, 0.19, paint('#b98a5e'), 0.003, (0, 0, -s * 0.5))
    for y in (0.0, 0.045, 0.09):
        shed.box(0.1175, y, -0.02, 0.15, 0.006, 0.13, WOOD, 0.002)
        for i in range(4):
            for j in range(2):
                shed.box(0.062 + i * 0.037, y + 0.006, -0.05 + j * 0.062, 0.028, 0.02, 0.05, paint(('#d0744a', '#c4683f', '#dd8a62')[(i + j) % 3]), 0.003)

    well = Model('well')
    well.lathe(0, 0, 0, [(0.05, 0), (0.054, 0.05), (0.056, 0.058), (0.036, 0.058), (0.034, 0.03), (0, 0.03)], STONE, 14)
    well.cyl(0, 0.03, 0, 0.034, 0.034, 0.004, WATER, 14)
    for s in (-1, 1):
        well.rod((s * 0.046, 0.04, 0), (s * 0.046, 0.15, 0), 0.007, DARK, 6)
        well.box(0, 0.146, s * 0.026, 0.14, 0.011, 0.066, THATCH if s > 0 else THATCH2, 0.003, (s * 0.62, 0, 0))
    well.rod((-0.05, 0.115, 0), (0.05, 0.115, 0), 0.008, WOOD, 8)
    well.rod((0, 0.115, 0), (0, 0.082, 0), 0.0025, PALE, 5)
    well.cyl(0, 0.06, 0, 0.012, 0.015, 0.022, WOOD2, 10)
    return [mine, camp, shed, well]


# ───────── Hanami : la vallée en fleurs ─────────

def torii(k, x, z, s=1.0):
    for d in (-1, 1):
        k.rod((x + d * 0.062 * s, 0, z), (x + d * 0.052 * s, 0.165 * s, z), 0.0095 * s, LACQUER, 9)
        k.cyl(x + d * 0.062 * s, 0, z, 0.015 * s, 0.013 * s, 0.018 * s, HOLE, 9)
    k.box(x, 0.128 * s, z, 0.15 * s, 0.012 * s, 0.012 * s, LACQUER, 0.002)
    for i in range(5):
        u = (i - 2) / 2
        k.box(x + u * 0.076 * s, (0.163 + 0.012 * u * u) * s, z, 0.042 * s, 0.015 * s, 0.02 * s, LACQUER, 0.002, (0, 0, u * 0.13))
        k.box(x + u * 0.08 * s, (0.178 + 0.012 * u * u) * s, z, 0.044 * s, 0.009 * s, 0.023 * s, paint('#a8362a'), 0.002, (0, 0, u * 0.13))


def spring():
    gates = Model('gates')
    for i in range(6):
        gates.box(0.012 * math.sin(i * 2), 0, 0.15 - i * 0.055, 0.075, 0.012, 0.042, STONE if i % 2 else STONE2, 0.005, (0, math.sin(i * 3) * 0.15, 0))
    for i in range(4):
        torii(gates, 0, 0.12 - i * 0.075, 1.12)

    shrine = Model('shrine')
    mound(shrine, 0.19, 0.12, ROCK, ROCK2, 8)
    for i in range(6):
        shrine.box(0, 0, 0.175 - i * 0.024, 0.075, 0.018 * (i + 1), 0.03, STONE if i % 2 else STONE2, 0.003)
    shrine.box(0, 0.09, -0.045, 0.17, 0.024, 0.14, STONE, 0.006)
    shrine.box(0, 0.114, -0.05, 0.1, 0.075, 0.08, WALL, 0.003)
    shrine.box(0, 0.116, -0.008, 0.04, 0.056, 0.006, GLOW, 0.002)
    for x in (-0.052, 0.052):
        shrine.rod((x, 0.114, -0.006), (x, 0.19, -0.006), 0.006, LACQUER, 7)
    for s in (-1, 1):
        for i in range(3):
            shrine.box(0, 0.226 - i * 0.021, -0.045 + s * (0.018 + i * 0.03), 0.15 + i * 0.01, 0.012, 0.042, SLATE, 0.003, (s * (0.75 - i * 0.2), 0, 0))
    shrine.box(0, 0.236, -0.045, 0.165, 0.014, 0.018, HOLE, 0.004)
    torii(shrine, 0, 0.19, 0.85)

    farm = Model('farm')
    # Ferme au grand toit de chaume pentu.
    farm.box(0, 0, 0, 0.21, 0.02, 0.17, STONE, 0.005)
    farm.box(0, 0.02, 0, 0.18, 0.075, 0.13, WALL, 0.003)
    for x in (-0.088, -0.03, 0.03, 0.088):
        farm.box(x, 0.02, 0.066, 0.01, 0.075, 0.008, DARK, 0.002)
    farm.box(0, 0.022, 0.067, 0.05, 0.062, 0.006, GLOW, 0.002)
    # Deux pans épais et bombés, faîte tressé, pignons visibles.
    for side in (-1, 1):
        a = 0.86
        farm.box(0, 0.157, side * 0.072, 0.25, 0.034, 0.2, paint('#cfa765') if side > 0 else THATCH2, 0.015, (side * a, 0, 0), 2)
    farm.prism(0, 0.09, 0, [(-0.09, 0), (0.09, 0), (0, 0.13)], 0.2, WALL, 0.002, axis='x')
    farm.rod((-0.128, 0.243, 0), (0.128, 0.243, 0), 0.02, THATCH2, 9)
    for x in (-0.1, -0.035, 0.035, 0.1):
        farm.box(x, 0.236, 0, 0.013, 0.032, 0.046, DARK, 0.004)
    farm.box(0.14, 0, 0.07, 0.05, 0.03, 0.04, THATCH, 0.01)

    pond = Model('pond')
    pond.lathe(0, 0, 0, [(0.17, 0), (0.165, 0.008), (0, 0.009)], paint('#d9cfa8'), 22)
    pond.cyl(0, 0.004, 0, 0.145, 0.145, 0.008, WATER, 24)
    rnd = random.Random(3)
    for i in range(15):
        a = i * 2 * math.pi / 15
        if abs(math.cos(a)) > 0.9:
            continue
        r = 0.017 + rnd.random() * 0.01
        pond.blob(math.cos(a) * 0.155, 0.008, math.sin(a) * 0.155, r, STONE if i % 2 else STONE2, 0.75, i + 1, 0.2)
    for i, (x, z, a, c) in enumerate(((-0.04, 0.075, 0.4, '#f4744a'), (0.05, 0.06, 2.2, '#fff4e6'), (0.03, -0.08, 1.1, '#f4744a'), (-0.07, -0.05, 2.9, '#ffb45c'))):
        pond.box(x, 0.0095, z, 0.038, 0.006, 0.013, paint(c), 0.003, (0, a, 0))
    for x, z in ((0.085, 0.075), (-0.09, 0.055), (0.075, -0.075)):
        pond.cyl(x, 0.012, z, 0.018, 0.018, 0.003, LEAF, 10)
        pond.blob(x, 0.02, z, 0.009, paint('#f9b6cb'), 0.8, 2)
    m = 9
    arc = lambda i: (-0.19 + 0.38 * i / m, 0.014 + 0.06 * math.sin(math.pi * i / m))
    for i in range(m):
        (x0, y0), (x1, y1) = arc(i), arc(i + 1)
        a = math.atan2(y1 - y0, x1 - x0)
        pond.box((x0 + x1) / 2, (y0 + y1) / 2, 0, 0.044, 0.01, 0.07, paint('#d9563f') if i % 2 else LACQUER, 0.002, (0, 0, a))
        for z in (-0.034, 0.034):
            pond.rod((x0, y0 + 0.042, z), (x1, y1 + 0.042, z), 0.0045, LACQUER, 5)
    for i in (0, 3, 6, 9):
        for z in (-0.034, 0.034):
            x, y = arc(i)
            pond.rod((x, y, z), (x, y + 0.048, z), 0.0055, HOLE, 6)

    kilns = Model('kilns')
    # Four de potier grimpant : quatre chambres en escalier, jarres devant.
    for i in range(4):
        y = 0.022 * i
        x = -0.12 + i * 0.07
        kilns.box(x, 0, -0.03, 0.078, 0.02 + y, 0.13, STONE2, 0.006)
        kilns.blob(x, 0.03 + y, -0.03, 0.055, paint('#d08a63' if i % 2 else '#c27852'), 1.0, i + 1, 0.05)
        kilns.box(x, 0.02 + y, 0.021, 0.026, 0.034, 0.014, HOLE, 0.005)
        kilns.box(x, 0.021 + y, 0.025, 0.018, 0.014, 0.01, paint('#ff9a3c'), 0.003)
    kilns.cyl(0.165, 0, -0.03, 0.03, 0.023, 0.21, paint('#a9603f'), 10, 0.004)
    for x, z, s, c in ((-0.11, 0.1, 1, '#4f7f8c'), (-0.055, 0.115, 0.8, '#e6d3b0'), (0.0, 0.1, 1.1, '#8c4a34'), (0.06, 0.112, 0.75, '#4f7f8c'), (0.105, 0.09, 0.95, '#e6d3b0')):
        kilns.lathe(x, 0, z, [(0.013 * s, 0), (0.026 * s, 0.018 * s), (0.024 * s, 0.036 * s), (0.012 * s, 0.047 * s), (0.016 * s, 0.054 * s)], paint(c), 12)
    return [gates, shrine, farm, pond, kilns]


# ───────── Grande traversée : les pionniers ─────────

def frontier():
    RED = paint('#a94a38')
    RED2 = paint('#8f3c2e')
    CREAM = paint('#f6ead0')
    barn = Model('barn')
    pts = [(-0.09, 0), (0.09, 0), (0.09, 0.09), (0.058, 0.148), (0, 0.178), (-0.058, 0.148), (-0.09, 0.09)]
    barn.prism(0, 0, 0, pts, 0.2, RED, 0.003)
    for i in range(-4, 5):
        barn.box(i * 0.019, 0.002, 0.1005, 0.003, 0.085, 0.004, RED2, 0.001)
    for (x0, y0), (x1, y1) in (((0.1, 0.082), (0.06, 0.152)), ((0.063, 0.148), (0, 0.184))):
        for s in (-1, 1):
            a = math.atan2(y1 - y0, x1 - x0)
            barn.box(s * (x0 + x1) / 2, (y0 + y1) / 2, 0, math.hypot(x1 - x0, y1 - y0) + 0.006, 0.013, 0.228, paint('#77685c') if x1 else paint('#857568'), 0.003, (0, 0, a if s > 0 else -a))
    barn.box(0, 0, 0.103, 0.072, 0.078, 0.008, CREAM, 0.002)
    barn.box(0, 0.006, 0.106, 0.06, 0.066, 0.008, RED2, 0.002)
    for s in (-1, 1):
        barn.box(0, 0.035, 0.112, 0.084, 0.007, 0.005, CREAM, 0.001, (0, 0, s * 0.83))
    barn.box(0, 0.108, 0.103, 0.036, 0.032, 0.008, CREAM, 0.002)
    barn.box(0, 0.112, 0.106, 0.024, 0.023, 0.008, HOLE, 0.001)
    barn.cyl(0.15, 0, -0.02, 0.043, 0.043, 0.19, paint('#c8a77c'), 16)
    for y in (0.03, 0.08, 0.13, 0.18):
        barn.cyl(0.15, y, -0.02, 0.0445, 0.0445, 0.006, DARK, 16)
    barn.lathe(0.15, 0.19, -0.02, [(0.05, 0), (0.034, 0.03), (0, 0.045)], paint('#857568'), 16)
    for x, z, a in ((-0.135, 0.06, 0.2), (-0.13, 0.115, 0.5), (-0.132, 0.085, 0.3)):
        barn.box(x, 0.036 if z == 0.085 else 0, z, 0.055, 0.036, 0.042, paint('#e3b64c'), 0.005, (0, a, 0))

    ranch = Model('ranch')
    for j in range(5):
        y = 0.012 + j * 0.0205
        for s in (-1, 1):
            log(ranch, (-0.155, y, -0.06 + s * 0.055), (0.035, y, -0.06 + s * 0.055), 0.0105, WOOD if j % 2 else WOOD2)
            log(ranch, (-0.06 + s * 0.082, y + 0.01, -0.13), (-0.06 + s * 0.082, y + 0.01, 0.01), 0.0105, WOOD2 if j % 2 else WOOD)
    ranch.box(-0.06, 0, -0.06, 0.155, 0.11, 0.1, WOOD2, 0.002)
    ranch.prism(-0.06, 0.112, -0.06, [(-0.06, 0), (0.06, 0), (0, 0.062)], 0.15, WOOD, 0.002, axis='x')
    for s in (-1, 1):
        ranch.box(-0.06, 0.141, -0.06 + s * 0.041, 0.215, 0.013, 0.108, paint('#8c8a72') if s > 0 else paint('#7a7863'), 0.004, (s * 0.8, 0, 0))
    ranch.box(-0.09, 0, -0.001, 0.036, 0.07, 0.012, DARK, 0.003)
    ranch.box(-0.028, 0.038, -0.001, 0.03, 0.03, 0.012, GLOW, 0.003)
    ranch.box(0.02, 0, -0.09, 0.034, 0.21, 0.034, STONE, 0.006)
    # Enclos : poteaux et deux lisses.
    pen = [(0.06, -0.08), (0.2, -0.06), (0.21, 0.08), (0.08, 0.12), (0.0, 0.1)]
    for a, b in zip(pen, pen[1:]):
        for t in (0, 0.5):
            x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            ranch.rod((x, 0, z), (x, 0.066, z), 0.0075, DARK, 6)
        for y in (0.028, 0.052):
            ranch.rod((a[0], y, a[1]), (b[0], y, b[1]), 0.0052, PALE, 5)
    ranch.rod((0, 0, 0.1), (0, 0.066, 0.1), 0.0075, DARK, 6)
    ranch.box(0.135, 0, 0.03, 0.075, 0.022, 0.03, WOOD2, 0.004)
    ranch.box(0.135, 0.018, 0.03, 0.062, 0.005, 0.018, WATER, 0.001)

    rig = Model('headframe')
    # Chevalement de mine : la tour, sa roue et le wagonnet.
    for sx in (-1, 1):
        for sz in (-1, 1):
            rig.rod((sx * 0.07, 0, -0.03 + sz * 0.06), (sx * 0.026, 0.27, -0.03 + sz * 0.024), 0.0095, WOOD2, 6)
    for y in (0.08, 0.17):
        w = 0.07 - y * 0.163
        for s in (-1, 1):
            rig.rod((-w, y, -0.03 + s * w * 0.86), (w, y, -0.03 + s * w * 0.86), 0.0065, WOOD, 5)
            rig.rod((s * w, y, -0.03 - w * 0.86), (s * w, y, -0.03 + w * 0.86), 0.0065, WOOD, 5)
    for s in (-1, 1):
        rig.rod((-s * 0.066, 0.01, 0.028), (s * 0.057, 0.08, 0.02), 0.005, WOOD, 5)
        rig.rod((-s * 0.057, 0.08, 0.02), (s * 0.042, 0.17, 0.008), 0.005, WOOD, 5)
    rig.box(0, 0.27, -0.03, 0.09, 0.014, 0.08, WOOD, 0.003)
    for i in range(16):
        a0, a1 = i * math.pi / 8, (i + 1) * math.pi / 8
        rig.rod((math.cos(a0) * 0.042, 0.325 + math.sin(a0) * 0.042, -0.03), (math.cos(a1) * 0.042, 0.325 + math.sin(a1) * 0.042, -0.03), 0.0055, IRON, 5)
        if i % 4 == 0:
            rig.rod((0, 0.325, -0.03), (math.cos(a0) * 0.042, 0.325 + math.sin(a0) * 0.042, -0.03), 0.0035, IRON, 4)
    rig.rod((0, 0.325, 0.012), (0, 0.0, 0.0), 0.003, HOLE, 4)
    rig.box(0, 0, -0.03, 0.1, 0.03, 0.08, HOLE, 0.003)
    rails(rig, 0.02, 0.19)
    cart(rig, 0, 0.12, paint('#d9683e'))
    rig.box(-0.15, 0, -0.03, 0.095, 0.09, 0.1, paint('#c49a68'), 0.003)
    rig.box(-0.15, 0.094, -0.03, 0.12, 0.012, 0.13, paint('#77685c'), 0.003, (0, 0, 0.2))
    rig.box(-0.15, 0, 0.022, 0.032, 0.062, 0.008, DARK, 0.002)

    flume = Model('flume')
    # Canal de lavage de l'or sur chevalets, qui se jette dans un bassin.
    for i in range(4):
        x, y = -0.18 + i * 0.09, 0.17 - i * 0.038
        for s in (-1, 1):
            flume.rod((x, 0, s * 0.045), (x, y, s * 0.016), 0.0065, WOOD2, 5)
    A = math.atan2(0.038, 0.09)
    flume.box(-0.045, 0.107, 0, 0.35, 0.008, 0.052, WOOD, 0.002, (0, 0, -A))
    flume.box(-0.045, 0.114, 0, 0.352, 0.007, 0.038, WATER, 0.001, (0, 0, -A))
    for s in (-1, 1):
        flume.box(-0.045, 0.108, s * 0.026, 0.35, 0.025, 0.007, WOOD2, 0.002, (0, 0, -A))
    flume.rod((0.125, 0.046, 0), (0.15, 0.012, 0), 0.016, WATER, 8)
    flume.lathe(0.165, 0, 0, [(0.075, 0), (0.07, 0.01), (0.055, 0.01)], paint('#c9b083'), 16)
    flume.cyl(0.165, 0.004, 0, 0.056, 0.056, 0.007, WATER, 16)
    for i in range(7):
        a = i * 0.9
        flume.blob(0.165 + math.cos(a) * 0.066, 0.008, math.sin(a) * 0.066, 0.015, STONE if i % 2 else ROCK2, 0.8, i + 1, 0.2)
    for x, z in ((0.19, 0.025), (0.15, 0.035), (0.175, -0.03)):
        flume.blob(x, 0.014, z, 0.009, paint('#ffcf45'), 0.8, 2)
    mound_at = Model('m')
    mound(mound_at, 0.11, 0.16, paint('#a3968a'), paint('#b7aa9c'), 5)
    flume.include(mound_at, (-0.2, 0, -0.03))

    saw = Model('sawmill')
    # Scie de long : la grume sur ses tréteaux, les planches empilées.
    logs(saw, -0.13, -0.05, 3, 0.025, 0.2)
    for x in (-0.01, 0.15):
        for s in (-1, 1):
            saw.rod((x, 0, s * 0.04), (x, 0.085, 0), 0.007, DARK, 6)
    log(saw, (-0.045, 0.105, 0), (0.19, 0.105, 0), 0.026, WOOD)
    saw.box(0.07, 0.07, 0, 0.012, 0.11, 0.004, paint('#c3cad0'), 0.001)
    saw.box(0.07, 0.176, 0, 0.055, 0.009, 0.01, DARK, 0.002)
    for j in range(5):
        for i in range(3):
            saw.box(0.06, j * 0.0125, 0.085 + i * 0.026, 0.19, 0.0105, 0.023, PALE if (i + j) % 2 else paint('#cda26c'), 0.002)
    saw.blob(0.075, 0.004, 0, 0.032, paint('#e8cd98'), 0.35, 3)
    return [barn, ranch, rig, flume, saw]


# ───────── Énergies : la forêt gérée ─────────

def north():
    tower = Model('lookout')
    STEEL = paint('#8d979e')
    for sx in (-1, 1):
        for sz in (-1, 1):
            tower.rod((sx * 0.058, 0, sz * 0.058), (sx * 0.036, 0.24, sz * 0.036), 0.0075, WOOD, 6)
    for i in range(3):
        y0, y1 = 0.01 + i * 0.075, 0.085 + i * 0.075
        a, b = 0.058 - y0 * 0.09, 0.058 - y1 * 0.09
        s = 1 if i % 2 else -1
        for sz in (-1, 1):
            tower.rod((-a * s, y0, sz * a), (b * s, y1, sz * b), 0.004, STEEL, 4)
            tower.rod((sz * a, y0, -a * s), (sz * b, y1, b * s), 0.004, STEEL, 4)
    tower.box(0, 0.238, 0, 0.13, 0.01, 0.13, WOOD2, 0.003)
    tower.box(0, 0.246, 0, 0.085, 0.024, 0.085, paint('#c98f5a'), 0.003)
    tower.box(0, 0.27, 0, 0.08, 0.036, 0.08, paint('#bfe3ea'), 0.003)
    for sx in (-1, 1):
        for sz in (-1, 1):
            tower.box(sx * 0.04, 0.268, sz * 0.04, 0.007, 0.042, 0.007, DARK, 0.001)
            tower.rod((sx * 0.062, 0.245, sz * 0.062), (sx * 0.062, 0.283, sz * 0.062), 0.003, STEEL, 4)
        tower.rod((sx * 0.062, 0.281, -0.062), (sx * 0.062, 0.281, 0.062), 0.003, STEEL, 4)
        tower.rod((-0.062, 0.281, sx * 0.062), (0.062, 0.281, sx * 0.062), 0.003, STEEL, 4)
    tower.lathe(0, 0.306, 0, [(0.076, 0), (0.07, 0.01), (0, 0.045)], paint('#5d7f72'), 4)
    tower.rod((0, 0.35, 0), (0, 0.4, 0), 0.0025, STEEL, 4)
    logs(tower, 0.13, 0.02, 3, 0.019, 0.15, 0.2)
    return [tower]
