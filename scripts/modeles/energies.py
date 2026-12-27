"""Énergies : un village d'aujourd'hui, bois clair, grandes vitres, toits qui penchent vers le soleil."""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import decors  # noqa: E402
from atelier import Model, paint, save, team  # noqa: E402

LARCH = paint('#d9a566')
LARCH2 = paint('#c08a4e')
CREAM = paint('#f7ecd6', 0.42)
CONCRETE = paint('#c9c7bf')
DARK = paint('#46505a')
GLASS = paint('#2f6f8d', gloss=0.85)
WARM = paint('#ffd987', gloss=0.25, glow=0.75)
CELL = paint('#14305f', gloss=0.5)
CELL2 = paint('#1b3d75', gloss=0.5)
STEEL = paint('#eef2f1', gloss=0.35)
MOSS = paint('#7fae4a')
LEAF = paint('#5f9a45')
LEAF2 = paint('#88b84f')
BRICK = paint('#a5583f')

TILT = 0.5  # pente des toits, vers le joueur


def pitch(k, x, z, w, d, low, over=0.038, thick=0.036, ribs=4):
    """Toit d'une seule pente en tôle à joints debout, à la couleur du joueur. Rend la hauteur au faîte."""
    run = d + 2 * over
    slope = run / math.cos(TILT)
    rise = run * math.tan(TILT)
    cy = low + rise / 2 - over * math.tan(TILT)
    k.box(x, cy - thick / 2, z, w + 2 * over, thick, slope, team(1.0, 0.1), 0.012, (TILT, 0, 0), 2, plain=True)
    up = (0, math.cos(TILT), math.sin(TILT))
    for i in range(ribs):
        rx = x + (i / (ribs - 1) - 0.5) * (w + over * 1.3)
        k.box(rx, cy + up[1] * (thick / 2 + 0.003) - 0.005, z + up[2] * (thick / 2 + 0.003), 0.011, 0.012, slope - 0.02, team(0.8), 0.003, (TILT, 0, 0), 1, plain=True)
    # Rive de bois sous le toit.
    k.box(x, cy - thick - 0.008, z, w + over, 0.016, slope - 0.03, LARCH2, 0.004, (TILT, 0, 0), 1)
    return cy


def wedge(k, x, z, w, d, low, p):
    """Murs sous le toit : le mur du fond est plus haut."""
    k.prism(x, 0.02, z, [(-d / 2, 0), (d / 2, 0), (d / 2, low - 0.03), (-d / 2, low - 0.03 + d * math.tan(TILT))], w, p, 0.008, axis='x')


def cells(k, x, z, w, d, low, cols, rows, over=0.038):
    """Panneaux posés sur le toit : un cadre à la couleur du joueur, des cellules qui reflètent le ciel."""
    run = d + 2 * over
    cy = low + run * math.tan(TILT) / 2 - over * math.tan(TILT)
    slope = run / math.cos(TILT)
    n = (math.cos(TILT), math.sin(TILT))
    along = (-math.sin(TILT), math.cos(TILT))
    pw, pd = (w - 0.004) / cols, (slope - 0.075) / rows
    for i in range(cols):
        for j in range(rows):
            px = x + (i - (cols - 1) / 2) * pw
            s = (j - (rows - 1) / 2) * pd
            y = cy + n[0] * 0.034 + along[0] * s
            z2 = z + n[1] * 0.034 + along[1] * s
            k.box(px, y - 0.008, z2, pw - 0.008, 0.016, pd - 0.008, STEEL, 0.002, (TILT, 0, 0), 1, plain=True)
            k.box(px, y + n[0] * 0.007 - 0.006, z2 + n[1] * 0.007, pw - 0.022, 0.012, pd - 0.022, CELL if (i + j) % 2 else CELL2, 0.002, (TILT, 0, 0), 1, plain=True)


def tree(k, x, z, h=0.12, r=0.045):
    k.rod((x, 0, z), (x, h * 0.6, z), 0.007, LARCH2, 6)
    k.blob(x, h, z, r, LEAF, 1.1, 3)
    k.blob(x + r * 0.45, h - r * 0.4, z + r * 0.4, r * 0.62, LEAF2, 1, 5)


# ── Colonie : maison solaire ──
HOME = dict(x=-0.02, z=-0.01, w=0.3, d=0.27, low=0.185)
home = Model('settlement')
home.box(0.02, 0, 0.01, 0.46, 0.024, 0.38, CONCRETE, 0.008)
home.box(0.0, 0.02, 0.165, 0.36, 0.012, 0.075, LARCH, 0.003)
wedge(home, HOME['x'], HOME['z'], HOME['w'], HOME['d'], HOME['low'], CREAM)
pitch(home, **HOME)
f = HOME['z'] + HOME['d'] / 2
# Façade vitrée : menuiseries sombres, une pièce allumée.
home.box(HOME['x'], 0.03, f, 0.27, 0.118, 0.012, DARK, 0.003)
for i, p in enumerate((GLASS, WARM, WARM, GLASS)):
    home.box(HOME['x'] - 0.096 + i * 0.064, 0.038, f + 0.004, 0.054, 0.102, 0.012, p, 0.002)
