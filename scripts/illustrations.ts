// Illustrations de l'interface, rendues avec les mêmes formes et la même lumière que le plateau.
// Assemblé par esbuild puis exécuté dans un navigateur : `window.draw()` rend un objet { nom: image }.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createGame } from '../src/shared/engine';
import { viewFor } from '../src/shared/engine';
import { BoardView } from '../src/client/game/board3d';

const mat = (color: string, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
const box = (x: number, y: number, z: number, r = 0.04) => new RoundedBoxGeometry(x, y, z, 4, r);

function put(g: THREE.Group, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  g.add(o);
  return o;
}

const roof = (w: number, d: number, h: number) => {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]), { depth: w, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3 });
  g.translate(0, 0, -w / 2);
  g.rotateY(Math.PI / 2);
  return g;
};

function house(g: THREE.Group, x: number, z: number, w: number, h: number, d: number) {
  put(g, box(w, h, d), mat('#f7e8c9'), x, h / 2, z);
  put(g, roof(w + 0.14, d + 0.16, h * 0.75), mat('#bf4a34'), x, h - 0.02, z);
  put(g, box(0.14, 0.24, 0.04, 0.01), mat('#6b4630'), x - w * 0.18, 0.12, z + d / 2);
  put(g, box(0.13, 0.13, 0.04, 0.01), mat('#ffd977', { emissive: '#c08020' }), x + w * 0.22, h * 0.55, z + d / 2);
}

