// Plateau en Three.js : île low-poly, cases en dalles, pièces des joueurs,
// marqueurs de construction et animations (dés, production, pose, brume).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Rng } from '../../shared/board';
import type { Board, GameEvent, GameView, Resource, Terrain } from '../../shared/types';
import { RESOURCE_COLOR, RESOURCE_LABEL } from '../../shared/types';

export type Mode =
  | { kind: 'none' }
  | { kind: 'settlement' | 'city'; vertices: number[] }
  | { kind: 'road'; edges: number[] }
  | { kind: 'robber'; tiles: number[] };

export interface BoardHandlers {
  onVertex(id: number): void;
  onEdge(id: number): void;
  onTile(id: number): void;
}

const TOP = 0.32; // hauteur du dessus des cases
const PALETTE: Record<Terrain, { top: string; body: string; side: string }> = {
  fields: { top: '#efc255', body: '#d7af4c', side: '#936720' },
  forest: { top: '#6fae6a', body: '#649d5f', side: '#305e40' },
  pasture: { top: '#a9d070', body: '#98bb65', side: '#567a3a' },
  hills: { top: '#e3895c', body: '#c9714a', side: '#8a4a30' },
  mountains: { top: '#bfc3cc', body: '#a2a7b2', side: '#5f6470' },
  desert: { top: '#5d4b66', body: '#4b3d54', side: '#2e2535' },
};

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const key = color + JSON.stringify(opts);
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0, ...opts });
    matCache.set(key, m);
  }
  return m;
}

function hexPrism(radius: number, height: number) {
  const g = new THREE.CylinderGeometry(radius, radius, height, 6, 1);
  g.rotateY(Math.PI / 2);
  return g;
}

const GEO = {
  trunk: new THREE.CylinderGeometry(0.025, 0.035, 0.1, 5),
  tree: new THREE.ConeGeometry(0.11, 0.3, 5),
  tree2: new THREE.ConeGeometry(0.08, 0.2, 5),
  sheepBody: new THREE.IcosahedronGeometry(0.075, 0),
  sheepHead: new THREE.BoxGeometry(0.045, 0.05, 0.05),
  bush: new THREE.IcosahedronGeometry(0.07, 0),
  bale: new THREE.BoxGeometry(0.22, 0.07, 0.1),
  brick: new THREE.CylinderGeometry(0.13, 0.17, 0.12, 6),
  brickTop: new THREE.CylinderGeometry(0.07, 0.11, 0.1, 6),
  peak: new THREE.ConeGeometry(0.28, 0.55, 5),
  peakSmall: new THREE.ConeGeometry(0.18, 0.34, 5),
  snow: new THREE.ConeGeometry(0.1, 0.2, 5),
  rock: new THREE.DodecahedronGeometry(0.07, 0),
  token: hexPrism(0.27, 0.06),
  tokenFace: new THREE.PlaneGeometry(0.46, 0.46),
  road: new THREE.BoxGeometry(0.6, 0.09, 0.12),
  houseBody: new THREE.BoxGeometry(0.22, 0.15, 0.2),
  houseRoof: new THREE.ConeGeometry(0.18, 0.13, 4),
  cityBody: new THREE.BoxGeometry(0.34, 0.17, 0.24),
  cityTower: new THREE.BoxGeometry(0.15, 0.32, 0.15),
  cityRoof: new THREE.ConeGeometry(0.13, 0.12, 4),
  vertexMarker: new THREE.CylinderGeometry(0.12, 0.12, 0.05, 16),
  edgeMarker: new THREE.BoxGeometry(0.5, 0.05, 0.1),
  hull: new THREE.CylinderGeometry(0.2, 0.13, 0.1, 4, 1),
  mast: new THREE.CylinderGeometry(0.012, 0.012, 0.38, 4),
  mist: new THREE.SphereGeometry(0.2, 7, 5),
  cloak: new THREE.ConeGeometry(0.13, 0.36, 6),
  hood: new THREE.IcosahedronGeometry(0.08, 0),
  plank: new THREE.BoxGeometry(0.42, 0.03, 0.07),
};

