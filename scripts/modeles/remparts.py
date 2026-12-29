"""Cités et Remparts : maisons fortes, châteaux et camps, en pierre claire et ardoise."""

import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import decors  # noqa: E402
from atelier import Model, paint, save, team  # noqa: E402

WALL = paint('#cbbda6', 0.1)
STONE = paint('#a3978a')
STONE2 = paint('#857b71')
CAP = paint('#ddd1bc')
TIMBER = paint('#5f4231')
DOOR = paint('#77502f')
IRON = paint('#4a4a52', gloss=0.3)
HOLE = paint('#3a3230')
GLOW = paint('#ffd07a', gloss=0.2, glow=0.8)
FIRE = paint('#ff9f43', glow=0.9)
FIRE2 = paint('#ffd66b', glow=1.0)
GOLD = paint('#f2c14e', gloss=0.5)
SLATE = paint('#6f7884')
SLATE2 = paint('#808995')
# Toiles et bannières du royaume : ocre et crème, jamais la couleur d'un joueur.
CLOTH = paint('#d9a04a')
CLOTH2 = paint('#f4e6c6')

TONES = (1.0, 0.92, 1.05, 0.87, 0.97)


def ashlar(k, x, z, w, d, y0, y1, seed=1, n=7):
    """Quelques pierres apparentes sur les murs d'une salle carrée."""
    rnd = random.Random(seed)
    for i in range(n):
        side = i % 4
        y = y0 + (y1 - y0) * rnd.random()
        u = (rnd.random() - 0.5) * 0.7
        if side in (0, 2):
            k.box(x + u * w, y, z + (d / 2 if side == 0 else -d / 2), 0.034, 0.017, 0.01, STONE, 0, plain=True)
        else:
            k.box(x + (w / 2 if side == 1 else -w / 2), y, z + u * d, 0.01, 0.017, 0.034, STONE, 0, plain=True)


def crown(k, x, y, z, w, d, n=3, size=0.028, h=0.03, p=CAP):
    """Créneaux au bord d'un toit plat rectangulaire."""
    for i in range(n + 1):
        u = (i / n - 0.5)
        for s in (-1, 1):
            k.box(x + u * (w - size), y, z + s * (d - size) / 2, size, h, size, p, 0, plain=True)
            if 0 < i < n:
                k.box(x + s * (w - size) / 2, y, z + u * (d - size), size, h, size, p, 0, plain=True)


def spire(k, x, y, z, r, h, seed=1, rows=4, n=16):
    """Toit en flèche : des rangs d'écailles à la couleur du joueur, un peu creusés vers le bas."""
    rnd = random.Random(seed)
    at = lambda t: (r * (1 - t) ** 1.16, h * t)
    for i in range(rows):
        (r0, y0), (r1, y1) = at(i / rows), at((i + 1) / rows)
        tone = (1.0, 0.86, 0.97, 0.84)[i % 4]
        k.lathe(x, y, z, [(r1 * 0.9, y0 + 0.003), (r0, y0), (r0 + 0.002, y0 + 0.012), (r1 * 1.03 + 0.001, y1 + 0.01)], team(tone), n)
        m = max(5, 11 - i * 2)
        lean = math.atan2(r0 - r1, y1 - y0)
        for j in range(m):
            a = (j + 0.5 * (i % 2)) * 2 * math.pi / m
            q = r0 * 0.7 + r1 * 0.3
            k.box(x + math.sin(a) * (q + 0.003), y + y0 * 0.7 + y1 * 0.3 - 0.014, z + math.cos(a) * (q + 0.003), 2 * math.pi * r0 / m * 0.6, 0.03, 0.009, team(rnd.choice(TONES)), 0.002, (-lean, a, 0), 1, plain=True)
    k.blob(x, y + h + 0.012, z, 0.013, GOLD, 1, 2, 0)


def turret(k, x, z, r, h, roof, seed=1, y=0.0):
    """Tour ronde : pied évasé, encorbellement et flèche."""
    k.lathe(x, y, z, [(r * 1.22, 0), (r * 1.18, 0.02), (r, 0.05), (r * 0.97, h)], WALL, 18)
    rnd = random.Random(seed)
    for _ in range(5):
        a = (rnd.random() - 0.5) * 3.4
        k.box(x + math.sin(a) * r, y + h * (0.2 + 0.55 * rnd.random()), z + math.cos(a) * r, 0.03, 0.016, 0.01, STONE, 0, (0, a, 0), plain=True)
    k.lathe(x, y + h - 0.012, z, [(r * 0.97, 0), (r * 1.2, 0.02), (r * 1.2, 0.05), (r * 0.9, 0.05)], CAP, 18)
    spire(k, x, y + h + 0.036, z, r * 1.42, roof, seed)


