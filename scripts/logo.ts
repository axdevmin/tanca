// Logo de Tanca : un médaillon composé avec les modèles du plateau, et le mot écrit avec la police du site.
// Assemblé par esbuild puis exécuté dans un navigateur : `window.drawLogo(fredoka)` rend { fichier: image }.

import * as THREE from 'three';
import { decor, pineTree } from '../src/client/game/decor3d';
import { shipMesh } from '../src/client/game/boats3d';
import { buildingMesh } from '../src/client/game/pieces3d';

/** Caméra plongeante sans perspective ; la profondeur est étirée d'autant, pour un hexagone régulier à l'écran. */
const TILT = (50 * Math.PI) / 180;
const DEPTH = 1 / Math.sin(TILT);

const paint = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
const baked = (color = '#ffffff') => new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: 0.85 });

/** Hexagone pointe en haut, coins arrondis. */
function hexagon(r: number, round: number, into: THREE.Shape | THREE.Path = new THREE.Shape()) {
  const at = (i: number) => new THREE.Vector2(Math.sin((i * Math.PI) / 3) * r, Math.cos((i * Math.PI) / 3) * r);
  for (let i = 0; i < 6; i++) {
    const c = at(i);
    const a = c.clone().lerp(at(i + 5), round);
    const b = c.clone().lerp(at(i + 1), round);
    if (i) into.lineTo(a.x, a.y);
    else into.moveTo(a.x, a.y);
    into.quadraticCurveTo(c.x, c.y, b.x, b.y);
  }
  into.closePath();
  return into;
}

/** Galet : contour lissé passant par des points donnés en vue de dessus. */
const blob = (pts: [number, number][]) => new THREE.Shape(new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, -z, 0)), true).getPoints(90).map((p) => new THREE.Vector2(p.x, p.y)));

function slab(shape: THREE.Shape, y: number, height: number, bevel: number) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, height - bevel), bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 5, curveSegments: 14 });
  g.rotateX(-Math.PI / 2).scale(1, 1, DEPTH).translate(0, y, 0);
  g.computeVertexNormals();
  return g;
}

