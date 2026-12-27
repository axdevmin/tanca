"""Grande traversée : rondins, bardeaux et château d'eau, au bord d'une piste."""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import decors  # noqa: E402
from atelier import Model, paint, save, team  # noqa: E402

LOG = paint('#a8703f')
LOG2 = paint('#95602f')
END = paint('#e0b57c')
PLANK = paint('#c9965c')
PLANK2 = paint('#b9834a')
BEAM = paint('#6b4429')
STONE = paint('#b5a896')
STONE2 = paint('#9c8f80')
CREAM = paint('#f4e2bd', 0.4)
WARM = paint('#ffd27a', glow=0.75, gloss=0.2)
DARK = paint('#4a3021')
IRON = paint('#5d5a5a', gloss=0.3)
HAY = paint('#e7bf5a')


def shingles(k, x, z, w, d, eave, rise, over=0.05, rows=4, back=True):
    """Toit à deux pans, faîte dans la largeur ; les rangs de bardeaux se recouvrent."""
    half = d / 2 + over
    a = math.atan2(rise, d / 2)
    slope = half / math.cos(a)
    step = slope / rows
    top = eave + rise
    for s in (1, -1) if back else (1,):
        for i in range(rows):
            c = (i + 0.5) * step
            y = top - math.sin(a) * c + 0.012 + (rows - i) * 0.0015
            k.box(x, y - 0.0125, z + s * math.cos(a) * c, w + 2 * over - (i % 2) * 0.006, 0.025, step * 1.22, team(1.0 if i % 2 == 0 else 0.86), 0.007, (s * (a - 0.06), 0, 0), 1, plain=True)
    k.rod((x - w / 2 - over - 0.005, top + 0.018, z), (x + w / 2 + over + 0.005, top + 0.018, z), 0.017, team(0.72), 8)


def logs(k, x, z, w, d, h, n=6):
    """Murs de rondins, qui se croisent aux angles."""
    r = h / n / 2
    k.box(x, 0.02, z, w - r, h, d - r, LOG2, 0.004)
    for i in range(n):
        y = 0.02 + r + i * 2 * r
        for s in (1, -1):
            p = LOG if i % 2 else LOG2
            k.rod((x - w / 2 - 0.022, y, z + s * (d / 2 - r / 2)), (x + w / 2 + 0.022, y, z + s * (d / 2 - r / 2)), r * 1.06, p, 8)
            k.rod((x + s * (w / 2 - r / 2), y + r * 0.4, z - d / 2 - 0.022), (x + s * (w / 2 - r / 2), y + r * 0.4, z + d / 2 + 0.022), r * 1.02, p, 8)


def barrel(k, x, y, z, r=0.032, h=0.07):
    k.lathe(x, y, z, [(r * 0.84, 0), (r, h * 0.3), (r, h * 0.7), (r * 0.84, h)], PLANK2, 12)
    for f in (0.2, 0.72):
        k.cyl(x, y + h * f, z, r * 1.03, r * 1.03, h * 0.1, IRON, 12)


def window(k, x, y, z, w=0.05, h=0.055):
    k.box(x, y, z, w + 0.016, h + 0.016, 0.014, BEAM, 0.003)
    k.box(x, y + 0.008, z + 0.004, w, h, 0.012, WARM, 0.002)
    k.box(x, y + 0.008, z + 0.011, 0.006, h, 0.006, BEAM, 0.001)


# ── Colonie : cabane en rondins, auvent et réserve d'eau ──
home = Model('settlement')
home.box(0, 0, 0.02, 0.42, 0.022, 0.4, STONE2, 0.008)
logs(home, 0, -0.03, 0.32, 0.24, 0.16)
for s in (1, -1):
    home.prism(s * 0.146, 0.18, -0.03, [(-0.12, 0), (0.12, 0), (0, 0.135)], 0.02, PLANK, 0.003, axis='x')
shingles(home, 0, -0.03, 0.32, 0.24, 0.175, 0.14)
# Auvent sur quatre poteaux.
for x in (-0.17, -0.06, 0.06, 0.17):
    home.rod((x, 0.02, 0.19), (x, 0.135, 0.19), 0.009, BEAM, 6)
home.box(0, 0.128, 0.19, 0.38, 0.016, 0.018, BEAM, 0.003)
home.box(0, 0.146, 0.158, 0.4, 0.018, 0.1, team(0.93), 0.005, (0.26, 0, 0), 1, plain=True)
home.box(0, 0.02, 0.155, 0.38, 0.012, 0.1, PLANK, 0.003)
home.box(-0.03, 0.03, 0.098, 0.07, 0.105, 0.014, DARK, 0.004)
window(home, 0.085, 0.07, 0.098)
window(home, -0.115, 0.07, 0.098, 0.036)
home.box(0.115, 0.02, -0.1, 0.075, 0.36, 0.07, STONE, 0.012, seg=2)
home.box(0.115, 0.37, -0.1, 0.092, 0.024, 0.087, STONE2, 0.006)
barrel(home, 0.205, 0.02, 0.1, 0.036, 0.08)
for i, (x, y) in enumerate(((-0.215, 0.02), (-0.215, 0.05), (-0.245, 0.02))):
    home.rod((x, y + 0.016, -0.06), (x, y + 0.016, 0.07), 0.0155, END if i == 1 else LOG, 7)
