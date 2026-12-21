// Plateau en Three.js : île low-poly, cases en dalles, pièces des joueurs,
// marqueurs de construction et animations (dés, production, pose, brume).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../shared/board';
import type { Board, GameEvent, GameView, Resource, Terrain } from '../../shared/types';
import { RESOURCE_COLOR, RESOURCE_LABEL, TRACK_COLOR, TRACKS } from '../../shared/types';

export type Mode =
  | { kind: 'none' }
  | { kind: 'settlement' | 'city'; vertices: number[] }
  | { kind: 'road'; edges: number[]; shipEdges?: number[] }
  | { kind: 'robber'; tiles: number[] }
  /** Choix libre d'un sommet (chevaliers, remparts…) ; `high` : au-dessus des pièces. */
  | { kind: 'vertex'; vertices: number[]; high?: boolean };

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
  gold: { top: '#86b862', body: '#6f9c50', side: '#3f6330' },
  fog: { top: '#d9dde6', body: '#b5bbc7', side: '#7d8494' },
  sea: { top: '#2f97b8', body: '#2f97b8', side: '#2f97b8' },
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
  shipHull: (() => {
    const g = new THREE.BoxGeometry(0.42, 0.1, 0.16);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      // Coque effilée à l'avant et resserrée en bas.
      if (p.getY(i) < 0) p.setZ(i, p.getZ(i) * 0.55);
      if (p.getX(i) > 0) p.setZ(i, p.getZ(i) * 0.35);
    }
    g.computeVertexNormals();
    return g;
  })(),
  shipMast: new THREE.CylinderGeometry(0.012, 0.012, 0.36, 5),
  sail: (() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, -0.1, 0, 0, 0.17, 0, 0.16, -0.1, 0], 3));
    g.computeVertexNormals();
    return g;
  })(),
  flag: new THREE.BoxGeometry(0.1, 0.05, 0.01),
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
  knightBase: new THREE.CylinderGeometry(0.13, 0.15, 0.05, 10),
  knightBody: new THREE.CylinderGeometry(0.06, 0.11, 0.2, 7),
  knightHead: new THREE.IcosahedronGeometry(0.07, 0),
  knightShield: new THREE.CylinderGeometry(0.085, 0.085, 0.03, 6),
  wallSide: new THREE.BoxGeometry(0.5, 0.12, 0.06),
  wallTower: new THREE.CylinderGeometry(0.06, 0.07, 0.18, 6),
  metroTower: new THREE.CylinderGeometry(0.075, 0.09, 0.62, 6),
  metroRoof: new THREE.ConeGeometry(0.13, 0.22, 6),
  merchantBody: new THREE.ConeGeometry(0.12, 0.34, 7),
  merchantHat: new THREE.CylinderGeometry(0.1, 0.1, 0.03, 9),
};

/** Déforme légèrement une géométrie, sommets fusionnés, pour un rendu moins « primitive ». */
function rough(geo: THREE.BufferGeometry, amount: number, seed: number, keepBase = true) {
  const g = mergeVertices(geo.deleteAttribute('normal').deleteAttribute('uv'));
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  g.computeBoundingBox();
  const minY = g.boundingBox!.min.y;
  const rng = new Rng(seed);
  for (let i = 0; i < p.count; i++) {
    if (keepBase && p.getY(i) - minY < 1e-4) continue;
    p.setXYZ(i, p.getX(i) + (rng.next() - 0.5) * amount, p.getY(i) + (rng.next() - 0.5) * amount * 0.6, p.getZ(i) + (rng.next() - 0.5) * amount);
  }
  g.computeVertexNormals();
  return g;
}