# Bardage de bois sur le pignon visible.
for i in range(6):
    home.box(HOME['x'] + HOME['w'] / 2 + 0.003, 0.03, f - 0.025 - i * 0.043, 0.012, 0.13 + (i + 0.5) * 0.043 * math.tan(TILT), 0.035, LARCH if i % 2 else LARCH2, 0.003)
# Annexe au toit planté.
home.box(0.19, 0.02, 0.05, 0.12, 0.1, 0.16, LARCH, 0.006)
home.box(0.19, 0.12, 0.05, 0.145, 0.026, 0.185, team(0.95), 0.007)
home.box(0.19, 0.137, 0.05, 0.118, 0.014, 0.158, MOSS, 0.006)
for x, z, r, p in ((0.165, 0.02, 0.022, LEAF), (0.21, 0.07, 0.026, LEAF2), (0.18, 0.1, 0.017, LEAF)):
    home.blob(x, 0.155, z, r, p, 0.8)
home.box(0.19, 0.03, 0.131, 0.05, 0.075, 0.01, team(0.7), 0.003)
tree(home, -0.215, 0.1, 0.13, 0.044)

home_sun = Model('settlement-sun')
cells(home_sun, **HOME, cols=4, rows=3)

# ── Ville : écoquartier, une tour en terrasses et sa halle ──
TOWER = dict(x=-0.125, z=-0.05, w=0.19, d=0.2, low=0.5)
HALL = dict(x=0.125, z=0.0, w=0.225, d=0.25, low=0.215)
city = Model('city')
city.box(0, 0, 0.01, 0.62, 0.024, 0.42, CONCRETE, 0.008)
wedge(city, TOWER['x'], TOWER['z'], TOWER['w'], TOWER['d'], TOWER['low'], CREAM)
pitch(city, **TOWER, ribs=3)
fz = TOWER['z'] + TOWER['d'] / 2
sx = TOWER['x'] + TOWER['w'] / 2
for lvl in range(4):
    y = 0.035 + lvl * 0.112
    # Balcon à la couleur du joueur, jardinière, et les vitres derrière.
    city.box(TOWER['x'], y + 0.004, fz + 0.002, 0.165, 0.082, 0.012, DARK, 0.003)
    for i in range(3):
        city.box(TOWER['x'] - 0.052 + i * 0.052, y + 0.009, fz + 0.006, 0.044, 0.072, 0.012, WARM if (lvl * 2 + i) % 3 == 0 else GLASS, 0.002)
    if lvl:
        city.box(TOWER['x'], y - 0.018, fz + 0.027, 0.2, 0.018, 0.062, team(0.96), 0.005)
        city.box(TOWER['x'], y, fz + 0.053, 0.2, 0.026, 0.01, team(1.0), 0.003)
        for i in range(3):
            city.blob(TOWER['x'] - 0.066 + i * 0.066 + (lvl % 2) * 0.012, y + 0.026, fz + 0.046, 0.019, LEAF if (i + lvl) % 2 else LEAF2, 0.8)
    for i in range(3):
        city.box(sx + 0.002, y, fz - 0.035 - i * 0.06, 0.01, 0.095, 0.05, LARCH if (i + lvl) % 2 else LARCH2, 0.003)
wedge(city, HALL['x'], HALL['z'], HALL['w'], HALL['d'], HALL['low'], CREAM)
pitch(city, **HALL, ribs=4)
hz = HALL['z'] + HALL['d'] / 2
city.box(HALL['x'], 0.03, hz, 0.205, 0.145, 0.012, DARK, 0.003)
for i, p in enumerate((GLASS, WARM, WARM, GLASS)):
    city.box(HALL['x'] - 0.072 + i * 0.048, 0.037, hz + 0.004, 0.04, 0.128, 0.012, p, 0.002)
for i in range(5):
    city.box(HALL['x'] + HALL['w'] / 2 + 0.003, 0.03, hz - 0.025 - i * 0.047, 0.012, 0.155 + (i + 0.5) * 0.047 * math.tan(TILT), 0.039, LARCH if i % 2 else LARCH2, 0.003)
tree(city, 0.27, 0.165, 0.12, 0.04)
tree(city, -0.265, 0.13, 0.15, 0.048)
city.box(0.02, 0.02, 0.19, 0.2, 0.024, 0.035, LARCH, 0.004)
for i in range(4):
    city.blob(-0.05 + i * 0.047, 0.05, 0.19, 0.02, LEAF2 if i % 2 else LEAF, 0.8)

