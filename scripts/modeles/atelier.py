"""Atelier de modelage des pions, exécuté par Blender (gratuit) sans fenêtre :

    blender -b --factory-startup -P scripts/modeles/energies.py

Repère du jeu : x vers la droite, y vers le haut, z vers le joueur ; le sol est en y = 0.
Chaque pièce est biseautée, puis la lumière qui n'atteint pas les creux est calculée par lancer de rayons
et gardée dans les sommets : le jeu n'a rien à calculer, un pion reste un seul dessin.
"""

import json
import math
import os
import random
import struct
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'client', 'public', 'models')


def paint(color='#ffffff', tint=0.0, shade=1.0, gloss=0.0, glow=0.0):
    """tint : part de la couleur du joueur ; gloss : reflets du ciel ; glow : lumière propre."""
    h = color.lstrip('#')
    return (tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)), tint, shade, gloss, glow)


def team(shade=1.0, gloss=0.0, over='#ffffff', tint=1.0):
    return paint(over, tint, shade, gloss)


class Model:
    def __init__(self, name):
        self.name = name
        self.parts = []
        self.marks = {}

    # ── Formes ──
    def _add(self, bm, p, at=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, seg=2, smooth=35, cut=0.13):
        me = bpy.data.meshes.new('p')
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new('p', me)
        bpy.context.collection.objects.link(ob)
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(smooth))
        if bevel:
            m = ob.modifiers.new('b', 'BEVEL')
            m.width = bevel
            m.segments = seg
            m.limit_method = 'ANGLE'
            m.angle_limit = math.radians(38)
            m.harden_normals = True
        ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
        done = bpy.data.meshes.new_from_object(ev)
        bpy.data.objects.remove(ob)
        world = Matrix.Translation(at) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        self.parts.append((done, world, p, cut))
        return self

    def box(self, x, y, z, w, h, d, p, bevel=0.008, rot=(0, 0, 0), seg=1, plain=False):
        """Centre en x, z ; base en y (avant rotation autour du centre). `plain` : aplat sans ombre calculée."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=(w, h, d), verts=bm.verts)
        return self._add(bm, p, (x, y + h / 2, z), rot, min(bevel, w / 2.2, h / 2.2, d / 2.2), seg, cut=9 if plain else 0.13)

    def cyl(self, x, y, z, r0, r1, h, p, n=16, bevel=0.0, rot=(0, 0, 0)):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r0, radius2=r1, depth=h)
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.pi / 2, 3, 'X'), verts=bm.verts)
        return self._add(bm, p, (x, y + h / 2, z), rot, bevel, 1, 50)

    def rod(self, a, b, r, p, n=8, r1=None, bare=False):
        """Barre ronde d'un point à un autre ; `bare` : sans bouts ni ombre calculée, pour les longs rangs."""
        a, b = Vector(a), Vector(b)
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=not bare, segments=n, radius1=r, radius2=r if r1 is None else r1, depth=(b - a).length)
        q = (b - a).to_track_quat('Z', 'Y').to_matrix()
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=q, verts=bm.verts)
        return self._add(bm, p, (a + b) / 2, smooth=80 if bare else 50, cut=9 if bare else 0.2)

    def lathe(self, x, y, z, profile, p, n=20):
        """Tourné autour de l'axe y : liste de (rayon, hauteur)."""
        bm = bmesh.new()
        rings = []
        for r, h in profile:
            rings.append([bm.verts.new((math.cos(i * 2 * math.pi / n) * r, h, math.sin(i * 2 * math.pi / n) * r)) for i in range(n)] if r > 1e-5 else [bm.verts.new((0, h, 0))])
        for a, b in zip(rings, rings[1:]):
            for i in range(n):
                j = (i + 1) % n
                f = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
                f = [v for k, v in enumerate(f) if v not in f[:k]]
                if len(f) > 2:
                    bm.faces.new(f)
        for ring in (rings[0], rings[-1]):
            if len(ring) > 1:
                bm.faces.new(ring)
        return self._add(bm, p, (x, y, z), smooth=40)

    def prism(self, x, y, z, points, depth, p, bevel=0.006, rot=(0, 0, 0), axis='z'):
        """Profil dessiné en (x, y), étiré en profondeur et centré ; axis='x' : profil en (z, y), étiré en largeur."""
        bm = bmesh.new()
        put = (lambda a, b, c: (a, b, c)) if axis == 'z' else (lambda a, b, c: (c, b, a))
        lo = [bm.verts.new(put(a, b, -depth / 2)) for a, b in points]
        hi = [bm.verts.new(put(a, b, depth / 2)) for a, b in points]
        bm.faces.new(lo)
        bm.faces.new(hi)
        n = len(points)
        for i in range(n):
            bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
        return self._add(bm, p, (x, y, z), rot, bevel, 1)

    def blob(self, x, y, z, r, p, sy=0.85, seed=0, rough=0.14):
        """Feuillage : boule un peu bosselée."""
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2 if r > 0.03 else 1, radius=r)
        rnd = random.Random(seed or int(abs(x * 977 + z * 331) * 1000))
        for v in bm.verts:
            v.co *= 1 + (rnd.random() - 0.5) * 2 * rough
            v.co.y *= sy
        return self._add(bm, p, (x, y, z), smooth=80)

    def include(self, other, at=(0, 0, 0), ry=0.0):
        w = Matrix.Translation(at) @ Matrix.Rotation(ry, 4, 'Y')
        self.parts += [(me, w @ m, p, cut) for me, m, p, cut in other.parts]
        return self

    # ── Sortie ──
    def bake(self, ground=True, reach=0.3, depth=0.8, rays=72):
        soup, tris = [], []
        polys = []
        for me, world, p, cut in self.parts:
            bm = bmesh.new()
            bm.from_mesh(me)
            bm.free()
            nm = world.to_3x3().inverted().transposed()
            co = [world @ v.co for v in me.vertices]
            cn = [(nm @ Vector(n.vector)).normalized() for n in me.corner_normals]
            me.calc_loop_triangles()
            for t in me.loop_triangles:
                polys.append(([(co[me.loops[l].vertex_index], cn[l]) for l in t.loops], p, cut))
        # Les grands pans sont redécoupés : l'ombre a besoin de points où se poser.
        work = polys
        polys = []
        while work:
            tri, p, cut = work.pop()
            e = [((tri[(i + 1) % 3][0] - tri[i][0]).length, i) for i in range(3)]
            long, i = max(e)
            if long <= cut:
                polys.append((tri, p, cut > 1))
                continue
            a, b, c = tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]
            m = ((a[0] + b[0]) / 2, (a[1] + b[1]).normalized())
            work += [([a, m, c], p, cut), ([m, b, c], p, cut)]
        for tri, _, _ in polys:
            tris.append(tuple(range(len(soup), len(soup) + 3)))
            soup += [v for v, _ in tri]
        if ground:
            tris.append(tuple(range(len(soup), len(soup) + 3)))
            soup += [Vector((-9, 0, -9)), Vector((9, 0, -9)), Vector((0, 0, 18))]
        tree = BVHTree.FromPolygons(soup, tris)
        # Directions réparties sur la demi-sphère, davantage vers la normale.
        dirs = []
        for i in range(rays):
            u = (i + 0.5) / rays
            a = i * 2.399963
            s = math.sqrt(u)
            dirs.append(Vector((math.cos(a) * s, math.sin(a) * s, math.sqrt(1 - u))))
        known = {}

        def light(v, n):
            key = (round(v.x, 3), round(v.y, 3), round(v.z, 3), round(n.x, 1), round(n.y, 1), round(n.z, 1))
            if key not in known:
                q = n.to_track_quat('Z', 'Y').to_matrix()
                hid = 0.0
                for d in dirs:
                    hit = tree.ray_cast(v + n * 0.004, q @ d, reach)
                    if hit[0] is not None:
                        hid += 1 - (hit[3] / reach) ** 1.5
                known[key] = 1 - depth * hid / rays
            return known[key]

        index, verts, ids = [], [], {}
        for tri, (rgb, tint, shade, gloss, glow), plain in polys:
            row = []
            for v, n in tri:
                if v.y < -0.02:
                    v = Vector((v.x, -0.02, v.z))
                k = 1 if plain or glow > 0.5 else light(v, n)
                rec = (*(round(c * 8192) for c in v), *(round(c * 127) for c in n), *rgb, round(tint * 255), max(0, min(255, round(shade * k * 200))), round(gloss * 255), round(glow * 255))
                if rec not in ids:
                    ids[rec] = len(verts)
                    verts.append(rec)
                row.append(ids[rec])
            if len(set(row)) == 3:
                index += row
        assert len(verts) < 65536, self.name
        n = len(verts)
        data = b''.join((
            struct.pack(f'<{3 * n}h', *(c for r in verts for c in r[0:3])) + b'\0' * (-6 * n % 4),
            struct.pack(f'<{len(index)}H', *index) + b'\0' * (-2 * len(index) % 4),
            struct.pack(f'<{3 * n}b', *(c for r in verts for c in r[3:6])) + b'\0' * (-3 * n % 4),
            struct.pack(f'<{4 * n}B', *(c for r in verts for c in r[6:10])),
            struct.pack(f'<{3 * n}B', *(c for r in verts for c in r[10:13])) + b'\0' * (-3 * n % 4),
        ))
        print(f'{self.name:12} {n:6} sommets {len(index) // 3:6} triangles {len(data) / 1024:7.1f} Ko')
        return {'n': n, 'i': len(index), 'marks': self.marks}, data


def save(file, models):
    head, body = {}, b''
    for m in models:
        info, data = m.bake(ground=not m.marks.get('air'))
        head[m.name] = {**info, 'at': len(body)}
        body += data
    text = json.dumps(head, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, file), 'wb') as f:
        f.write(struct.pack('<I', len(text)) + text + body)
    print(file, round((len(text) + len(body)) / 1024), 'Ko')