const DECO = {
  trunk: new THREE.CylinderGeometry(0.022, 0.03, 0.08, 5),
  pineLow: rough(new THREE.ConeGeometry(0.13, 0.22, 7), 0.02, 1),
  pineHigh: rough(new THREE.ConeGeometry(0.09, 0.17, 7), 0.015, 2),
  crown: rough(new THREE.IcosahedronGeometry(0.11, 1), 0.035, 3, false),
  tuft: rough(new THREE.ConeGeometry(0.05, 0.07, 5), 0.02, 4),
  wool: rough(new THREE.IcosahedronGeometry(0.065, 1), 0.02, 5, false),
  head: new THREE.BoxGeometry(0.05, 0.05, 0.045),
  leg: new THREE.CylinderGeometry(0.009, 0.009, 0.05, 4),
  row: new THREE.BoxGeometry(1, 0.07, 0.12),
  bale: new THREE.CylinderGeometry(0.06, 0.06, 0.11, 10),
  terrace1: rough(new THREE.CylinderGeometry(0.27, 0.3, 0.08, 7), 0.03, 6),
  terrace2: rough(new THREE.CylinderGeometry(0.19, 0.24, 0.06, 7), 0.025, 7),
  terrace3: rough(new THREE.CylinderGeometry(0.1, 0.15, 0.05, 7), 0.02, 8),
  brick: new THREE.BoxGeometry(0.055, 0.035, 0.1),
  peak: rough(new THREE.ConeGeometry(0.36, 0.6, 7, 3), 0.07, 9),
  snow: rough(new THREE.ConeGeometry(0.135, 0.15, 7, 1), 0.02, 10),
  rock: rough(new THREE.DodecahedronGeometry(0.07, 0), 0.03, 11, false),
  pit: new THREE.CylinderGeometry(0.4, 0.4, 0.01, 18),
  crater: rough(new THREE.TorusGeometry(0.44, 0.09, 6, 16), 0.04, 12, false),
};

