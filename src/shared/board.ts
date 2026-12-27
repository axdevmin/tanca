import type { Board, Edge, Port, Resource, Terrain, Tile, Vertex } from './types';

/** Générateur pseudo-aléatoire (mulberry32) dont l'état tient dans un nombre. */
export class Rng {
  constructor(public state: number) {}
  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  pick<T>(arr: readonly T[]): T {
    return arr[this.int(arr.length)];
  }
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
}

export const SQ3 = Math.sqrt(3);

/** Hexagones à sommet plat : coordonnées axiales vers le plan (rayon 1). */
export function hexCenter(q: number, r: number) {
  return { x: 1.5 * q, y: SQ3 * (r + q / 2) };
}

export function hexCorner(cx: number, cy: number, i: number) {
  const a = (Math.PI / 3) * i;
  return { x: cx + Math.cos(a), y: cy + Math.sin(a) };
}

const AXIAL_DIRS = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

export const BASE_TERRAINS: Terrain[] = [
  ...Array<Terrain>(4).fill('forest'),
  ...Array<Terrain>(4).fill('pasture'),
  ...Array<Terrain>(4).fill('fields'),
  ...Array<Terrain>(3).fill('hills'),
  ...Array<Terrain>(3).fill('mountains'),
  'desert',
];

export const BASE_NUMBERS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];

export const BASE_PORTS: (Resource | 'any')[] = ['any', 'any', 'any', 'any', 'wood', 'brick', 'sheep', 'wheat', 'ore'];

/** Écarts entre ports le long des 30 arêtes côtières du plateau de base. */
const PORT_GAPS = [3, 3, 4, 3, 3, 4, 3, 3, 4];

/** « small » : la petite île de la Partie éclair. */
export type BoardKind = 'random' | 'classic' | 'small';
export type BoardSize = 'base' | 'large';

/** Grande tablée (5-6 joueurs) : 30 cases en colonnes de 3-4-5-6-5-4-3. */
export const LARGE_TERRAINS: Terrain[] = [
  ...Array<Terrain>(6).fill('forest'),
  ...Array<Terrain>(6).fill('pasture'),
  ...Array<Terrain>(6).fill('fields'),
  ...Array<Terrain>(5).fill('hills'),
  ...Array<Terrain>(5).fill('mountains'),
  'desert',
  'desert',
];
export const LARGE_NUMBERS = [2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12];
export const LARGE_PORTS: (Resource | 'any')[] = ['any', 'any', 'any', 'any', 'any', 'wood', 'brick', 'sheep', 'sheep', 'wheat', 'ore'];

/** Petite île de la Partie éclair : 14 cases en colonnes de 2-3-4-3-2, sans 2 ni 12. */
export const SMALL_TERRAINS: Terrain[] = [
  ...Array<Terrain>(3).fill('forest'),
  ...Array<Terrain>(3).fill('pasture'),
  ...Array<Terrain>(3).fill('fields'),
  ...Array<Terrain>(2).fill('hills'),
  ...Array<Terrain>(2).fill('mountains'),
  'desert',
];
export const SMALL_NUMBERS = [3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 11];
export const SMALL_PORTS: (Resource | 'any')[] = ['any', 'any', 'wood', 'brick', 'sheep', 'wheat', 'ore'];

/** Île en colonnes, la plus haute (`tall` cases) au milieu. */
function columnCoords(tall: number, reach: number): [number, number][] {
  const out: [number, number][] = [];
  for (let q = -reach; q <= reach; q++) {
    const count = tall - Math.abs(q);
    const rMin = -(count + q) / 2;
    for (let r = rMin; r < rMin + count; r++) out.push([q, r]);
  }
  return out;
}

/** Cases dans l'ordre d'une spirale : couronne extérieure, puis intérieure, puis centre. */
export function spiralCoords(radius: number): [number, number][] {
  const out: [number, number][] = [];
  for (let k = radius; k >= 1; k--) {
    let q = AXIAL_DIRS[4][0] * k;
    let r = AXIAL_DIRS[4][1] * k;
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < k; j++) {
        out.push([q, r]);
        q += AXIAL_DIRS[i][0];
        r += AXIAL_DIRS[i][1];
      }
  }
  out.push([0, 0]);
  return out;
}

/** Disposition fixe et équilibrée, désert au centre (ordre de la spirale). */
const CLASSIC_TERRAINS: Terrain[] = [
  'mountains', 'pasture', 'forest', 'fields', 'hills', 'pasture', 'fields', 'forest', 'mountains', 'pasture', 'hills', 'fields',
  'forest', 'hills', 'pasture', 'mountains', 'fields', 'forest',
  'desert',
];
/** Jetons posés le long de la spirale, en sautant le désert. */
export const SPIRAL_NUMBERS = [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11];
const CLASSIC_PORTS: (Resource | 'any')[] = ['any', 'sheep', 'any', 'any', 'brick', 'wood', 'any', 'wheat', 'ore'];