city_sun = Model('city-sun')
cells(city_sun, **HALL, cols=3, rows=3)
cells(city_sun, **TOWER, cols=3, rows=2)

# ── Centrale à charbon ──
coal = Model('coal')
coal.box(0, 0, 0, 0.36, 0.026, 0.28, CONCRETE, 0.008)
coal.box(-0.06, 0.02, -0.01, 0.2, 0.14, 0.19, BRICK, 0.006)
for x in (-0.15, -0.09, -0.03, 0.03):
    coal.box(x, 0.02, 0.087, 0.018, 0.145, 0.012, paint('#8b4632'), 0.003)
for i in range(3):
    x = -0.127 + i * 0.067
    coal.prism(x, 0.158, -0.01, [(-0.034, 0), (0.034, 0), (0.034, 0.012), (-0.026, 0.07), (-0.034, 0.07)], 0.215, team(1 if i % 2 == 0 else 0.93, 0.1), 0.005)
    coal.box(x + 0.03, 0.05, 0.088, 0.036, 0.06, 0.01, paint('#ffb04a', glow=0.8), 0.002)
CX, CZ = 0.098, -0.06
coal.lathe(CX, 0.02, CZ, [(0.052, 0), (0.05, 0.03), (0.04, 0.05), (0.034, 0.24), (0.029, 0.44), (0.037, 0.445), (0.037, 0.47), (0.022, 0.47), (0.02, 0.4)], paint('#9c4f38'), 18)
for y, r in ((0.33, 0.0345), (0.41, 0.0325)):
    coal.cyl(CX, y, CZ, r + 0.002, r, 0.036, team(), 18, 0.003)
# Tas de charbon et tapis roulant.
for x, z, r in ((0.12, 0.08, 0.05), (0.075, 0.105, 0.032), (0.155, 0.105, 0.028), (0.15, 0.045, 0.026)):
    coal.blob(x, 0.03, z, r, paint('#2c2a30', gloss=0.25), 0.8, int(r * 1000), 0.25)
coal.box(0.055, 0.075, 0.085, 0.13, 0.012, 0.034, DARK, 0.003, (0, 0, -0.75))
coal.marks['flue'] = [CX, 0.5, CZ]

# ── Éolienne : mât, puis rotor à part, qui tourne ──
HUB = 0.6
mast = Model('mast')
mast.cyl(0, 0, 0, 0.12, 0.112, 0.02, MOSS, 20, 0.006)
mast.cyl(0, 0.015, 0, 0.05, 0.042, 0.026, CONCRETE, 18, 0.006)
mast.lathe(0, 0.03, 0, [(0.029, 0), (0.021, 0.25), (0.015, HUB - 0.05), (0.0, HUB - 0.045)], STEEL, 14)
for y in (0.12, 0.2):
    mast.cyl(0, y, 0, 0.0275 - (y - 0.12) * 0.03, 0.026 - (y - 0.12) * 0.03, 0.045, team(), 14, 0.002)
mast.box(0, HUB - 0.03, -0.02, 0.056, 0.058, 0.13, team(1, 0.2), 0.018, seg=3)
mast.box(0.07, 0.015, 0.05, 0.04, 0.05, 0.035, team(0.9), 0.006)
for x, z, r in ((-0.07, 0.05, 0.024), (-0.045, 0.078, 0.017), (0.02, 0.09, 0.015)):
    mast.blob(x, 0.028, z, r, LEAF if r > 0.02 else LEAF2, 0.8)
mast.marks['hub'] = [0, HUB, 0.062]

rotor = Model('rotor')
rotor.marks['air'] = 1
rotor.lathe(0, 0, 0, [(0.028, -0.018), (0.03, 0), (0.022, 0.02), (0, 0.032)], team(1, 0.2), 16)
rotor.parts[-1] = (rotor.parts[-1][0], __import__('mathutils').Matrix.Rotation(math.pi / 2, 4, 'X'), *rotor.parts[-1][2:])
for i in range(3):
    a = i * 2 * math.pi / 3
    blade = [(-0.01, 0.015), (0.012, 0.015), (0.03, 0.06), (0.024, 0.15), (0.01, 0.31), (0.0, 0.325), (-0.009, 0.31), (-0.012, 0.1)]
    rotor.prism(0, 0, 0.004, blade, 0.012, STEEL, 0.004, (0, 0, a))
    tip = [(-0.0105, 0.225), (0.0195, 0.225), (0.0115, 0.3), (0.001, 0.328), (-0.0105, 0.3)]
    rotor.prism(0, 0, 0.004, tip, 0.016, team(), 0.003, (0, 0, a))

# ───────────── Décor des cases ─────────────
SOIL = paint('#8a5a3a')
YELLOW = paint('#f2b52c')
TYRE = paint('#34343a')