def slit(k, x, y, z, a=0.0, w=0.026, h=0.05):
    """Fenêtre étroite sous son arc, allumée."""
    s, c = math.sin(a), math.cos(a)
    k.box(x, y - 0.006, z, w + 0.018, h + 0.014, 0.014, CAP, 0, (0, a, 0), plain=True)
    k.box(x + s * 0.004, y, z + c * 0.004, w, h, 0.013, GLOW, 0, (0, a, 0), plain=True)
    k.box(x + s * 0.011, y, z + c * 0.011, 0.005, h, 0.004, TIMBER, 0, (0, a, 0), plain=True)


def pitched(k, x, z, w, d, eave, rise, seed=1, rows=5, cols=6, over=0.028):
    """Toit à deux pans, raide, tuile par tuile."""
    rnd = random.Random(seed)
    half = w / 2 + over
    top = eave + rise
    drop = rise + 0.03
    ang = math.atan2(drop, half)
    step = math.hypot(half, drop) / rows
    for s in (1, -1):
        for i in range(rows):
            u = (i + 0.5) / rows
            for j in range(cols):
                cz = z - d / 2 + (j + 0.5) * d / cols
                k.box(x + s * half * u, top - drop * u - 0.012, cz, step * 1.25, 0.024, d / cols - 0.003, team(rnd.choice(TONES) * (1 if i % 2 else 0.95)), 0.004, (0, 0, -s * (ang - 0.07)), 1, plain=True)
    k.rod((x, top + 0.008, z - d / 2), (x, top + 0.008, z + d / 2), 0.0185, team(0.74), 10)


def steps(k, x, z, w, eave, rise, thick=0.028, n=3):
    """Pignon à redents, coiffé de dalles claires."""
    high = (rise + 0.004) / n
    for i in range(n):
        ww = (w + 0.012) * (1 - i / n) - 0.004
        k.box(x, eave - 0.015 + i * high, z, ww, high + 0.006, thick, WALL, 0.004)
        k.box(x, eave - 0.015 + (i + 1) * high, z, ww + 0.012, 0.013, thick + 0.014, CAP, 0.003)


def door(k, x, z, w=0.062, h=0.075, y=0.03):
    k.box(x, y, z, w + 0.034, h, 0.02, CAP, 0.004)
    k.rod((x, y + h, z - 0.01), (x, y + h, z + 0.01), (w + 0.034) / 2, CAP, 16)
    k.box(x, y, z + 0.006, w, h, 0.02, DOOR, 0.003)
    k.rod((x, y + h, z - 0.004), (x, y + h, z + 0.016), w / 2, DOOR, 14)
    for yy in (0.25, 0.8):
        k.box(x, y + h * yy, z + 0.017, w * 0.92, 0.007, 0.004, IRON, 0, plain=True)


def flag(k, x, y, z, w=0.09, h=0.045, p=None, pole=0.1):
    p = p or team(1.0)
    k.rod((x, y, z), (x, y + pole, z), 0.0045, TIMBER, 6)
    top = y + pole - 0.004
    k.prism(x, top, z, [(0.003, 0), (w * 0.5, -0.006), (w, -0.002), (w * 0.74, -h * 0.5), (w, -h), (w * 0.5, -h - 0.005), (0.003, -h)], 0.006, p, 0.0)
    k.blob(x, y + pole + 0.004, z, 0.008, GOLD, 1, 2, 0)


# ───────── Colonie : la maison forte ─────────
home = Model('settlement')
HX, W, D, H, R = 0.03, 0.235, 0.26, 0.15, 0.195
F = D / 2
home.box(HX, 0, 0, W + 0.06, 0.04, D + 0.06, STONE, 0.012, seg=2)
home.box(HX, 0.03, 0, W, H, D, WALL, 0.005)
ashlar(home, HX, 0, W, D, 0.05, 0.15, 3, 9)
for s in (-1, 1):
    for zz in (-F, F):
        home.box(HX + s * W / 2, 0.02, zz, 0.04, H * 0.86, 0.04, STONE, 0.01)
