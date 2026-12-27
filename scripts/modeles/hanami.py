"""Hanami : maison de thé et pagode, toits de tuiles rondes aux coins relevés."""

import math
import os
import sys

import bmesh

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import decors  # noqa: E402
from atelier import Model, paint, save, team  # noqa: E402

PAPER = paint('#fff3da', 0.12)
SHOJI = paint('#fff7e4', glow=0.35)
GLOW = paint('#ffd68a', glow=0.7)
WOOD = paint('#a9774a')
DARKWOOD = paint('#4f382d')
STONE = paint('#aaa79e')
STONE2 = paint('#8f8d86')
LACQUER = paint('#c8432f')
GOLD = paint('#e9b949', gloss=0.55)
PINK = paint('#f5a9c0')
PINK2 = paint('#ffc9d8')
MOSS = paint('#7fa552')


def eave(w, d, h, ridge, u, t, side):
    """Point du toit : `side` pan, `u` de -1 à 1 le long du pan, `t` de 0 (faîte) à 1 (bord)."""
    long = side % 2 == 0
    a, b = (w / 2, d / 2) if long else (d / 2, w / 2)
    crest = ridge / 2 if long else 0.0
    along = u * (crest + (a - crest) * t)
    out = (0.0 if long else ridge / 2) + (b - (0.0 if long else ridge / 2)) * t
    y = h * (1 - t) ** 1.55 + abs(u) ** 3.2 * 0.05 * t * t
    x, z = [(along, out), (out, -along), (-along, -out), (-out, along)][side]
    return (x, y, z)


def roof(k, x, y, z, w, d, h, ridge, ribs=7, curl=True):
    """Croupe creusée, coins relevés, rangs de tuiles rondes et arêtiers sombres."""
    bm = bmesh.new()
    U, T = 8, 5
    for side in range(4):
        grid = [[bm.verts.new(eave(w, d, h, ridge, -1 + 2 * i / U, j / T, side)) for i in range(U + 1)] for j in range(T + 1)]
        low = [bm.verts.new((p[0] * 0.97, p[1] - 0.022, p[2] * 0.97)) for p in (eave(w, d, h, ridge, -1 + 2 * i / U, 1, side) for i in range(U + 1))]
        inner = [bm.verts.new((p[0] * 0.5, -0.004, p[2] * 0.5)) for p in (eave(w, d, h, ridge, -1 + 2 * i / U, 1, side) for i in range(U + 1))]
        rows = grid + [low, inner]
        for a, b in zip(rows, rows[1:]):
            for i in range(U):
                bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0008)
    k._add(bm, team(0.95), (x, y, z), smooth=50, cut=9)
    for side in range(4):
        n = ribs if side % 2 == 0 else max(3, round(ribs * d / w) - (1 if ridge else 0))
        for i in range(n):
            u = -1 + 2 * (i + 0.5) / n
            pts = [eave(w, d, h, ridge, u, t, side) for t in (0.1 + 0.25 * abs(u), 0.55, 1.0)]
            for p, q in zip(pts, pts[1:]):
                k.rod((x + p[0], y + p[1] + 0.003, z + p[2]), (x + q[0], y + q[1] + 0.003, z + q[2]), 0.0072, team(0.82), 4, bare=True)
            e = pts[-1]
            k.rod((x + e[0] * 0.985, y + e[1], z + e[2] * 0.985), (x + e[0] * 1.012, y + e[1], z + e[2] * 1.012), 0.0105, team(1.08), 5)
    for side in (0, 2):
        for u in (-1, 1):
            pts = [eave(w, d, h, ridge, u, t, side) for t in (0.0, 0.35, 0.7, 1.0)]
            for p, q in zip(pts, pts[1:]):
                k.rod((x + p[0], y + p[1] + 0.006, z + p[2]), (x + q[0], y + q[1] + 0.006, z + q[2]), 0.0115, team(0.62), 5, bare=True)
    if ridge:
        k.box(x, y + h - 0.004, z, ridge + 0.03, 0.03, 0.026, team(0.62), 0.007)
        for s in (-1, 1):
            k.box(x + s * (ridge / 2 + 0.014), y + h + 0.004, z, 0.018, 0.045, 0.032, team(0.55), 0.005)


def lantern(k, x, y, z):
    k.rod((x, y, z), (x, y + 0.02, z), 0.003, DARKWOOD, 5)
    k.lathe(x, y - 0.036, z, [(0.009, 0), (0.017, 0.01), (0.017, 0.026), (0.009, 0.036)], paint('#f4654a', glow=0.6), 10)


def blossom(k, x, z, h=0.15, r=0.05):
    k.rod((x, 0, z), (x + 0.012, h * 0.7, z), 0.009, DARKWOOD, 6)
    for i, (dx, dy, dz, s) in enumerate(((0.01, 0, 0, 1), (0.045, -0.02, 0.02, 0.68), (-0.035, -0.012, 0.022, 0.72), (0.005, 0.03, -0.02, 0.7))):
        k.blob(x + dx, h + dy, z + dz, r * s, PINK if i % 2 == 0 else PINK2, 0.85, i + 2)