# Grange moderne, bardage gris-vert et toit de zinc, avec ses deux silos.
barn = Model('barn')
barn.box(0, 0, 0, 0.26, 0.1, 0.18, paint('#6f8f86'), 0.005)
for i in range(6):
    barn.box(-0.11 + i * 0.044, 0, 0.091, 0.008, 0.1, 0.006, paint('#5b796f'), 0.001)
barn.prism(0, 0.098, 0, [(-0.1, 0), (0.1, 0), (0.0, 0.07)], 0.255, paint('#6f8f86'), 0.003, axis='x')
for s in (1, -1):
    barn.box(0, 0.128, s * 0.055, 0.285, 0.012, 0.135, paint('#c4ccd0', gloss=0.25), 0.004, (s * 0.61, 0, 0), 1, plain=True)
barn.box(0.02, 0, 0.092, 0.08, 0.078, 0.01, paint('#f3efe4'), 0.003)
for x, h in ((0.175, 0.2), (0.235, 0.16)):
    barn.lathe(x, 0, -0.03, [(0.036, 0), (0.036, h), (0.02, h + 0.022), (0, h + 0.028)], paint('#dfe5e6', gloss=0.3), 14)

tractor = Model('tractor')
tractor.box(0.02, 0.035, 0, 0.1, 0.04, 0.045, paint('#3f8f58'), 0.008)
tractor.box(-0.03, 0.05, 0, 0.05, 0.05, 0.055, paint('#3f8f58'), 0.006)
tractor.box(-0.028, 0.085, 0, 0.045, 0.034, 0.05, GLASS, 0.005)
tractor.box(-0.028, 0.117, 0, 0.058, 0.01, 0.062, paint('#f6f1e2'), 0.003)
tractor.rod((0.045, 0.07, 0), (0.045, 0.115, 0), 0.004, TYRE, 6)
for z in (-0.038, 0.038):
    for x, r in ((-0.035, 0.034), (0.052, 0.021)):
        tractor.rod((x, r, z - 0.01), (x, r, z + 0.01), r, TYRE, 14)
        tractor.rod((x, r, z - 0.012), (x, r, z + 0.012), r * 0.45, YELLOW, 10)
tractor.box(-0.085, 0.008, 0, 0.02, 0.018, 0.13, paint('#c4483a'), 0.003)

digger = Model('digger')
for z in (-0.045, 0.045):
    digger.box(0, 0, z, 0.15, 0.036, 0.034, TYRE, 0.014, seg=2)
digger.box(-0.012, 0.04, 0, 0.13, 0.05, 0.1, YELLOW, 0.01)
digger.box(0.01, 0.085, 0.022, 0.055, 0.052, 0.045, GLASS, 0.005)
digger.box(0.01, 0.135, 0.022, 0.064, 0.009, 0.054, YELLOW, 0.003)
digger.box(-0.065, 0.06, 0, 0.035, 0.04, 0.09, DARK, 0.008)
digger.rod((0.04, 0.07, -0.02), (0.12, 0.19, -0.02), 0.012, YELLOW, 6)
digger.rod((0.12, 0.19, -0.02), (0.19, 0.08, -0.02), 0.01, YELLOW, 6)
digger.prism(0.185, 0.045, -0.02, [(-0.03, 0.035), (0.02, 0.035), (0.012, -0.005), (-0.02, -0.012)], 0.05, DARK, 0.004)

pylon = Model('pylon')
for sx in (-1, 1):
    for sz in (-1, 1):
        pylon.rod((sx * 0.052, 0, sz * 0.052), (sx * 0.012, 0.36, sz * 0.012), 0.0062, paint('#8d979e'), 5)
for i in range(4):
    y0, y1 = 0.02 + i * 0.075, 0.095 + i * 0.075
    a, b = 0.052 - y0 * 0.111, 0.052 - y1 * 0.111
    for sz in (-1, 1):
        s = 1 if i % 2 else -1
        pylon.rod((-a * s, y0, sz * a), (b * s, y1, sz * b), 0.004, paint('#a5aeb4'), 4)
        pylon.rod((sz * a, y0, -a * s), (sz * b, y1, b * s), 0.004, paint('#a5aeb4'), 4)
for y, w in ((0.27, 0.13), (0.34, 0.09)):
    pylon.box(0, y, 0, w * 2, 0.012, 0.014, paint('#8d979e'), 0.002)
    for s in (-1, 1):
        pylon.rod((s * (w - 0.008), y - 0.028, 0), (s * (w - 0.008), y, 0), 0.0065, paint('#7fc3b5'), 5)

save('energies.bin', [home, home_sun, city, city_sun, coal, mast, rotor, barn, tractor, digger, pylon] + decors.north())