home.marks['flue'] = [0.115, 0.4, -0.1]

# ── Ville : le relais à étage, son balcon et le château d'eau ──
city = Model('city')
city.box(0.0, 0, 0.02, 0.66, 0.022, 0.42, STONE2, 0.008)
X = 0.09
city.box(X, 0.02, -0.03, 0.34, 0.31, 0.24, CREAM, 0.006)
for s in (1, -1):
    city.prism(X + s * 0.16, 0.33, -0.03, [(-0.12, 0), (0.12, 0), (0, 0.12)], 0.02, CREAM, 0.003, axis='x')
for y in (0.02, 0.17, 0.318):
    city.box(X, y, -0.03, 0.356, 0.018, 0.256, BEAM, 0.004)
for sx in (-1, 1):
    for sz in (-1, 1):
        city.box(X + sx * 0.166, 0.02, -0.03 + sz * 0.116, 0.022, 0.31, 0.022, BEAM, 0.004)
shingles(city, X, -0.03, 0.34, 0.24, 0.33, 0.125, rows=4)
# Balcon : plancher et garde-corps à la couleur du joueur.
city.box(X, 0.168, 0.135, 0.38, 0.018, 0.1, PLANK, 0.004)
for i in range(4):
    x = X - 0.18 + i * 0.12
    city.rod((x, 0.02, 0.175), (x, 0.17, 0.175), 0.01, BEAM, 6)
city.box(X, 0.232, 0.178, 0.386, 0.016, 0.016, team(0.95), 0.004)
for i in range(11):
    city.box(X - 0.18 + i * 0.036, 0.186, 0.178, 0.012, 0.048, 0.008, team(), 0.002)
city.box(X, 0.02, 0.135, 0.38, 0.012, 0.1, PLANK2, 0.003)
city.box(X, 0.03, 0.093, 0.09, 0.115, 0.014, DARK, 0.004)
for x in (-0.115, 0.115):
    window(city, X + x, 0.06, 0.093)
for x in (-0.115, 0.0, 0.115):
    window(city, X + x, 0.215, 0.093, 0.05, 0.062)
city.box(X + 0.13, 0.33, -0.1, 0.06, 0.2, 0.06, STONE, 0.01)
city.box(X + 0.13, 0.525, -0.1, 0.076, 0.022, 0.076, STONE2, 0.005)
# Château d'eau : cuve cerclée, chapeau à la couleur du joueur.
WX, WZ = -0.215, -0.02
for sx in (-1, 1):
    for sz in (-1, 1):
        city.rod((WX + sx * 0.085, 0.02, WZ + sz * 0.085), (WX + sx * 0.06, 0.31, WZ + sz * 0.06), 0.011, BEAM, 6)
for sz in (-1, 1):
    city.rod((WX - 0.08, 0.06, WZ + sz * 0.08), (WX + 0.066, 0.25, WZ + sz * 0.066), 0.007, LOG, 5)
city.cyl(WX, 0.3, WZ, 0.108, 0.108, 0.02, PLANK, 16, 0.003)
city.lathe(WX, 0.32, WZ, [(0.092, 0), (0.1, 0.05), (0.1, 0.12), (0.094, 0.17)], PLANK2, 18)
for y in (0.345, 0.4, 0.455):
    city.cyl(WX, y, WZ, 0.1025, 0.1025, 0.014, team(0.9), 18)
city.lathe(WX, 0.485, WZ, [(0.122, 0), (0.118, 0.014), (0.062, 0.075), (0.0, 0.125)], team(), 14)
city.cyl(WX, 0.605, WZ, 0.008, 0.008, 0.03, IRON, 6)
city.rod((WX + 0.05, 0.31, WZ + 0.09), (WX + 0.03, 0.2, WZ + 0.13), 0.009, IRON, 6)
barrel(city, -0.09, 0.02, 0.175, 0.034, 0.075)
barrel(city, -0.155, 0.02, 0.185, 0.028, 0.06)
city.cyl(0.31, 0.02, 0.1, 0.05, 0.047, 0.05, HAY, 14, 0.01)
city.marks['flue'] = [X + 0.13, 0.56, -0.1]

save('traversee.bin', [home, city] + decors.frontier())