const MODELS: Record<string, (g: THREE.Group) => void> = {
  wood(g) {
    for (const [x, y] of [[-0.24, 0.22], [0.24, 0.22], [0, 0.62]]) {
      put(g, new THREE.CylinderGeometry(0.23, 0.23, 1, 24), mat('#8a5a36'), x, y, 0, Math.PI / 2);
      put(g, new THREE.CylinderGeometry(0.185, 0.185, 0.02, 24), mat('#e8c08a'), x, y, 0.505, Math.PI / 2);
      put(g, new THREE.TorusGeometry(0.095, 0.012, 8, 24), mat('#bd8c56'), x, y, 0.515);
    }
    put(g, new THREE.SphereGeometry(0.11, 12, 8), mat('#6fa548'), 0.2, 0.84, 0.15).scale.y = 0.55;
  },
  brick(g) {
    const c = ['#d2673f', '#c05632', '#dd7a50'];
    [[-0.29, 0.13, 0], [0.29, 0.13, 0.04], [0, 0.39, 0.02]].forEach(([x, y, z], i) => put(g, box(0.55, 0.24, 0.42, 0.05), mat(c[i]), x, y, z, 0, i === 2 ? 0.25 : 0));
  },
  sheep(g) {
    const wool = mat('#fffaf0');
    for (const [x, y, z, r] of [[0, 0.5, 0, 0.36], [0.24, 0.52, 0.1, 0.25], [-0.26, 0.48, 0.08, 0.27], [0, 0.66, 0.05, 0.27], [0.08, 0.44, 0.22, 0.25], [-0.14, 0.62, -0.14, 0.24]]) put(g, new THREE.IcosahedronGeometry(r, 3), wool, x, y, z);
    put(g, box(0.27, 0.3, 0.25, 0.11), mat('#5d4a44'), 0.44, 0.56, 0.2, 0, 0.5);
    for (const z of [0.02, 0.36]) put(g, box(0.06, 0.09, 0.15, 0.03), mat('#5d4a44'), 0.38, 0.66, z, 0, 0.5);
    for (const [x, z] of [[0.2, 0.2], [-0.2, 0.2], [0.2, -0.16], [-0.2, -0.16]]) put(g, new THREE.CylinderGeometry(0.05, 0.05, 0.26, 12), mat('#5d4a44'), x, 0.13, z);
  },
  wheat(g) {
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * Math.PI * 2;
      const r = i % 3 ? 0.17 : 0.07;
      const s = new THREE.Group();
      put(s, new THREE.CylinderGeometry(0.022, 0.022, 0.7, 6), mat('#d99b2b'), 0, 0.35, 0);
      put(s, new THREE.CapsuleGeometry(0.062, 0.22, 5, 10), mat(i % 2 ? '#f6c645' : '#ffdb72'), 0, 0.82, 0);
      s.position.set(Math.cos(a) * r * 0.55, 0, Math.sin(a) * r * 0.55);
      s.rotation.set(Math.sin(a) * r * 2, 0, -Math.cos(a) * r * 2);
      g.add(s);
    }
    put(g, new THREE.TorusGeometry(0.15, 0.05, 10, 24), mat('#b8452f'), 0, 0.36, 0, Math.PI / 2);
  },
  ore(g) {
    const rock = (r: number, c: string, x: number, y: number, z: number, ry: number) => put(g, new THREE.IcosahedronGeometry(r, 0), mat(c, { flatShading: true }), x, y, z, 0.3, ry);
    rock(0.42, '#8791a3', -0.08, 0.34, 0, 0.4);
    rock(0.28, '#6e788b', 0.36, 0.22, 0.2, 1.2);
    rock(0.22, '#a3acbb', -0.36, 0.17, 0.3, 2);
    for (const [x, y, z, s, t] of [[0.05, 0.72, 0.05, 1, 0.1], [0.22, 0.6, 0.16, 0.7, -0.4], [-0.16, 0.66, 0.12, 0.65, 0.5]]) put(g, new THREE.OctahedronGeometry(0.13 * s, 0), mat('#8fd0e6', { flatShading: true, roughness: 0.3 }), x, y, z, 0, 0.4, t).scale.y = 1.9;
  },
  paper(g) {
    for (const [i, c] of ['#efe0be', '#fbf1d8', '#f3e6c6'].entries()) put(g, box(0.86, 0.07, 0.62, 0.02), mat(c), 0, 0.05 + i * 0.075, 0, 0, i * 0.12 - 0.1);
    put(g, new THREE.CylinderGeometry(0.13, 0.13, 0.86, 24), mat('#fff6df'), 0, 0.36, 0, 0, 0.25, Math.PI / 2);
    put(g, new THREE.CylinderGeometry(0.138, 0.138, 0.11, 24), mat('#b8452f'), 0, 0.36, 0, 0, 0.25, Math.PI / 2);
  },
  cloth(g) {
    put(g, box(0.92, 0.17, 0.62, 0.075), mat('#7f3f86'), 0, 0.09, 0);
    put(g, box(0.88, 0.17, 0.58, 0.075), mat('#a35fa8'), 0.01, 0.26, 0);
    put(g, new THREE.CylinderGeometry(0.17, 0.17, 0.84, 28), mat('#93509a'), 0, 0.51, -0.02, 0, 0, Math.PI / 2);
    for (const x of [-0.43, 0.43]) put(g, new THREE.CylinderGeometry(0.06, 0.06, 0.05, 16), mat('#e8c08a'), x, 0.51, -0.02, 0, 0, Math.PI / 2);
    put(g, box(0.12, 0.36, 0.6, 0.02), mat('#f2c14e'), 0.24, 0.19, 0.015);
  },
  coin(g) {
    const pile = (x: number, z: number, n: number) => {
      for (let i = 0; i < n; i++) put(g, new THREE.CylinderGeometry(0.25, 0.25, 0.095, 28), mat(i % 2 ? '#f0b93a' : '#f9cf5c', { roughness: 0.45 }), x + Math.sin(i * 2) * 0.02, 0.055 + i * 0.1, z);
      put(g, new THREE.TorusGeometry(0.17, 0.02, 8, 28), mat('#d1942a'), x + Math.sin((n - 1) * 2) * 0.02, 0.105 + (n - 1) * 0.1, z, Math.PI / 2);
    };
    pile(-0.2, -0.14, 6);
    pile(0.27, 0.0, 4);
    pile(-0.08, 0.36, 2);
  },
  road(g) {
    for (let i = 0; i < 5; i++) put(g, box(0.19, 0.11, 0.62, 0.04), mat(i % 2 ? '#c08a56' : '#a87443'), -0.44 + i * 0.22, 0.13, 0);
    for (const z of [-0.2, 0.2]) put(g, box(1.16, 0.09, 0.09, 0.03), mat('#7a5238'), 0, 0.05, z);
  },
  settlement: (g) => house(g, 0, 0, 0.78, 0.5, 0.58),
  city(g) {
    house(g, 0.24, 0.1, 0.6, 0.42, 0.52);
    put(g, box(0.38, 0.9, 0.4), mat('#e9d6b0'), -0.28, 0.45, -0.02);
    put(g, new THREE.ConeGeometry(0.34, 0.4, 4), mat('#bf4a34', { flatShading: true }), -0.28, 1.08, -0.02, 0, Math.PI / 4);
    put(g, box(0.12, 0.17, 0.04, 0.01), mat('#ffd977', { emissive: '#c08020' }), -0.28, 0.66, 0.19);
  },
  ship(g) {
    const hull = box(0.95, 0.26, 0.4, 0.09);
    const p = hull.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < 0) p.setXYZ(i, p.getX(i) * 0.75, p.getY(i), p.getZ(i) * 0.6);
      if (p.getX(i) > 0.2) p.setZ(i, p.getZ(i) * 0.5);
    }
    hull.computeVertexNormals();
    put(g, hull, mat('#9a6238'), 0, 0.14, 0);
    put(g, new THREE.CylinderGeometry(0.03, 0.035, 0.95, 10), mat('#6b4630'), 0, 0.68, 0);
    const sail = new THREE.PlaneGeometry(0.62, 0.6, 12, 6);
    const q = sail.getAttribute('position');
    for (let i = 0; i < q.count; i++) q.setZ(i, (1 - (q.getX(i) / 0.31) ** 2) * 0.13);
    sail.computeVertexNormals();
    put(g, sail, mat('#fff3d6', { side: THREE.DoubleSide }), 0.02, 0.76, 0.02, 0, 0.55);
    put(g, box(0.2, 0.09, 0.02, 0.005), mat('#bf4a34'), 0.1, 1.16, 0);
  },
  card(g) {
    put(g, box(0.62, 0.9, 0.05, 0.02), mat('#5b4030'), -0.12, 0.5, -0.09, -0.1, 0.25, 0.16);
    put(g, box(0.62, 0.9, 0.05, 0.02), mat('#fbf0d8'), 0.08, 0.5, 0.03, -0.1, 0.25, -0.06);
    put(g, new THREE.CylinderGeometry(0.2, 0.2, 0.05, 6), mat('#bf4a34'), 0.09, 0.52, 0.07, Math.PI / 2 - 0.1, 0, 0);
  },
  knight(g) {
    put(g, new THREE.CylinderGeometry(0.36, 0.4, 0.12, 32), mat('#8a5a36'), 0, 0.06, 0);
    put(g, new THREE.CapsuleGeometry(0.23, 0.3, 8, 24), mat('#bf4a34'), 0, 0.46, 0);
    put(g, new THREE.SphereGeometry(0.21, 24, 16), mat('#c3c8d0', { roughness: 0.4 }), 0, 0.96, 0);
    put(g, box(0.27, 0.05, 0.12, 0.02), mat('#33281f'), 0.03, 0.96, 0.14, 0, 0.2);
    put(g, new THREE.CylinderGeometry(0.2, 0.2, 0.06, 6), mat('#f2c14e', { roughness: 0.4 }), 0.12, 0.52, 0.26, Math.PI / 2, 0, 0.3);
  },
  wall(g) {
    const s = mat('#b8b0a2');
    put(g, box(1, 0.46, 0.26, 0.03), s, 0, 0.23, 0);
    for (const x of [-0.36, 0, 0.36]) put(g, box(0.2, 0.18, 0.26, 0.03), s, x, 0.53, 0);
    for (const [x, y] of [[-0.25, 0.3], [0.2, 0.32], [-0.05, 0.14], [0.35, 0.13]]) put(g, box(0.22, 0.09, 0.02, 0.01), mat('#9b9385'), x, y, 0.13);
  },
};