export function generateBoard(rng: Rng, kind: BoardKind = 'random', size: BoardSize = 'base'): Board {
  const radius = 2;
  const large = size === 'large';
  if (large) kind = 'random'; // pas de disposition fixe pour la Grande tablée
  const small = kind === 'small';
  const coords: [number, number][] = [];
  if (large) coords.push(...columnCoords(6, 3));
  else if (small) coords.push(...columnCoords(4, 2));
  else
    for (let q = -radius; q <= radius; q++)
      for (let r = -radius; r <= radius; r++) if (Math.abs(q + r) <= radius) coords.push([q, r]);

  let terrainAt: (q: number, r: number, i: number) => Terrain;
  const spiral = spiralCoords(radius);
  const spiralIndex = (q: number, r: number) => spiral.findIndex(([a, b]) => a === q && b === r);
  if (kind === 'classic') {
    terrainAt = (q, r) => CLASSIC_TERRAINS[spiralIndex(q, r)];
  } else {
    const terrains = rng.shuffle([...(large ? LARGE_TERRAINS : small ? SMALL_TERRAINS : BASE_TERRAINS)]);
    terrainAt = (_q, _r, i) => terrains[i];
  }
  // Ces plateaux ne sont pas centrés sur une case : on les recentre.
  const offY = large || small ? SQ3 / 2 : 0;
  const tiles: Tile[] = coords.map(([q, r], id) => {
    const c = hexCenter(q, r);
    return { id, q, r, x: c.x, y: c.y + offY, terrain: terrainAt(q, r, id), number: null, vertices: [], edges: [] };
  });

  const { vertices, edges } = buildGraph(tiles);

  if (kind === 'classic') {
    let n = 0;
    for (const [q, r] of spiral) {
      const t = tiles.find((x) => x.q === q && x.r === r)!;
      if (t.terrain !== 'desert') t.number = SPIRAL_NUMBERS[n++];
    }
  } else placeNumbers(tiles, rng, large ? LARGE_NUMBERS : small ? SMALL_NUMBERS : BASE_NUMBERS);

  // Ports : arêtes côtières triées par angle autour du centre.
  const coastal = edges
    .filter((e) => e.tiles.length === 1)
    .map((e) => {
      const va = vertices[e.a];
      const vb = vertices[e.b];
      const mx = (va.x + vb.x) / 2;
      const my = (va.y + vb.y) / 2;
      return { e, mx, my, ang: Math.atan2(my, mx) };
    })
    .sort((a, b) => a.ang - b.ang);

  const kinds = kind === 'classic' ? [...CLASSIC_PORTS] : rng.shuffle([...(large ? LARGE_PORTS : small ? SMALL_PORTS : BASE_PORTS)]);
  const ports: Port[] = [];
  const start = kind === 'classic' ? 1 : rng.int(coastal.length);
  // Plateau de base : écarts 3-3-4 ; les autres : ports répartis régulièrement.
  const offsets: number[] = [];
  if (large || small) for (let i = 0; i < kinds.length; i++) offsets.push(Math.round((i * coastal.length) / kinds.length));
  else PORT_GAPS.reduce((acc, gap) => (offsets.push(acc), acc + gap), 0);
  offsets.forEach((off, i) => {
    const c = coastal[(start + off) % coastal.length];
    const tile = tiles[c.e.tiles[0]];
    const dx = c.mx - tile.x;
    const dy = c.my - tile.y;
    const len = Math.hypot(dx, dy);
    const port: Port = {
      id: i,
      kind: kinds[i],
      edge: c.e.id,
      x: c.mx + (dx / len) * 0.55,
      y: c.my + (dy / len) * 0.55,
      angle: Math.atan2(dy, dx),
    };
    ports.push(port);
    vertices[c.e.a].port = i;
    vertices[c.e.b].port = i;
  });

  return { tiles, vertices, edges, ports };
}

/** Sommets et arêtes, dédoublonnés par position ; complète `tiles[].vertices/edges`. */
export function buildGraph(tiles: Tile[]): { vertices: Vertex[]; edges: Edge[] } {
  const vertices: Vertex[] = [];
  const vKey = new Map<string, number>();
  const edges: Edge[] = [];
  const eKey = new Map<string, number>();
  const key = (x: number, y: number) => `${Math.round(x * 1000)}:${Math.round(y * 1000)}`;

  for (const t of tiles) {
    for (let i = 0; i < 6; i++) {
      const p = hexCorner(t.x, t.y, i);
      const k = key(p.x, p.y);
      let id = vKey.get(k);
      if (id === undefined) {
        id = vertices.length;
        vKey.set(k, id);
        vertices.push({ id, x: p.x, y: p.y, tiles: [], edges: [], neighbors: [], port: null });
      }
      vertices[id].tiles.push(t.id);
      t.vertices.push(id);
    }
    for (let i = 0; i < 6; i++) {
      const a = t.vertices[i];
      const b = t.vertices[(i + 1) % 6];
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      let id = eKey.get(k);
      if (id === undefined) {
        id = edges.length;
        eKey.set(k, id);
        edges.push({ id, a: Math.min(a, b), b: Math.max(a, b), tiles: [] });
        vertices[a].edges.push(id);
        vertices[b].edges.push(id);
        vertices[a].neighbors.push(b);
        vertices[b].neighbors.push(a);
      }
      edges[id].tiles.push(t.id);
      t.edges.push(id);
    }
  }

  return { vertices, edges };
}

export function tilesAdjacent(a: Tile, b: Tile): boolean {
  return AXIAL_DIRS.some(([dq, dr]) => a.q + dq === b.q && a.r + dr === b.r);
}

/** Jetons numérotés : jamais deux 6/8 côte à côte, ni deux numéros identiques voisins. */
export function placeNumbers(tiles: Tile[], rng: Rng, numbers: number[]) {
  const land = tiles.filter((t) => t.terrain !== 'desert' && t.terrain !== 'sea');
  for (let attempt = 0; attempt < 4000; attempt++) {
    const nums = rng.shuffle([...numbers]);
    land.forEach((t, i) => (t.number = nums[i]));
    const strict = attempt < 2500;
    let ok = true;
    for (const a of land) {
      for (const b of land) {
        if (a.id >= b.id || !tilesAdjacent(a, b)) continue;
        const hotA = a.number === 6 || a.number === 8;
        const hotB = b.number === 6 || b.number === 8;
        if ((hotA && hotB) || (strict && a.number === b.number)) ok = false;
      }
    }
    if (ok) return;
  }
}