pitched(home, HX, 0, W, D - 0.034, H + 0.03, R, 4, over=0.045)
for zz in (-F + 0.004, F - 0.004):
    steps(home, HX, zz, W, H + 0.03, R)
door(home, HX + 0.014, F + 0.002)
slit(home, HX, H + 0.075, F + 0.016, 0, 0.028, 0.05)
for zz in (-0.05, 0.055):
    home.box(HX + W / 2 + 0.001, 0.078, zz, 0.014, 0.066, 0.046, CAP, 0, plain=True)
    home.box(HX + W / 2 + 0.004, 0.085, zz, 0.014, 0.05, 0.03, GLOW, 0, plain=True)
home.box(HX + 0.014, 0, F + 0.045, 0.12, 0.024, 0.05, STONE, 0.007)
turret(home, -0.125, 0.085, 0.054, 0.215, 0.185, 7)
# L'étendard du joueur, au-dessus de la porte.
home.box(HX - 0.066, 0.07, F + 0.01, 0.042, 0.1, 0.01, team(1.0), 0.003)
home.box(HX - 0.066, 0.168, F + 0.012, 0.052, 0.009, 0.014, GOLD, 0.002)
slit(home, -0.118 + math.sin(0.35) * 0.05, 0.15, 0.085 + math.cos(0.35) * 0.05, 0.35, 0.02, 0.042)
home.box(HX + 0.06, 0.27, -0.055, 0.056, 0.15, 0.056, STONE, 0.008)
home.box(HX + 0.06, 0.415, -0.055, 0.072, 0.018, 0.072, CAP, 0.004)
home.marks['flue'] = [HX + 0.06, 0.45, -0.055]

# ───────── Ville : le château ─────────
KX, KZ, KW, KH = 0.03, -0.055, 0.205, 0.335
GZ = 0.125


def castle(name, keep=True):
    """Le château ; sans donjon, sa cour attend la tour d'une métropole."""
    k = Model(name)
    k.box(0, 0, 0, 0.43, 0.035, 0.4, STONE, 0.016, seg=2)
    h = KH if keep else 0.13
    k.box(KX, 0.02, KZ, KW, h, KW, WALL, 0.006)
    for s in (-1, 1):
        for t in (-1, 1):
            k.box(KX + s * KW / 2, 0.02, KZ + t * KW / 2, 0.032, h, 0.032, STONE, 0.008)
    k.box(KX, h + 0.005, KZ, KW + 0.04, 0.03, KW + 0.04, CAP, 0.006)
    crown(k, KX, h + 0.033, KZ, KW + 0.04, KW + 0.04, 3)
    if keep:
        # Le donjon, carré, avec ses créneaux et sa haute toiture.
        ashlar(k, KX, KZ, KW, KW, 0.12, 0.32, 5, 12)
        hip = [(0.158, 0.0), (0.12, 0.06), (0.082, 0.12), (0.044, 0.18), (0.006, 0.24)]
        for i, ((r0, y0), (r1, y1)) in enumerate(zip(hip, hip[1:])):
            k.cyl(KX, h + 0.036 + y0, KZ, r0, r1 * 0.94, y1 - y0 + 0.008, team((1.0, 0.88, 0.98, 0.86)[i]), 4, 0, (0, math.pi / 4, 0))
            k.cyl(KX, h + 0.03 + y0, KZ, r0 + 0.004, r0 + 0.004, 0.011, team(0.8), 4, 0, (0, math.pi / 4, 0))
        flag(k, KX, h + 0.262, KZ, 0.115, 0.058)
        for u in (-0.05, 0.05):
            slit(k, KX + u, 0.245, KZ + KW / 2 + 0.001, 0, 0.026, 0.055)
        k.box(KX, 0.2, KZ + KW / 2 + 0.006, 0.044, 0.12, 0.01, team(1.0), 0.003)
        k.box(KX, 0.318, KZ + KW / 2 + 0.008, 0.054, 0.009, 0.014, GOLD, 0.002)
        k.box(KX + KW / 2 + 0.001, 0.2, KZ, 0.014, 0.07, 0.044, CAP, 0, plain=True)
        k.box(KX + KW / 2 + 0.004, 0.207, KZ, 0.014, 0.054, 0.028, GLOW, 0, plain=True)
    # La porte entre ses deux tours, et la herse.
    k.box(0, 0.02, GZ, 0.2, 0.165, 0.07, WALL, 0.005)
    crown(k, 0, 0.185, GZ, 0.2, 0.07, 4, 0.024, 0.026)
    door(k, 0, GZ + 0.036, 0.07, 0.07, 0.028)
    for u in (-0.021, 0.0, 0.021):
        k.box(u, 0.03, GZ + 0.056, 0.005, 0.09, 0.005, IRON, 0, plain=True)
    for s, seed in ((-1, 3), (1, 8)):
        turret(k, s * 0.14, GZ - 0.005, 0.06, 0.225, 0.2, seed)
        a = s * 0.12
        slit(k, s * 0.14 + math.sin(a) * 0.059, 0.15, GZ - 0.005 + math.cos(a) * 0.059, a, 0.02, 0.044)
    # La haute tour de guet, au fond.
    turret(k, -0.14, -0.12, 0.054, 0.44 if keep else 0.36, 0.2, 11)
    slit(k, -0.14 + math.sin(0.3) * 0.053, 0.34 if keep else 0.27, -0.12 + math.cos(0.3) * 0.053, 0.3, 0.02, 0.046)
    k.box(0.165, 0.03, -0.12, 0.05, 0.3, 0.05, STONE, 0.008)
    k.box(0.165, 0.33, -0.12, 0.064, 0.016, 0.064, CAP, 0.004)
    k.marks['flue'] = [0.165, 0.36, -0.12]
    return k