function lights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight('#fff4e2', '#c08c62', 2.1));
  const sun = new THREE.DirectionalLight('#ffe8c2', 2.6);
  sun.position.set(-4, 6, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.001;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
  scene.add(sun);
}

function draw() {
  const out: Record<string, string> = {};
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.shadowMap.enabled = true;
  r.setClearAlpha(0);
  r.setSize(160, 160, false);
  for (const [name, build] of Object.entries(MODELS)) {
    const scene = new THREE.Scene();
    lights(scene);
    const g = new THREE.Group();
    build(g);
    g.rotation.y = -0.6;
    g.traverse((o) => (o.castShadow = o.receiveShadow = true));
    scene.add(g);
    // Caméra isométrique, cadrée au plus près.
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
    cam.position.set(0, 6, 7.5);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    g.updateMatrixWorld(true);
    const b = new THREE.Box3();
    const v = new THREE.Vector3();
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const p = m.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) b.expandByPoint(v.fromBufferAttribute(p as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld).applyMatrix4(cam.matrixWorldInverse));
    });
    const s = (Math.max(b.max.x - b.min.x, b.max.y - b.min.y) / 2) * 1.04;
    const cx = (b.max.x + b.min.x) / 2;
    const cy = (b.max.y + b.min.y) / 2;
    Object.assign(cam, { left: cx - s, right: cx + s, top: cy + s, bottom: cy - s });
    cam.updateProjectionMatrix();
    r.render(scene, cam);
    out[name] = r.domElement.toDataURL('image/webp', 0.92);
  }
  return out;
}

/** L'île entière dans son cadre de pierre, sans la table. */
async function drawIsland() {
  const el = document.createElement('div');
  el.style.cssText = 'width:900px;height:700px';
  document.body.append(el);
  const view = new BoardView(el, { onVertex() {}, onEdge() {}, onTile() {} });
  const s = createGame([0, 1, 2].map((i) => ({ seat: i, name: `J${i}`, color: ['#f58b35', '#3d8fe6', '#dc4a4a'][i] })), 12, Date.now(), {});
  view.sync(viewFor(s, null));
  await new Promise((f) => setTimeout(f, 3000));
  const inner = view as unknown as { scene: THREE.Scene; robber: THREE.Group; boats: THREE.Group[] };
  inner.robber.visible = false;
  inner.scene.traverse((o) => {
    if (o instanceof THREE.Sprite) o.visible = false;
  });
  inner.scene.children.filter((c) => c instanceof THREE.Group && c.children.length === 32 && c.children.every((m) => m.position.y === -0.6)).forEach((t) => (t.visible = false));
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.shadowMap.enabled = true;
  r.setClearAlpha(0);
  r.setSize(720, 600, false);
  const cam = new THREE.PerspectiveCamera(16, 1.2, 0.1, 200);
  cam.position.set(0, 35, 35);
  cam.lookAt(0, -0.3, 0.2);
  r.render(inner.scene, cam);
  return r.domElement.toDataURL('image/webp', 0.86);
}

Object.assign(window, { draw, drawIsland });