const FOAM = new THREE.MeshStandardMaterial({ color: '#eaf8f6', transparent: true, opacity: 0.75, roughness: 0.6 });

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
  private seaGroup = new THREE.Group();
  /** Facteur d'échelle du plateau (1 = 19 cases, plus pour la Grande tablée). */
  private extent = 1;
  private seaScale = 1;
  private pirate = new THREE.Group();
  private pirateTile = -1;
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
    this.controls.maxDistance = 30;
    this.controls.minPolarAngle = 0.15;
    this.controls.maxPolarAngle = 1.12;
    this.controls.screenSpacePanning = false;
    this.resetCamera(false);

    this.buildEnvironment();
    this.scene.add(this.world);
    this.world.add(this.pieces, this.markers, this.fx, this.robber, this.pirate);
    this.buildPirate();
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
    const pos = new THREE.Vector3(0, narrow ? 12.5 : 13.5, narrow ? 7.5 : 10).multiplyScalar(this.extent);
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

    // La mer : un disque régulier, teinté du lagon au large (voir colorSea),
    // dont les vagues bougent à peine. L'ombrage plat donne les facettes.
    const rings = 18;
    const segs = 84;
    const R = 6.5;
    const pos: number[] = [0, 0, 0];
    for (let r = 1; r <= rings; r++) {
      for (let k = 0; k < segs; k++) {
        const ang = (k / segs) * Math.PI * 2 + (r % 2) * (Math.PI / segs);
        const rad = (R * r) / rings;
        pos.push(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
      }
    }
    const idx: number[] = [];
    for (let k = 0; k < segs; k++) idx.push(0, 1 + ((k + 1) % segs), 1 + k);
    for (let r = 1; r < rings; r++) {
      const a0 = 1 + (r - 1) * segs;
      const b0 = 1 + r * segs;
      for (let k = 0; k < segs; k++) {
        const k1 = (k + 1) % segs;
        if (r % 2) {
          idx.push(a0 + k, a0 + k1, b0 + k1);
          idx.push(a0 + k, b0 + k1, b0 + k);
        } else {
          idx.push(a0 + k, a0 + k1, b0 + k);
          idx.push(a0 + k1, b0 + k1, b0 + k);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0.2), 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.sea = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.28, metalness: 0.05 }));
    this.sea.position.y = -0.06;
    this.sea.receiveShadow = true;
    this.seaBase = new Float32Array(pos);
    this.seaGroup.add(this.sea);
    this.scene.add(this.seaGroup);

    // Le bord de la mer, net et rond, qui donne son épaisseur au plateau.
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.06, R + 0.18, 0.5, segs, 1, true), mat('#1b5873'));
    rim.position.y = -0.3;
    this.seaGroup.add(rim);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(R + 0.06, 0.06, 4, segs), mat('#2a7898'));
    lip.rotation.x = Math.PI / 2;
    lip.position.y = -0.06;
    this.seaGroup.add(lip);
  }

  /** Teinte de la mer selon la distance à la côte : lagon turquoise, puis large. */
  private colorSea(board: Board) {
    if (!this.seaBase) return;
    const shallow = new THREE.Color('#62cbd4');
    const mid = new THREE.Color('#2f97b8');
    const deep = new THREE.Color('#1f6f93');
    const col = this.sea.geometry.getAttribute('color') as THREE.BufferAttribute;
    const c = new THREE.Color();
    const n = this.seaBase.length / 3;
    for (let i = 0; i < n; i++) {
      const x = this.seaBase[i * 3] * this.seaScale;
      const z = this.seaBase[i * 3 + 2] * this.seaScale;
      let d = Infinity;
      for (const t of board.tiles) if (t.terrain !== 'sea') d = Math.min(d, Math.hypot(x - t.x, z - t.y));
      const k = Math.min(1, Math.max(0, (d - 1.0) / 1.1));
      if (k < 0.5) c.lerpColors(shallow, mid, k * 2);
      else c.lerpColors(mid, deep, Math.min(1, (k - 0.5) * 1.4));
      // Une pointe d'irrégularité, pour que les facettes accrochent la lumière.
      const jit = (Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
      c.offsetHSL(0, 0, jit * 0.025);
      col.setXYZ(i, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  }

  /** Un petit navire : coque, mât et voile aux couleurs du joueur. */
  private boat(sail: string, hull = '#6b4630', scale = 1) {
    const g = new THREE.Group();
    const h = new THREE.Mesh(GEO.shipHull, mat(hull));
    h.position.y = 0.05;
    const mast = new THREE.Mesh(GEO.shipMast, mat('#4a3324'));
    mast.position.y = 0.22;
    const s = new THREE.Mesh(GEO.sail, mat(sail, { side: THREE.DoubleSide }));
    s.position.set(0.02, 0.24, 0);
    g.add(h, mast, s);
    g.scale.setScalar(scale);
    g.traverse((o) => (o.castShadow = true));
    return g;
  }

  private buildPirate() {
    const b = this.boat('#1d1a22', '#2a2026', 1.5);
    const flag = new THREE.Mesh(GEO.flag, mat('#d9473b'));
    flag.position.set(0, 0.62, 0);
    b.add(flag);
    this.pirate.add(b);
    this.pirate.visible = false;
  }

  /** Position d'une pièce sur une arête : un navire glisse vers le large. */
  private edgeSpot(edge: number, sea: boolean) {
    const board = this.board!;
    const e = board.edges[edge];
    const a = board.vertices[e.a];
    const b = board.vertices[e.b];
    let x = (a.x + b.x) / 2;
    let z = (a.y + b.y) / 2;
    if (sea) {
      const land = e.tiles.map((t) => board.tiles[t]).filter((t) => t.terrain !== 'sea' && t.terrain !== 'fog');
      const water = e.tiles.map((t) => board.tiles[t]).filter((t) => t.terrain === 'sea');
      if (land.length && water.length) {
        x += (water[0].x - x) * 0.28;
        z += (water[0].y - z) * 0.28;
      }
    }
    return { x, z, rot: -Math.atan2(b.y - a.y, b.x - a.x), y: sea ? 0.0 : TOP };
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
    const tileKey = (t: Board['tiles'][number]) => `${t.terrain}${t.number}`;
    const layout = board.tiles.map((t) => `${t.q},${t.r}`).join(';') + board.ports.map((p) => p.kind + p.edge).join(',');
    const key = layout + '|' + board.tiles.map(tileKey).join(',');
    if (key === this.boardKey) return;
    // Même carte, quelques cases révélées : on ne remplace que celles-ci.
    if (this.board && this.boardKey.startsWith(layout + '|') && this.tiles.length === board.tiles.length) {
      const old = this.board;
      this.boardKey = key;
      this.board = board;
      board.tiles.forEach((t, i) => {
        if (tileKey(t) === tileKey(old.tiles[i])) return;
        this.world.remove(this.tiles[i].group);
        const obj = this.buildTile(t.id, t.terrain, t.number);
        obj.group.position.set(t.x, -0.8, t.y);
        this.tween(700, (k) => (obj.group.position.y = -0.8 + 0.8 * easeOutBack(k)));
        this.world.add(obj.group);
        this.tiles[i] = obj;
      });
      this.colorSea(board);
      return;
    }
    this.boardKey = key;
    this.board = board;
    // Mer et caméra s'adaptent à la taille de l'île.
    const reach = Math.max(...board.tiles.filter((t) => t.terrain !== 'sea').map((t) => Math.hypot(t.x, t.y))) + 1.6;
    const extent = Math.max(1, reach / (Math.sqrt(12) + 1));
    if (extent !== this.extent) {
      this.extent = extent;
      const seaReach = Math.max(...board.tiles.map((t) => Math.hypot(t.x, t.y))) + 1;
      const seaScale = Math.max(extent, seaReach / 6.5);
      this.seaGroup.scale.set(seaScale, 1, seaScale);
      this.seaScale = seaScale;
      this.resetCamera(false);
    }
    this.colorSea(board);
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

    if (terrain === 'sea') {
      // Case de mer : invisible, mais cliquable (corsaire) ; un léger reflet au survol.
      const top = new THREE.Mesh(hexPrism(0.98, 0.02), new THREE.MeshStandardMaterial({ color: '#bfefff', transparent: true, opacity: 0, depthWrite: false, emissive: '#000000' }));
      top.position.y = 0.0;
      top.userData = { kind: 'tile', id };
      lift.add(top);
      return { group, lift, top, token: null, hover: 0, liftTarget: 0 };
    }

    // Liseré d'écume autour de l'île : seul son bord dépasse du sable.
    const foam = new THREE.Mesh(hexPrism(1.13, 0.04), FOAM);
    foam.position.y = -0.045;
    const sand = new THREE.Mesh(hexPrism(1.06, 0.2), mat('#ead7a4'));
    sand.position.y = 0.02;
    sand.receiveShadow = true;
    group.add(foam, sand);

    const body = new THREE.Mesh(hexPrism(0.97, 0.2), [mat(pal.side), mat(pal.body), mat(pal.side)]);
    body.position.y = 0.2;
    body.castShadow = body.receiveShadow = true;
    const topGeo = new THREE.CylinderGeometry(0.86, 0.92, 0.05, 6, 1);
    topGeo.rotateY(Math.PI / 2);
    const top = new THREE.Mesh(topGeo, mat(pal.top, { emissive: '#000000' }).clone());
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

  /** Décors low-poly, placés en couronne pour laisser le jeton visible. */
  private decorate(parent: THREE.Group, id: number, terrain: Terrain) {
    const rng = new Rng(1000 + id * 31);
    const spots = (n: number, rMin = 0.42, rMax = 0.7) => {
      const out: [number, number][] = [];
      let guard = 0;
      while (out.length < n && guard++ < 400) {
        const a = rng.next() * Math.PI * 2;
        const r = rMin + rng.next() * (rMax - rMin);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        // À l'intérieur de l'hexagone, et pas trop serrés.
        if (Math.abs(z) > 0.74 || Math.abs(x) * 0.866 + Math.abs(z) * 0.5 > 0.74) continue;
        if (out.some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.17)) continue;
        out.push([x, z]);
      }
      return out;
    };
    const add = (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, ry = 0) => {
      const m = new THREE.Mesh(geo, mat(color));
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.y = ry;
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const y0 = TOP + 0.015;
    switch (terrain) {
      case 'forest': {
        const greens = ['#2f7a4a', '#3a8a56', '#2a6b42', '#469a5f'];
        for (const [x, z] of spots(11)) {
          const s = 0.75 + rng.next() * 0.45;
          add(DECO.trunk, '#6b4630', x, y0 + 0.04 * s, z, s);
          if (rng.next() < 0.7) {
            const g = rng.pick(greens);
            add(DECO.pineLow, g, x, y0 + 0.17 * s, z, s, s, s, rng.next() * 3);
            add(DECO.pineHigh, g, x, y0 + 0.3 * s, z, s, s, s, rng.next() * 3);
          } else {
            add(DECO.crown, rng.pick(['#5ea85a', '#6fb663']), x, y0 + 0.17 * s, z, s, s * 0.95, s, rng.next() * 3);
          }
        }
        break;
      }
      case 'pasture': {
        for (const [x, z] of spots(7, 0.45, 0.72)) add(DECO.tuft, rng.pick(['#86b955', '#97c862', '#7aad4b']), x, y0 + 0.03, z, 0.8 + rng.next() * 0.6, 1, 1, rng.next() * 3);
        for (const [x, z] of spots(3, 0.42, 0.62)) {
          const ry = rng.next() * Math.PI * 2;
          const sheep = new THREE.Group();
          const wool = new THREE.Mesh(DECO.wool, mat('#fbf7ee'));
          wool.scale.set(1.35, 0.95, 1);
          wool.position.y = 0.085;
          const head = new THREE.Mesh(DECO.head, mat('#3a3742'));
          head.position.set(0.1, 0.1, 0);
          for (const [lx, lz] of [[0.05, 0.035], [0.05, -0.035], [-0.05, 0.035], [-0.05, -0.035]]) {
            const leg = new THREE.Mesh(DECO.leg, mat('#3a3742'));
            leg.position.set(lx, 0.025, lz);
            sheep.add(leg);
          }
          sheep.add(wool, head);
          sheep.traverse((o) => (o.castShadow = true));
          sheep.position.set(x, y0, z);
          sheep.rotation.y = ry;
          parent.add(sheep);
        }
        break;
      }
      case 'fields': {
        // Des rangées de blé parallèles, coupées au bord de l'hexagone.
        const ang = rng.next() * Math.PI;
        const rows = new THREE.Group();
        for (let i = -3; i <= 3; i++) {
          const off = i * 0.2;
          const half = Math.sqrt(Math.max(0, 0.72 * 0.72 - off * off)) * 0.95;
          if (half < 0.15) continue;
          const left = Math.abs(off) < 0.3 ? 0.22 : 0; // laisse la place au jeton
          for (const [a0, a1] of left ? [[-half, -left], [left, half]] : [[-half, half]]) {
            const len = a1 - a0;
            if (len < 0.1) continue;
            const row = new THREE.Mesh(DECO.row, mat(i % 2 ? '#f2c95a' : '#e8b945'));
            row.scale.set(len, 1, 1);
            row.position.set((a0 + a1) / 2, y0 + 0.035, off);
            row.castShadow = true;
            rows.add(row);
          }
        }
        rows.rotation.y = ang;
        parent.add(rows);
        for (const [x, z] of spots(2, 0.5, 0.66)) {
          const bale = add(DECO.bale, '#d9a83c', x, y0 + 0.07, z, 1, 1, 1, rng.next() * 3);
          bale.rotation.z = Math.PI / 2;
        }
        break;
      }
      case 'hills': {
        // Une carrière en gradins et des piles de briques.
        const [qx, qz] = spots(1, 0.38, 0.45)[0] ?? [0.4, 0];
        add(DECO.terrace1, '#b65a3a', qx, y0 + 0.04, qz);
        add(DECO.terrace2, '#cf6d47', qx, y0 + 0.1, qz);
        add(DECO.terrace3, '#e08458', qx, y0 + 0.15, qz);
        for (const [x, z] of spots(3, 0.45, 0.7).filter(([x, z]) => Math.hypot(x - qx, z - qz) > 0.32)) {
          const ry = rng.next() * Math.PI;
          const pile = new THREE.Group();
          const rowsOf = [3, 2, 1];
          rowsOf.forEach((n, level) => {
            for (let i = 0; i < n; i++) {
              const b = new THREE.Mesh(DECO.brick, mat(level % 2 ? '#c4613d' : '#a94f31'));
              b.position.set((i - (n - 1) / 2) * 0.062, 0.02 + level * 0.038, 0);
              b.castShadow = true;
              pile.add(b);
            }
          });
          pile.position.set(x, y0, z);
          pile.rotation.y = ry;
          parent.add(pile);
        }
        break;
      }
      case 'mountains': {
        const peaks: [number, number, number][] = [
          [-0.3, -0.36, 1],
          [0.3, -0.36, 0.78],
          [0.48, 0.25, 0.68],
          [-0.46, 0.28, 0.74],
        ];
        for (const [x, z, sc] of peaks) {
          const ry = rng.next() * Math.PI;
          add(DECO.peak, sc > 0.9 ? '#8c92a0' : '#9aa0ad', x, y0 + 0.3 * sc, z, sc, sc, sc, ry);
          add(DECO.snow, '#f3f5fa', x, y0 + 0.53 * sc, z, sc, sc, sc, ry);
        }
        for (const [x, z] of spots(3, 0.55, 0.72)) add(DECO.rock, '#737a88', x, y0 + 0.03, z, 0.8 + rng.next() * 0.6, 0.7, 1, rng.next() * 3);
        break;
      }
      case 'gold': {
        // Une rivière d'or qui serpente et quelques pépites.
        const river = new THREE.Group();
        for (let i = -4; i <= 4; i++) {
          const seg = new THREE.Mesh(DECO.row, mat('#f3c443', { emissive: '#7a5410' }));
          const x = i * 0.16;
          seg.scale.set(0.2, 0.35, 0.9);
          seg.position.set(x, y0 + 0.012, Math.sin(i * 0.9) * 0.16);
          seg.rotation.y = -Math.cos(i * 0.9) * 0.5;
          river.add(seg);
        }
        river.rotation.y = rng.next() * Math.PI;
        // Le jeton reste lisible : la rivière passe au bord.
        river.position.z = 0.42;
        parent.add(river);
        for (const [x, z] of spots(6, 0.45, 0.72)) {
          const n = add(DECO.rock, '#f1c232', x, y0 + 0.04, z, 0.7 + rng.next() * 0.4, 0.7, 0.8, rng.next() * 3);
          (n.material as THREE.MeshStandardMaterial).metalness = 0.6;
        }
        for (const [x, z] of spots(3, 0.5, 0.72)) add(DECO.tuft, '#5f9a48', x, y0 + 0.03, z, 1, 1, 1, rng.next() * 3);
        break;
      }
      case 'fog': {
        const mist = new THREE.MeshStandardMaterial({ color: '#eef0f6', transparent: true, opacity: 0.85, flatShading: true });
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + rng.next();
          const r = i === 0 ? 0 : 0.3 + rng.next() * 0.3;
          const m = new THREE.Mesh(GEO.mist, mist);
          m.position.set(Math.cos(a) * r, y0 + 0.08 + rng.next() * 0.1, Math.sin(a) * r);
          m.scale.set(1.6 + rng.next(), 0.7, 1.3 + rng.next() * 0.6);
          parent.add(m);
        }
        break;
      }
      case 'desert': {
        const pit = new THREE.Mesh(DECO.pit, mat('#2c2236'));
        pit.position.y = y0 + 0.002;
        parent.add(pit);
        const ring = new THREE.Mesh(DECO.crater, mat('#6a5876'));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = y0 + 0.03;
        ring.castShadow = true;
        parent.add(ring);
        for (const [x, z] of spots(5, 0.6, 0.74)) add(DECO.rock, '#54465e', x, y0 + 0.03, z, 1 + rng.next() * 0.5, 0.7, 1, rng.next() * 3);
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
    for (const [eid, owner] of Object.entries(view.ships ?? {})) {
      const key = `s${eid}:${owner}`;
      seen.add(key);
      if (this.pieceKeys.has(key)) continue;
      const spot = this.edgeSpot(Number(eid), true);
      const color = this.colors[owner];
      // Coque aux couleurs du joueur, voile claire : lisible de loin.
      const boat = this.boat('#fbf7ee', color, 1.55);
      boat.position.set(spot.x, spot.y, spot.z);
      boat.rotation.y = spot.rot;
      this.addPiece(key, boat);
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
    if (view.ck) this.syncCk(view, seen);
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

    const pt = view.pirate ?? null;
    if (pt === null) this.pirate.visible = false;
    else if (this.pirateTile !== pt) {
      const t = board.tiles[pt];
      const to = new THREE.Vector3(t.x, 0.0, t.y);
      if (!this.pirate.visible) {
        this.pirate.position.copy(to);
        this.pirate.visible = true;
      } else {
        const from = this.pirate.position.clone();
        this.tween(1100, (k) => {
          this.pirate.position.lerpVectors(from, to, easeInOut(k));
          this.pirate.rotation.y = Math.sin(k * Math.PI) * 0.6;
        });
      }
      this.pirateTile = pt;
    }
  }

  /** Cités et Remparts : chevaliers, remparts, métropoles et marchand. */
  private syncCk(view: GameView, seen: Set<string>) {
    const ck = view.ck!;
    const at = (v: number) => view.board.vertices[v];
    const put = (key: string, make: () => THREE.Group, x: number, z: number) => {
      seen.add(key);
      if (this.pieceKeys.has(key)) return;
      const g = make();
      g.traverse((o) => (o.castShadow = !(o instanceof THREE.Sprite)));
      g.position.set(x, TOP, z);
      this.addPiece(key, g);
    };
    const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      return o;
    };
    for (const [vid, k] of Object.entries(ck.knights)) {
      const v = at(Number(vid));
      put(
        `k${vid}:${k.owner}:${k.level}:${k.active}`,
        () => {
          const g = new THREE.Group();
          const color = mat(this.colors[k.owner]);
          // Actif : casque et écu dorés ; inactif : acier terne.
          const metal = mat(k.active ? '#f2c14e' : '#6d7178');
          const h = 0.85 + k.level * 0.18;
          const body = mesh(GEO.knightBody, color, 0, 0.05 + 0.1 * h, 0);
          body.scale.y = h;
          g.add(mesh(GEO.knightBase, color, 0, 0.025, 0), body, mesh(GEO.knightHead, metal, 0, 0.09 + 0.2 * h, 0));
          const shield = mesh(GEO.knightShield, metal, 0, 0.05 + 0.1 * h, 0.11);
          shield.rotation.x = Math.PI / 2;
          g.add(shield);
          const badge = textSprite(String(k.level), k.active ? '#1d1608' : '#e8e8ea', { bg: k.active ? '#f2c14e' : '#3a3c42', size: 0.22 });
          badge.position.set(0, 0.34 + 0.2 * h, 0);
          g.add(badge);
          return g;
        },
        v.x,
        v.y,
      );
    }
    for (const vid of ck.walls) {
      const v = at(vid);
      put(
        `w${vid}`,
        () => {
          const g = new THREE.Group();
          const stone = mat('#b9b4a8');
          for (const [x, z, r] of [[0, 0.24, 0], [0, -0.24, 0], [0.24, 0, Math.PI / 2], [-0.24, 0, Math.PI / 2]] as const) {
            const w = mesh(GEO.wallSide, stone, x, 0.06, z);
            w.rotation.y = r;
            g.add(w);
          }
          for (const x of [-0.24, 0.24]) for (const z of [-0.24, 0.24]) g.add(mesh(GEO.wallTower, stone, x, 0.09, z));
          return g;
        },
        v.x,
        v.y,
      );
    }
    for (const t of TRACKS) {
      const vid = ck.metropolis[t];
      if (vid === null) continue;
      const v = at(vid);
      put(
        `m${t}${vid}`,
        () => {
          const g = new THREE.Group();
          g.add(mesh(GEO.metroTower, mat('#f3ead6'), 0.13, 0.31, -0.06), mesh(GEO.metroRoof, mat(TRACK_COLOR[t]), 0.13, 0.73, -0.06));
          return g;
        },
        v.x,
        v.y,
      );
    }
    if (ck.merchant) {
      const t = view.board.tiles[ck.merchant.tile];
      const owner = ck.merchant.player;
      put(
        `merchant${t.id}:${owner}`,
        () => {
          const g = new THREE.Group();
          g.add(mesh(GEO.merchantBody, mat(this.colors[owner]), 0, 0.17, 0), mesh(GEO.knightHead, mat('#e9c9a0'), 0, 0.37, 0), mesh(GEO.merchantHat, mat('#e2b23c'), 0, 0.43, 0));
          const tag = textSprite('2:1', '#1d1608', { bg: '#e2b23c', size: 0.22 });
          tag.position.set(0, 0.62, 0);
          g.add(tag);
          return g;
        },
        t.x - 0.36,
        t.y + 0.3,
      );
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
    // Sur une pièce du joueur, un repère à sa couleur se perdrait : on le met en blanc.
    if (mode.kind === 'vertex' && mode.high) color = '#ffffff';
    const markMat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, transparent: true, opacity: 0.85 });
    const seaMat = new THREE.MeshStandardMaterial({ color: '#e8fbff', emissive: '#9be7ff', emissiveIntensity: 0.6, transparent: true, opacity: 0.9 });
    if (mode.kind === 'settlement' || mode.kind === 'city' || mode.kind === 'vertex') {
      const y = mode.kind === 'city' ? 0.36 : mode.kind === 'vertex' && mode.high ? 0.62 : 0.04;
      for (const id of mode.vertices) {
        const v = this.board.vertices[id];
        const m = new THREE.Mesh(GEO.vertexMarker, markMat);
        m.position.set(v.x, TOP + y, v.y);
        m.userData = { kind: 'vertex', id, pulse: true };
        this.markers.add(m);
      }
    } else if (mode.kind === 'road') {
      const sea = new Set(mode.shipEdges ?? []);
      for (const id of [...mode.edges, ...(mode.shipEdges ?? []).filter((e) => !mode.edges.includes(e))]) {
        const onSea = sea.has(id) && !mode.edges.includes(id);
        const spot = this.edgeSpot(id, onSea);
        const m = new THREE.Mesh(GEO.edgeMarker, onSea ? seaMat : markMat);
        m.position.set(spot.x, spot.y + 0.04, spot.z);
        m.rotation.y = spot.rot;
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
      t.liftTarget = s * 0.12;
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
      obj.lift.position.y = obj.hover + obj.liftTarget;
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
        pos.setY(i, Math.sin(x * 1.7 + t * 0.8) * 0.018 + Math.cos(z * 1.4 + t * 0.6) * 0.018);
      }
      pos.needsUpdate = true;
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