city = castle('city')
metropolis = castle('metropole', False)

# ───────── Décor ─────────


def brazier(k, x, y, z, s=1.0):
    k.cyl(x, y, z, 0.02 * s, 0.036 * s, 0.026 * s, IRON, 10)
    for i, (dx, dz, r, p) in enumerate(((0, 0, 0.026, FIRE), (0.012, 0.008, 0.018, FIRE2), (-0.012, 0.004, 0.016, FIRE2))):
        k.blob(x + dx * s, y + 0.034 * s + (0.01 * s if i else 0), z + dz * s, r * s, p, 1.35, i + 2, 0.2)


# Tour de guet en pierre, à la lisière du bois.
watch = Model('watch')
watch.lathe(0, 0, 0, [(0.085, 0), (0.08, 0.025), (0.066, 0.05), (0.06, 0.25)], WALL, 16)
for a, y in ((0.2, 0.08), (0.9, 0.16), (-0.7, 0.12), (-0.2, 0.2), (1.7, 0.1), (-1.6, 0.19)):
    watch.box(math.sin(a) * 0.063, y, math.cos(a) * 0.063, 0.032, 0.017, 0.012, STONE, 0.003, (0, a, 0))
watch.lathe(0, 0.24, 0, [(0.06, 0), (0.08, 0.022), (0.08, 0.044), (0, 0.044)], CAP, 16)
for i in range(7):
    a = i * 2 * math.pi / 7
    watch.box(math.sin(a) * 0.071, 0.282, math.cos(a) * 0.071, 0.03, 0.03, 0.018, CAP, 0, (0, a, 0), plain=True)
door(watch, 0, 0.066, 0.034, 0.045, 0.012)
brazier(watch, 0, 0.284, 0, 1.15)

# Chapelle à toit d'ardoise, au milieu des prés.
chapel = Model('chapel')
chapel.box(0, 0, -0.03, 0.15, 0.022, 0.25, STONE, 0.008)
chapel.box(0, 0.015, -0.03, 0.12, 0.105, 0.22, WALL, 0.004)
for s in (-1, 1):
    for i in range(3):
        for j in range(5):
            chapel.box(s * (0.012 + i * 0.024), 0.196 - i * 0.027, -0.12 + j * 0.045, 0.04, 0.012, 0.043, SLATE if (i + j) % 2 else SLATE2, 0.003, (0, 0, -s * 0.84), 1, plain=True)
    for zz in (-0.09, 0.0):
        chapel.box(s * 0.061, 0.045, zz, 0.008, 0.045, 0.022, GLOW, 0.002)