# ── Colonie : maison de thé ──
home = Model('settlement')
for sx in (-1, 0, 1):
    for sz in (-1, 1):
        home.cyl(sx * 0.14, 0, sz * 0.115, 0.02, 0.017, 0.036, STONE2, 8)
home.box(0, 0.032, 0, 0.36, 0.02, 0.32, WOOD, 0.005)
home.box(0, 0.05, -0.012, 0.27, 0.135, 0.21, PAPER, 0.004)
for sx in (-1, 1):
    for sz in (-1, 1):
        home.box(sx * 0.135, 0.05, -0.012 + sz * 0.105, 0.02, 0.14, 0.02, DARKWOOD, 0.003)
        home.box(sx * 0.165, 0.05, sz * 0.14, 0.013, 0.14, 0.013, DARKWOOD, 0.002)
F = 0.094
for i, x in enumerate((-0.092, -0.031, 0.031, 0.092)):
    home.box(x, 0.056, F, 0.056, 0.115, 0.01, GLOW if i in (1,) else SHOJI, 0.002)
    for yy in (0.092, 0.132):
        home.box(x, yy, F + 0.006, 0.056, 0.005, 0.004, DARKWOOD, 0.001)
for x in (-0.123, -0.0615, 0, 0.0615, 0.123):
    home.box(x, 0.05, F + 0.003, 0.008, 0.13, 0.012, DARKWOOD, 0.002)
roof(home, 0, 0.18, 0, 0.47, 0.41, 0.185, 0.13, 8)
lantern(home, 0.15, 0.15, 0.155)
lantern(home, -0.15, 0.15, 0.155)
home.box(0, 0.0, 0.19, 0.1, 0.026, 0.05, STONE, 0.008)
blossom(home, -0.235, 0.1, 0.14, 0.045)

# ── Ville : pagode à trois toits ──
city = Model('city')
city.box(0, 0, 0, 0.42, 0.03, 0.42, STONE, 0.01, seg=2)
city.box(0, 0.028, 0, 0.35, 0.026, 0.35, STONE2, 0.008)
for i in range(3):
    city.box(0, 0.002 + i * 0.014, 0.225 - i * 0.017, 0.11, 0.016, 0.03, STONE, 0.004)
y = 0.052
for lvl, w in enumerate((0.24, 0.19, 0.145)):
    h = 0.13 if lvl == 0 else 0.095
    city.box(0, y, 0, w, h + 0.02, w, PAPER, 0.003)
    for sx in (-1, 1):
        for sz in (-1, 1):
            city.box(sx * w / 2, y, sz * w / 2, 0.021, h + 0.015, 0.021, LACQUER, 0.003)
    for a in (0, 1, 3):
        rot = a * math.pi / 2
        px, pz = math.sin(rot) * w / 2, math.cos(rot) * w / 2
        city.box(px, y + 0.014, pz, w * 0.42, h * 0.72, 0.012, GLOW if a == 0 else SHOJI, 0.002, (0, rot, 0))
        city.box(px * 1.03, y + 0.014, pz * 1.03, 0.007, h * 0.72, 0.012, DARKWOOD, 0.001, (0, rot, 0))
    if lvl:
        # Galerie laquée.
        for a in range(4):
            rot = a * math.pi / 2
            r = w / 2 + 0.022
            city.box(math.sin(rot) * r, y + 0.026, math.cos(rot) * r, w + 0.05, 0.009, 0.008, LACQUER, 0.002, (0, rot, 0))
    y += h
    s = w + (0.215 if lvl == 0 else 0.19)
    roof(city, 0, y, 0, s, s, 0.115 if lvl < 2 else 0.15, 0, 7 - lvl)
    y += 0.048 if lvl < 2 else 0.13
city.cyl(0, y, 0, 0.022, 0.016, 0.02, GOLD, 12)
city.rod((0, y, 0), (0, y + 0.15, 0), 0.006, GOLD, 6)
for j in range(4):
    city.cyl(0, y + 0.034 + j * 0.022, 0, 0.022 - j * 0.0035, 0.022 - j * 0.0035, 0.008, GOLD, 12)
city.blob(0, y + 0.152, 0, 0.0125, GOLD, 1.2, 2, 0)
for x in (-0.17, 0.17):
    city.cyl(x, 0.03, 0.185, 0.013, 0.01, 0.05, STONE2, 8)
    city.box(x, 0.08, 0.185, 0.032, 0.026, 0.032, GLOW, 0.004)
    city.lathe(x, 0.104, 0.185, [(0.032, 0), (0.012, 0.018), (0, 0.026)], STONE2, 8)
blossom(city, 0.245, 0.06, 0.17, 0.05)

save('hanami.bin', [home, city] + decors.spring())