type Tween = { t0: number; dur: number; update: (k: number) => void; done?: () => void };

function easeOutBack(k: number) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
}
const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

function textSprite(text: string, color: string, opts: { size?: number; bg?: string; font?: string } = {}) {
  const c = document.createElement('canvas');
  const scale = 2;
  const font = opts.font ?? `700 ${44 * scale}px "Space Grotesk", sans-serif`;
  const ctx = c.getContext('2d')!;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 36 * scale;
  c.width = w;
  c.height = 64 * scale;
  const g = c.getContext('2d')!;
  if (opts.bg) {
    g.fillStyle = opts.bg;
    const r = 18 * scale;
    g.beginPath();
    g.roundRect(0, 0, c.width, c.height, r);
    g.fill();
  }
  g.font = font;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  const h = opts.size ?? 0.32;
  sp.scale.set((h * c.width) / c.height, h, 1);
  return sp;
}

const tokenTextures = new Map<number, THREE.CanvasTexture>();
function tokenTexture(n: number) {
  let t = tokenTextures.get(n);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const hot = n === 6 || n === 8;
  g.fillStyle = hot ? '#ffb938' : '#f7f3ea';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 128px "Space Grotesk", sans-serif';
  g.fillText(String(n), 128, 112);
  const pips = 6 - Math.abs(7 - n);
  for (let i = 0; i < pips; i++) {
    g.beginPath();
    g.arc(128 + (i - (pips - 1) / 2) * 22, 196, 7, 0, Math.PI * 2);
    g.fill();
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  tokenTextures.set(n, t);
  return t;
}

interface TileObj {
  group: THREE.Group;
  lift: THREE.Group;
  top: THREE.Mesh;
  token: THREE.Group | null;
  hover: number;
  liftTarget: number;
}

export class BoardView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(-9, -9);
  private board: Board | null = null;
  private boardKey = '';
  private world = new THREE.Group();
  private tiles: TileObj[] = [];
  private pieces = new THREE.Group();
  private markers = new THREE.Group();
  private fx = new THREE.Group();
  private sea!: THREE.Mesh;
  private seaBase: Float32Array | null = null;
  private boats: THREE.Group[] = [];
  private robber = new THREE.Group();
  private robberTile = -1;
  private pieceKeys = new Map<string, THREE.Object3D>();
  private tweens: Tween[] = [];
  private mode: Mode = { kind: 'none' };
  private hovered: THREE.Object3D | null = null;
  private selectedTile: number | null = null;
  private raf = 0;
  private clock = new THREE.Clock();
  private ro: ResizeObserver;
  private down: { x: number; y: number } | null = null;
  private colors: string[] = [];
  onSelectTile: (id: number | null) => void = () => {};

  constructor(
    private el: HTMLElement,
    private handlers: BoardHandlers,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor('#1f1815');
    el.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 24;
    this.controls.minPolarAngle = 0.15;
    this.controls.maxPolarAngle = 1.12;
    this.controls.screenSpacePanning = false;
    this.resetCamera(false);

    this.buildEnvironment();
    this.scene.add(this.world);
    this.world.add(this.pieces, this.markers, this.fx, this.robber);
    this.buildRobber();

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onMove);
    dom.addEventListener('pointerdown', this.onDown);
    dom.addEventListener('pointerup', this.onUp);
    dom.addEventListener('pointerleave', () => this.pointer.set(-9, -9));

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.resize();
    this.loop();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  resetCamera(animate = true) {
    const target = new THREE.Vector3(0, 0, 0.5);
    const narrow = this.el.clientWidth < 700;
    const pos = new THREE.Vector3(0, narrow ? 12.5 : 13.5, narrow ? 7.5 : 10);
    if (!animate) {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
      return;
    }
    const p0 = this.camera.position.clone();
    const t0 = this.controls.target.clone();
    this.tween(700, (k) => {
      const e = easeInOut(k);
      this.camera.position.lerpVectors(p0, pos, e);
      this.controls.target.lerpVectors(t0, target, e);
    });
  }

  // ───────────────────── Décor ─────────────────────

  private buildEnvironment() {
    const hemi = new THREE.HemisphereLight('#fff6e8', '#3a2b25', 1.5);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff1d6', 2.6);
    sun.position.set(-6, 14, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -9;
    sc.right = sc.top = 9;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun);

    // La table en bois.
    const table = new THREE.Group();
    const planks = ['#2a1f1b', '#271d19', '#2d221d', '#251b17'];
    for (let i = -16; i < 16; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(60, 0.2, 0.96), mat(planks[(i + 16) % 4], { roughness: 1 }));
      m.position.set(0, -0.6, i);
      m.receiveShadow = true;
      table.add(m);
    }
    this.scene.add(table);

    // La mer : un disque irrégulier dont les vagues bougent doucement.
    const rng = new Rng(7);
    const rings = 9;
    const segs = 54;
    const pos: number[] = [0, 0, 0];
    const outer: number[] = [];
    for (let s = 0; s < segs; s++) outer.push(6.5 + rng.next() * 0.7);
    for (let r = 1; r <= rings; r++) {
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2 + (r % 2) * (Math.PI / segs);
        const rad = (outer[s] * r) / rings + (r < rings ? (rng.next() - 0.5) * 0.25 : 0);
        pos.push(Math.cos(a) * rad, 0, Math.sin(a) * rad);
      }
    }
    const idx: number[] = [];
    for (let s = 0; s < segs; s++) idx.push(0, 1 + ((s + 1) % segs), 1 + s);
    for (let r = 1; r < rings; r++) {
      const a0 = 1 + (r - 1) * segs;
      const b0 = 1 + r * segs;
      for (let s = 0; s < segs; s++) {
        const s1 = (s + 1) % segs;
        idx.push(a0 + s, a0 + s1, b0 + s);
        idx.push(a0 + s1, b0 + s1, b0 + s);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.sea = new THREE.Mesh(g, mat('#3a94b0', { roughness: 0.35, metalness: 0.05 }));
    this.sea.position.y = -0.05;
    this.sea.receiveShadow = true;
    this.seaBase = new Float32Array(pos);
    this.scene.add(this.sea);

    // Socle de la mer, qui donne son épaisseur à l'île.
    const shape = new THREE.Shape();
    outer.forEach((rad, s) => {
      const a = (s / segs) * Math.PI * 2;
      const x = Math.cos(a) * (rad + 0.05);
      const z = Math.sin(a) * (rad + 0.05);
      if (s === 0) shape.moveTo(x, z);
      else shape.lineTo(x, z);
    });
    const base = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.45, bevelEnabled: false }), mat('#1a5571'));
    base.rotation.x = Math.PI / 2;
    base.position.y = -0.04;
    base.castShadow = true;
    this.scene.add(base);
  }

  private buildRobber() {
    const cloak = new THREE.Mesh(GEO.cloak, mat('#2a2233'));
    cloak.position.y = 0.18;
    const hood = new THREE.Mesh(GEO.hood, mat('#3b3046'));
    hood.position.y = 0.4;
    cloak.castShadow = hood.castShadow = true;
    this.robber.add(cloak, hood);
    const mistMat = new THREE.MeshStandardMaterial({ color: '#e6e1f5', transparent: true, opacity: 0.55, flatShading: true, depthWrite: false });
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(GEO.mist, mistMat);
      const a = (i / 4) * Math.PI * 2;
      m.position.set(Math.cos(a) * 0.28, 0.1 + (i % 2) * 0.08, Math.sin(a) * 0.22);
      m.scale.set(1.4, 0.45, 0.9);
      m.userData.phase = a;
      this.robber.add(m);
    }
    this.robber.visible = false;
  }

  // ───────────────────── Plateau ─────────────────────

  setBoard(board: Board) {
    const key = board.tiles.map((t) => `${t.terrain}${t.number}`).join(',') + board.ports.map((p) => p.kind + p.edge).join(',');
    if (key === this.boardKey) return;
    this.boardKey = key;
    this.board = board;
    for (const t of this.tiles) this.world.remove(t.group);
    for (const b of this.boats) this.world.remove(b);
    this.tiles = [];
    this.boats = [];
    this.pieceKeys.forEach((o) => this.pieces.remove(o));
    this.pieceKeys.clear();

    board.tiles.forEach((t, i) => {
      const obj = this.buildTile(t.id, t.terrain, t.number);
      obj.group.position.set(t.x, 0, t.y);
      // Entrée en scène : les cases montent de la mer l'une après l'autre.
      const delay = i * 35;
      obj.group.position.y = -1.2;
      this.tween(
        650,
        (k) => {
          obj.group.position.y = -1.2 + 1.2 * easeOutBack(k);
        },
        undefined,
        delay,
      );
      this.world.add(obj.group);
      this.tiles.push(obj);
    });

    for (const p of board.ports) this.buildPort(board, p.id);
  }

  private buildTile(id: number, terrain: Terrain, num: number | null): TileObj {
    const pal = PALETTE[terrain];
    const group = new THREE.Group();
    const lift = new THREE.Group();
    group.add(lift);

    const halo = new THREE.Mesh(hexPrism(1.2, 0.05), mat('#6cc3d5', { roughness: 0.4 }));
    halo.position.y = -0.03;
    halo.receiveShadow = true;
    const sand = new THREE.Mesh(hexPrism(1.06, 0.18), mat('#e8d39f'));
    sand.position.y = 0.03;
    sand.receiveShadow = true;
    group.add(halo, sand);

    const body = new THREE.Mesh(hexPrism(0.97, 0.2), [mat(pal.side), mat(pal.body), mat(pal.side)]);
    body.position.y = 0.2;
    body.castShadow = body.receiveShadow = true;
    const top = new THREE.Mesh(hexPrism(0.88, 0.04), mat(pal.top, { emissive: '#000000' }).clone());
    top.position.y = TOP - 0.01;
    top.receiveShadow = true;
    top.userData = { kind: 'tile', id };
    body.userData = { kind: 'tile', id };
    lift.add(body, top);

    this.decorate(lift, id, terrain);

    let token: THREE.Group | null = null;
    if (num !== null) {
      token = new THREE.Group();
      const disc = new THREE.Mesh(GEO.token, mat('#1d2b35'));
      disc.castShadow = true;
      const face = new THREE.Mesh(GEO.tokenFace, new THREE.MeshBasicMaterial({ map: tokenTexture(num), transparent: true }));
      face.rotation.x = -Math.PI / 2;
      face.position.y = 0.035;
      token.add(disc, face);
      token.position.y = TOP + 0.08;
      lift.add(token);
    }
    return { group, lift, top, token, hover: 0, liftTarget: 0 };
  }

  /** Petits éléments de décor, placés en couronne pour laisser le jeton visible. */
  private decorate(parent: THREE.Group, id: number, terrain: Terrain) {
    const rng = new Rng(1000 + id * 31);
    const spots = (n: number, rMin = 0.4, rMax = 0.68) => {
      const out: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rng.next() * 0.5;
        const r = rMin + rng.next() * (rMax - rMin);
        out.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      return out;
    };
    const add = (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number, s = 1, ry = 0) => {
      const m = new THREE.Mesh(geo, mat(color));
      m.position.set(x, y, z);
      m.scale.setScalar(s);
      m.rotation.y = ry;
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    switch (terrain) {
      case 'forest':
        for (const [x, z] of spots(9)) {
          const s = 0.8 + rng.next() * 0.5;
          add(GEO.trunk, '#5d3d2a', x, TOP + 0.05 * s, z, s);
          add(rng.next() > 0.5 ? GEO.tree : GEO.tree2, rng.pick(['#2f7a4a', '#3d8b5a', '#275939', '#449b64']), x, TOP + 0.22 * s, z, s, rng.next() * 3);
        }
        break;
      case 'pasture':
        for (const [x, z] of spots(4, 0.42, 0.62)) {
          const ry = rng.next() * Math.PI * 2;
          add(GEO.sheepBody, '#fffaf0', x, TOP + 0.08, z, 1, ry).scale.set(1.25, 0.9, 0.9);
          add(GEO.sheepHead, '#35343e', x + Math.cos(ry) * 0.09, TOP + 0.1, z - Math.sin(ry) * 0.09, 1, ry);
        }
        for (const [x, z] of spots(4, 0.5, 0.7)) add(GEO.bush, '#8fbd5c', x, TOP + 0.03, z, 0.8 + rng.next() * 0.6);
        break;
      case 'fields':
        for (const [x, z] of spots(6, 0.42, 0.62)) {
          const ry = rng.next() * Math.PI;
          add(GEO.bale, '#f7cf5e', x, TOP + 0.04, z, 1, ry);
          if (rng.next() > 0.5) add(GEO.bale, '#e9bd47', x, TOP + 0.11, z, 0.8, ry);
        }
        break;
      case 'hills':
        for (const [x, z] of spots(4, 0.42, 0.62)) {
          const s = 0.7 + rng.next() * 0.5;
          add(GEO.brick, '#c96f48', x, TOP + 0.06 * s, z, s);
          add(GEO.brickTop, '#e08a5e', x, TOP + 0.15 * s, z, s);
        }
        break;
      case 'mountains': {
        const peaks: [number, number, number][] = [
          [-0.25, -0.38, 1],
          [0.3, -0.3, 0.8],
          [0.45, 0.32, 0.7],
          [-0.42, 0.3, 0.75],
        ];
        for (const [x, z, s] of peaks) {
          add(s > 0.85 ? GEO.peak : GEO.peakSmall, '#8e93a0', x, TOP + (s > 0.85 ? 0.27 : 0.17), z, s > 0.85 ? s : s * 1.2, rng.next() * 3);
          add(GEO.snow, '#f7f7fb', x, TOP + (s > 0.85 ? 0.45 : 0.3), z, s > 0.85 ? 1 : 0.8);
        }
        for (const [x, z] of spots(3, 0.55, 0.7)) add(GEO.rock, '#6d7280', x, TOP + 0.03, z, 1 + rng.next());
        break;
      }
      case 'desert': {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.08, 4, 9), mat('#3b2f45'));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = TOP + 0.03;
        parent.add(ring);
        for (const [x, z] of spots(5, 0.55, 0.72)) add(GEO.rock, '#4b3d54', x, TOP + 0.03, z, 1.2);
        break;
      }
    }
  }

  private buildPort(board: Board, id: number) {
    const p = board.ports[id];
    const e = board.edges[p.edge];
    const va = board.vertices[e.a];
    const vb = board.vertices[e.b];
    const group = new THREE.Group();

    // Pontons reliant les deux sommets du port au bateau.
    for (const v of [va, vb]) {
      const mx = (v.x + p.x) / 2;
      const mz = (v.y + p.y) / 2;
      const plank = new THREE.Mesh(GEO.plank, mat('#9a6b43'));
      plank.position.set(mx, 0.08, mz);
      plank.rotation.y = -Math.atan2(p.y - v.y, p.x - v.x);
      plank.scale.x = Math.hypot(p.x - v.x, p.y - v.y) / 0.42;
      plank.castShadow = true;
      this.world.add(plank);
      this.boats.push(plank as unknown as THREE.Group);
    }

    const sail = p.kind === 'any' ? '#f7f3ea' : RESOURCE_COLOR[p.kind as Resource];
    const hull = new THREE.Mesh(GEO.hull, mat('#8a5a36'));
    hull.scale.set(1.3, 1, 0.7);
    hull.rotation.y = Math.PI / 4;
    hull.castShadow = true;
    const mast = new THREE.Mesh(GEO.mast, mat('#5d3d2a'));
    mast.position.y = 0.22;
    const sailGeo = new THREE.BufferGeometry();
    sailGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.08, 0, 0, 0.4, 0, 0.22, 0.1, 0], 3));
    sailGeo.computeVertexNormals();
    const sailMesh = new THREE.Mesh(sailGeo, mat(sail, { side: THREE.DoubleSide }));
    sailMesh.castShadow = true;
    group.add(hull, mast, sailMesh);
    group.position.set(p.x, 0.02, p.y);
    group.rotation.y = -p.angle + Math.PI / 2;
    group.userData.phase = id;

    const label = textSprite(p.kind === 'any' ? '3:1' : `2:1 ${RESOURCE_LABEL[p.kind as Resource]}`, '#f1f4f5', { bg: 'rgba(22,35,44,.88)', size: 0.24 });
    label.position.set(0, 0.62, 0);
    group.add(label);
    this.world.add(group);
    this.boats.push(group);
  }

  // ───────────────────── Pièces ─────────────────────

  sync(view: GameView) {
    this.setBoard(view.board);
    this.colors = view.players.map((p) => p.color);
    const board = view.board;
    const seen = new Set<string>();

    for (const [eid, owner] of Object.entries(view.roads)) {
      const key = `r${eid}:${owner}`;
      seen.add(key);
      if (this.pieceKeys.has(key)) continue;
      const e = board.edges[Number(eid)];
      const a = board.vertices[e.a];
      const b = board.vertices[e.b];
      const m = new THREE.Mesh(GEO.road, mat(this.colors[owner]));
      m.castShadow = true;
      m.position.set((a.x + b.x) / 2, TOP + 0.05, (a.y + b.y) / 2);
      m.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
      this.addPiece(key, m);
    }
    for (const [vid, b] of Object.entries(view.buildings)) {
      const key = `${b.kind}${vid}:${b.owner}`;
      seen.add(key);
      if (this.pieceKeys.has(key)) continue;
      const v = board.vertices[Number(vid)];
      const g = new THREE.Group();
      const color = mat(this.colors[b.owner]);
      if (b.kind === 'settlement') {
        const body = new THREE.Mesh(GEO.houseBody, color);
        body.position.y = 0.075;
        const roof = new THREE.Mesh(GEO.houseRoof, color);
        roof.position.y = 0.21;
        roof.rotation.y = Math.PI / 4;
        g.add(body, roof);
      } else {
        const body = new THREE.Mesh(GEO.cityBody, color);
        body.position.set(0.04, 0.085, 0);
        const tower = new THREE.Mesh(GEO.cityTower, color);
        tower.position.set(-0.1, 0.16, 0);
        const roof = new THREE.Mesh(GEO.cityRoof, color);
        roof.position.set(-0.1, 0.38, 0);
        roof.rotation.y = Math.PI / 4;
        g.add(body, tower, roof);
      }
      g.traverse((o) => (o.castShadow = true));
      g.position.set(v.x, TOP, v.y);
      this.addPiece(key, g);
    }
    for (const [key, obj] of this.pieceKeys) {
      if (!seen.has(key)) {
        this.pieces.remove(obj);
        this.pieceKeys.delete(key);
      }
    }

    const rt = board.tiles[view.robber];
    if (this.robberTile !== view.robber) {
      const to = new THREE.Vector3(rt.x + 0.32, TOP, rt.y + 0.28);
      if (this.robberTile < 0 || !this.robber.visible) {
        this.robber.position.copy(to);
        this.robber.visible = true;
      } else {
        const from = this.robber.position.clone();
        this.tween(900, (k) => {
          const e = easeInOut(k);
          this.robber.position.lerpVectors(from, to, e);
          this.robber.position.y = TOP + Math.sin(k * Math.PI) * 1.4;
        });
      }
      this.robberTile = view.robber;
    }
  }

  private addPiece(key: string, obj: THREE.Object3D) {
    this.pieceKeys.set(key, obj);
    this.pieces.add(obj);
    const y = obj.position.y;
    const fresh = this.boardKeyAge() > 1.5;
    if (!fresh) return;
    obj.position.y = y + 1.6;
    this.tween(600, (k) => {
      obj.position.y = y + 1.6 * (1 - easeOutBack(k));
    });
  }

  private bornAt = performance.now();
  private boardKeyAge() {
    return (performance.now() - this.bornAt) / 1000;
  }

  // ───────────────────── Modes et marqueurs ─────────────────────

  setMode(mode: Mode, color = '#ffb938') {
    this.mode = mode;
    this.markers.clear();
    if (!this.board) return;
    const markMat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, transparent: true, opacity: 0.85 });
    if (mode.kind === 'settlement' || mode.kind === 'city') {
      for (const id of mode.vertices) {
        const v = this.board.vertices[id];
        const m = new THREE.Mesh(GEO.vertexMarker, markMat);
        m.position.set(v.x, TOP + (mode.kind === 'city' ? 0.36 : 0.04), v.y);
        m.userData = { kind: 'vertex', id, pulse: true };
        this.markers.add(m);
      }
    } else if (mode.kind === 'road') {
      for (const id of mode.edges) {
        const e = this.board.edges[id];
        const a = this.board.vertices[e.a];
        const b = this.board.vertices[e.b];
        const m = new THREE.Mesh(GEO.edgeMarker, markMat);
        m.position.set((a.x + b.x) / 2, TOP + 0.04, (a.y + b.y) / 2);
        m.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
        m.userData = { kind: 'edge', id, pulse: true };
        this.markers.add(m);
      }
    }
  }

  selectTile(id: number | null) {
    this.selectedTile = id;
  }

  // ───────────────────── Événements animés ─────────────────────

  playEvents(events: GameEvent[], view: GameView) {
    for (const ev of events) {
      if (ev.type === 'produce') {
        for (const tid of ev.tiles) this.pulseTile(tid);
        let i = 0;
        for (const [p, gains] of Object.entries(ev.gains)) {
          for (const [res, n] of Object.entries(gains)) {
            if (!n) continue;
            // On cherche une case de ce joueur qui a produit cette ressource.
            const tid = ev.tiles.find((t) => view.board.tiles[t].vertices.some((v) => view.buildings[v]?.owner === Number(p))) ?? ev.tiles[0];
            if (tid === undefined) continue;
            const t = view.board.tiles[tid];
            this.floatText(`+${n} ${RESOURCE_LABEL[res as Resource]}`, view.players[Number(p)].color, t.x, t.y, i++ * 140);
          }
        }
      } else if (ev.type === 'roll') {
        const sum = ev.dice[0] + ev.dice[1];
        for (const t of view.board.tiles) if (t.number === sum) this.bounceToken(t.id);
      }
    }
  }

  private pulseTile(id: number) {
    const t = this.tiles[id];
    if (!t) return;
    const m = t.top.material as THREE.MeshStandardMaterial;
    this.tween(1400, (k) => {
      const s = Math.sin(k * Math.PI);
      m.emissive.setRGB(s * 0.35, s * 0.28, s * 0.1);
      t.lift.position.y = s * 0.12;
    });
  }

  private bounceToken(id: number) {
    const tok = this.tiles[id]?.token;
    if (!tok) return;
    this.tween(700, (k) => {
      tok.position.y = TOP + 0.08 + Math.sin(k * Math.PI) * 0.35;
      tok.rotation.y = k * Math.PI * 2;
    });
  }

  private floatText(text: string, color: string, x: number, z: number, delay: number) {
    const sp = textSprite(text, color, { bg: 'rgba(14,23,29,.85)', size: 0.3 });
    sp.position.set(x, TOP + 0.6, z);
    sp.material.opacity = 0;
    this.fx.add(sp);
    this.tween(
      1800,
      (k) => {
        sp.position.y = TOP + 0.6 + k * 0.9;
        sp.material.opacity = k < 0.15 ? k / 0.15 : k > 0.75 ? (1 - k) / 0.25 : 1;
      },
      () => {
        this.fx.remove(sp);
        sp.material.map?.dispose();
        sp.material.dispose();
      },
      delay,
    );
  }

  // ───────────────────── Boucle et interactions ─────────────────────

  private tween(dur: number, update: (k: number) => void, done?: () => void, delay = 0) {
    this.tweens.push({ t0: performance.now() + delay, dur, update, done });
  }

  private resize() {
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    // Sur un écran étroit, on recule pour voir toute l'île.
    this.camera.fov = w / h < 0.9 ? 48 : 34;
    this.camera.updateProjectionMatrix();
  }

  private onMove = (e: PointerEvent) => {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };

  private onDown = (e: PointerEvent) => {
    this.down = { x: e.clientX, y: e.clientY };
    this.onMove(e);
  };

  private onUp = (e: PointerEvent) => {
    if (!this.down) return;
    const moved = Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y);
    this.down = null;
    if (moved > 6) return;
    this.onMove(e);
    const hit = this.pick();
    if (!hit) {
      this.selectedTile = null;
      this.onSelectTile(null);
      return;
    }
    const { kind, id } = hit.userData as { kind: string; id: number };
    if (kind === 'vertex') this.handlers.onVertex(id);
    else if (kind === 'edge') this.handlers.onEdge(id);
    else if (kind === 'tile') {
      if (this.mode.kind === 'robber') {
        if (this.mode.tiles.includes(id)) this.handlers.onTile(id);
      } else {
        this.selectedTile = this.selectedTile === id ? null : id;
        this.onSelectTile(this.selectedTile);
      }
    }
  };

  private pick(): THREE.Object3D | null {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (this.markers.children.length) {
      const hits = this.raycaster.intersectObjects(this.markers.children, false);
      if (hits.length) return hits[0].object;
      // Tolérance au doigt : le marqueur le plus proche du rayon.
      let best: THREE.Object3D | null = null;
      let bestD = 0.22;
      const ray = this.raycaster.ray;
      for (const m of this.markers.children) {
        const d = ray.distanceToPoint(m.position);
        if (d < bestD) {
          bestD = d;
          best = m;
        }
      }
      if (best) return best;
      if (this.mode.kind !== 'robber') return null;
    }
    const targets = this.tiles.flatMap((t) => t.lift.children.filter((c) => c.userData.kind === 'tile'));
    const hits = this.raycaster.intersectObjects(targets, false);
    return hits[0]?.object ?? null;
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const t = this.clock.getElapsedTime();

    // Interpolations en cours.
    this.tweens = this.tweens.filter((tw) => {
      if (now < tw.t0) return true;
      const k = Math.min(1, (now - tw.t0) / tw.dur);
      tw.update(k);
      if (k >= 1) {
        tw.done?.();
        return false;
      }
      return true;
    });

    // Survol.
    const hit = this.down ? null : this.pick();
    if (hit !== this.hovered) {
      this.hovered = hit;
      this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    }
    const hoverTile = hit?.userData.kind === 'tile' ? (hit.userData.id as number) : -1;
    this.tiles.forEach((obj, i) => {
      const robberable = this.mode.kind === 'robber' && this.mode.tiles.includes(i);
      const target = i === this.selectedTile ? 0.2 : i === hoverTile && (this.mode.kind === 'none' || robberable) ? 0.14 : robberable ? 0.05 : 0;
      obj.hover += (target - obj.hover) * 0.18;
      obj.group.children[2].position.y = obj.hover; // groupe « lift »
    });

    // Marqueurs qui respirent.
    for (const m of this.markers.children) {
      const s = 1 + Math.sin(t * 4) * 0.12 + (m === hit ? 0.35 : 0);
      m.scale.set(s, 1, s);
    }

    // Vagues et bateaux.
    if (this.seaBase) {
      const pos = this.sea.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = this.seaBase[i * 3];
        const z = this.seaBase[i * 3 + 2];
        pos.setY(i, Math.sin(x * 1.3 + t * 0.9) * 0.025 + Math.cos(z * 1.1 + t * 0.7) * 0.025);
      }
      pos.needsUpdate = true;
      this.sea.geometry.computeVertexNormals();
    }
    for (const b of this.boats) {
      if (b.userData.phase === undefined) continue;
      b.position.y = 0.02 + Math.sin(t * 1.4 + b.userData.phase) * 0.025;
      b.rotation.z = Math.sin(t * 1.1 + b.userData.phase) * 0.05;
    }

    // La brume tourne lentement.
    this.robber.children.forEach((c) => {
      if (c.userData.phase === undefined) return;
      const a = c.userData.phase + t * 0.6;
      c.position.x = Math.cos(a) * 0.3;
      c.position.z = Math.sin(a) * 0.24;
    });

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}