function scene() {
  const s = new THREE.Scene();
  s.add(new THREE.HemisphereLight('#fff4e2', '#b98a62', 2.1));
  const sun = new THREE.DirectionalLight('#ffe6bd', 2.7);
  sun.position.set(-4, 7, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.015;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
  s.add(sun);

  const add = (o: THREE.Object3D, x = 0, y = 0, z = 0, k = 1, ry = 0) => {
    o.position.set(x, y, z * DEPTH);
    o.scale.setScalar(k);
    o.rotation.y = ry;
    s.add(o);
    return o;
  };
  const model = (g: THREE.BufferGeometry, x: number, y: number, z: number, k = 1, ry = 0, tint?: string) => add(new THREE.Mesh(g, baked(tint)), x, y, z, k, ry);

  // Cadre de bois clair, comme un pion de plateau.
  const rim = hexagon(1.16, 0.17) as THREE.Shape;
  rim.holes.push(hexagon(0.98, 0.15, new THREE.Path()) as THREE.Path);
  add(new THREE.Mesh(slab(rim, -0.13, 0.29, 0.045), paint('#8a5836')));
  const lip = hexagon(1.1, 0.165) as THREE.Shape;
  lip.holes.push(hexagon(1.035, 0.155, new THREE.Path()) as THREE.Path);
  add(new THREE.Mesh(slab(lip, 0.15, 0.03, 0.012), paint('#e9c88f')));

  // Mer, écume, plage, herbe, champ.
  add(new THREE.Mesh(slab(hexagon(1.02, 0.15) as THREE.Shape, -0.2, 0.12, 0.01), paint('#2f9db4')));
  const coast: [number, number][] = [[-0.84, -0.42], [-0.4, -0.74], [0, -0.92], [0.42, -0.74], [0.84, -0.42], [0.82, 0.1], [0.5, 0.3], [0.1, 0.36], [-0.3, 0.5], [-0.72, 0.36], [-0.84, 0]];
  const grown = (k: number, dz: number) => blob(coast.map(([x, z]) => [x * k, z * k + dz]));
  add(new THREE.Mesh(slab(grown(1.06, 0.045), -0.1, 0.03, 0.01), paint('#8fd6d3')));
  add(new THREE.Mesh(slab(grown(0.99, 0.01), -0.12, 0.13, 0.035), paint('#f4dfaa')));
  add(new THREE.Mesh(slab(grown(0.9, -0.03), -0.1, 0.19, 0.045), paint('#93bd4c')));
  const G = 0.09;
  add(new THREE.Mesh(slab(blob([[0.3, -0.4], [0.58, -0.44], [0.74, -0.2], [0.68, 0.04], [0.46, 0.08], [0.32, -0.1]]), 0.06, 0.05, 0.02), paint('#e6ad38')));

  // Peu d'éléments, bien espacés : le logo doit se lire à 28 px. Sapins au fond, colonie, blé, navire.
  for (const [x, z, k, c, r] of [[-0.56, -0.36, 1.35, '#35703c', 0], [-0.3, -0.56, 1.6, '#437f42', 1]] as const) model(pineTree(c), x, G, z, k, r);
  const tints = ['#f8d15c', '#f2bf42', '#e5aa33', '#fbdf80'];
  let n = 0;
  for (let row = 0; row < 8; row++) for (let i = 0; i < 7; i++) {
    const x = 0.28 + i * 0.088 + (row % 2) * 0.03;
    const z = -0.4 + row * 0.082;
    if (Math.hypot((x - 0.52) / 0.19, (z + 0.17) / 0.21) < 1) model(decor('wheat'), x, G + 0.01, z, 1.2, n * 1.7, tints[n++ % 4]);
  }
  const home = buildingMesh('settlement', '#cf4632');
  home.traverse((o) => {
    if (o instanceof THREE.Mesh && o.geometry.getAttribute('color')) o.material = baked();
  });
  add(home, -0.14, G, 0.12, 1.5, -0.5);
  const ship = shipMesh('#e8744a', -0.45);
  ship.traverse((o) => {
    if (o instanceof THREE.Mesh && o.geometry.getAttribute('color')) o.material = baked();
  });
  add(ship, 0.11, -0.1, 0.59, 1, -0.75);
  s.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return s;
}

const load = async (src: string) => {
  const i = new Image();
  i.src = src;
  await i.decode();
  return i;
};

async function drawLogo(fredoka: string) {
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.shadowMap.enabled = true;
  r.setClearAlpha(0);
  const [w, h] = [1184, 1264];
  r.setSize(w, h, false);
  const half = 1.27;
  const cam = new THREE.OrthographicCamera((-half * w) / h, (half * w) / h, half, -half, 0.1, 50);
  cam.position.set(0, 12 * Math.sin(TILT), 12 * Math.cos(TILT)).add(new THREE.Vector3(0, -0.02, 0));
  cam.lookAt(0, -0.02, 0);
  const all = scene();
  r.render(all, cam);

  // Recadrage au plus près de ce qui est dessiné.
  const full = await load(r.domElement.toDataURL());
  const probe = document.createElement('canvas');
  Object.assign(probe, { width: w, height: h });
  const pg = probe.getContext('2d')!;
  pg.drawImage(full, 0, 0);
  const px = pg.getImageData(0, 0, w, h).data;
  let [x0, y0, x1, y1] = [w, h, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 8) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  const [cw, ch] = [x1 - x0 + 1, y1 - y0 + 1];

  const icon = (width: number, height: number, bg: string | null, k: number, type = 'image/png') => {
    const c = document.createElement('canvas');
    Object.assign(c, { width, height });
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    if (bg) {
      g.fillStyle = bg;
      g.fillRect(0, 0, width, height);
    }
    const f = Math.min((width * k) / cw, (height * k) / ch);
    g.drawImage(full, x0, y0, cw, ch, (width - cw * f) / 2, (height - ch * f) / 2, cw * f, ch * f);
    return c.toDataURL(type, 0.92);
  };

  // Le mot sert de masque : seule sa forme compte, la couleur vient de la page.
  const font = new FontFace('Mot', `url(${fredoka})`, { weight: '300 700' });
  document.fonts.add(await font.load());
  const word = document.createElement('canvas');
  const g = word.getContext('2d')!;
  g.font = '700 100px Mot';
  const m = g.measureText('Tanca');
  const [mw, mh] = [m.actualBoundingBoxLeft + m.actualBoundingBoxRight, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent];
  const f = 160 / mh;
  Object.assign(word, { width: Math.ceil(mw * f), height: 160 });
  g.font = '700 100px Mot';
  g.setTransform(f, 0, 0, f, m.actualBoundingBoxLeft * f, m.actualBoundingBoxAscent * f);
  g.fillText('Tanca', 0, 0);

  const cream = '#e2d2b8';
  return {
    ratio: cw / ch,
    word: word.width / word.height,
    files: {
      'brand/tanca.webp': icon(Math.round((632 * cw) / ch), 632, null, 1, 'image/webp'),
      'brand/mot.webp': word.toDataURL('image/webp', 0.92),
      'favicon.png': icon(64, 64, null, 1),
      'icon-192.png': icon(192, 192, cream, 0.88),
      'icon-512.png': icon(512, 512, cream, 0.88),
      'icon-maskable-512.png': icon(512, 512, cream, 0.68),
      'apple-touch-icon.png': icon(180, 180, cream, 0.86),
    },
  };
}

Object.assign(window, { drawLogo });