chapel.prism(0, 0, -0.03, [(-0.06, 0.118), (0.06, 0.118), (0, 0.19)], 0.214, WALL, 0.002)
chapel.box(0, 0.01, 0.1, 0.075, 0.2, 0.07, WALL, 0.004)
chapel.box(0, 0.205, 0.1, 0.088, 0.014, 0.082, CAP, 0.003)
chapel.cyl(0, 0.216, 0.1, 0.066, 0.003, 0.12, SLATE, 4, 0, (0, math.pi / 4, 0))
door(chapel, 0, 0.136, 0.032, 0.04, 0.012)
chapel.box(0, 0.145, 0.134, 0.026, 0.032, 0.008, HOLE, 0.003)
chapel.blob(0, 0.158, 0.138, 0.011, GOLD, 1, 2, 0)
chapel.blob(0, 0.342, 0.1, 0.009, GOLD, 1, 2, 0)


def tent(k, x, z, r, h, seed=1, n=10):
    """Pavillon rayé, bannière au sommet."""
    for i in range(n):
        a0, a1 = i * 2 * math.pi / n, (i + 1) * 2 * math.pi / n
        p = CLOTH if i % 2 else CLOTH2
        m = (a0 + a1) / 2
        half = r * math.sin(math.pi / n)
        q = r * math.cos(math.pi / n)
        k.box(x + math.sin(m) * q * 0.97, 0, z + math.cos(m) * q * 0.97, half * 2 + 0.004, h * 0.46, 0.01, p, 0.002, (0, m, 0))
        lean = math.atan2(q, h * 0.56)
        length = math.hypot(q, h * 0.56)
        # Un pan triangulaire, du bord au mât.
        k.prism(x + math.sin(m) * q * 0.52, h * 0.44 + h * 0.28, z + math.cos(m) * q * 0.52, [(-half * 1.12, -length / 2), (half * 1.12, -length / 2), (0, length / 2)], 0.01, p, 0.0, (-lean, m, 0))
    k.box(x + math.sin(0.25) * r, 0, z + math.cos(0.25) * r, 0.045, h * 0.36, 0.012, HOLE, 0.004, (0, 0.25, 0))
    flag(k, x, h * 0.98, z, 0.07, 0.035, CLOTH, 0.075)


# Camp d'entraînement des chevaliers, sur les terres sèches.
camp = Model('camp')
tent(camp, -0.26, -0.06, 0.125, 0.25)
tent(camp, 0.03, -0.15, 0.1, 0.2)
for x in (0.17, 0.33):
    camp.rod((x, 0, -0.06), (x, 0.1, -0.06), 0.008, TIMBER, 6)
camp.rod((0.155, 0.085, -0.06), (0.345, 0.085, -0.06), 0.006, TIMBER, 6)
for i, x in enumerate((0.195, 0.235, 0.275, 0.31)):
    camp.rod((x, 0, -0.035), (x, 0.15 + 0.02 * (i % 2), -0.072), 0.0045, DOOR, 5)
    camp.cyl(x, 0.148 + 0.02 * (i % 2), -0.073, 0.009, 0.001, 0.035, paint('#c9ced6', gloss=0.5), 6)
# La quintaine : un mannequin de paille et son écu.
camp.rod((0.27, 0, 0.16), (0.27, 0.15, 0.16), 0.009, TIMBER, 6)
camp.rod((0.19, 0.115, 0.16), (0.35, 0.115, 0.16), 0.008, TIMBER, 6)
camp.blob(0.27, 0.105, 0.16, 0.036, paint('#d9b567'), 1.3, 3)
camp.blob(0.27, 0.172, 0.16, 0.022, paint('#e3c47c'), 1, 5)
camp.box(0.195, 0.078, 0.172, 0.05, 0.062, 0.012, CLOTH, 0.012)
camp.box(0.195, 0.078, 0.179, 0.012, 0.06, 0.004, CLOTH2, 0.002)
for x, z in ((-0.03, 0.08),):
    for i in range(3):
        a = i * 2.094
        camp.rod((x + math.sin(a) * 0.035, 0, z + math.cos(a) * 0.035), (x, 0.055, z), 0.0055, IRON, 5)
    brazier(camp, x, 0.045, z, 1.25)

save('remparts.bin', [home, city, metropolis, watch, chapel, camp] + decors.classic())
