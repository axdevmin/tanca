// Extension Archipel : règles de l'extension maritime officielle (navires,
// corsaire, rivières d'or, bonus de nouvelle île, terres inconnues), sur des
// cartes propres à Tanca.
//
// Les cartes sont dessinées en coordonnées « odd-q » : une ligne de texte par
// rangée, un caractère par colonne, les colonnes impaires décalées d'une
// demi-case vers le bas.
//   .  mer            ~  mer, départ du corsaire
//   M  terre de départ, tirée dans la réserve M
//   D  cratère de départ (la brume y commence)
//   I  terre d'île, tirée dans la réserve I
//   G  rivière d'or sur une île
//   A  terre de départ tirée dans la réserve A (îles toutes habitables)
//   S  source chaude (Hanami)
//   V  bourg (Grande traversée)
//   ?  case sous le brouillard, tirée dans la réserve « ? »

import { buildGraph, hexCenter, placeNumbers, Rng, SQ3 } from './board';
import type { Board, Port, Resource, ScenarioId, Terrain, Tile } from './types';

export interface Scenario {
  id: ScenarioId;
  name: string;
  summary: string;
  /** Points pour gagner, comme dans le scénario officiel équivalent. */
  vp: number;
  maxPlayers: number;
  rows: string[];
  pools: Partial<Record<'M' | 'I' | 'A' | '?', Terrain[]>>;
  numbers: number[];
  ports: number;
  islandBonus: number;
  discoveryBonus: boolean;
}

const T = (counts: Partial<Record<Terrain, number>>): Terrain[] =>
  Object.entries(counts).flatMap(([t, n]) => Array<Terrain>(n!).fill(t as Terrain));

export const SCENARIOS: Record<ScenarioId, Scenario> = {
  shores: {
    id: 'shores',
    name: 'Nouvelles rives',
    summary: 'Une grande île de départ, et des îles à conquérir par la mer : 2 points pour chaque nouvelle île.',
    vp: 14,
    maxPlayers: 4,
    rows: [
      '..........',
      '.MMM...II.',
      '.MMMM.....',
      '.MMDM~.GI.',
      '.MMMM.....',
      '.MMM..II..',
      '..........',
    ],
    pools: {
      M: T({ forest: 4, pasture: 4, fields: 3, hills: 3, mountains: 3 }),
      I: T({ forest: 1, pasture: 1, fields: 1, hills: 1, mountains: 1 }),
    },
    numbers: [2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 10, 11, 11, 11, 12],
    ports: 9,
    islandBonus: 2,
    discoveryBonus: false,
  },
  fourIslands: {
    id: 'fourIslands',
    name: 'Quatre îles',
    summary: 'Quatre îles, on s’installe où l’on veut : 2 points pour chaque île où l’on ne s’est pas installé au départ.',
    vp: 13,
    maxPlayers: 4,
    rows: [
      '..........',
      '.AA...AAA.',
      '.AAA..AA..',
      '.....~....',
      '..AA...AA.',
      '.AAA..AAA.',
      '..........',
    ],
    pools: { A: T({ forest: 4, pasture: 4, fields: 3, hills: 3, mountains: 3, gold: 2, desert: 1 }) },
    numbers: [2, 3, 3, 4, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
    ports: 8,
    islandBonus: 2,
    discoveryBonus: false,
  },
  unknown: {
    id: 'unknown',
    name: 'Terres inconnues',
    summary: 'L’est est couvert de brouillard : chaque terre découverte rapporte sa ressource.',
    vp: 12,
    maxPlayers: 4,
    rows: [
      '....~.....',
      '.MMM?????.',
      '.MMM.????.',
      '.MMDM????.',
      '.MMM.????.',
      '.MMM?????.',
      '..........',
    ],
    pools: {
      M: T({ forest: 3, pasture: 3, fields: 3, hills: 3, mountains: 3 }),
      '?': T({ forest: 2, pasture: 2, fields: 2, hills: 2, mountains: 2, gold: 2, sea: 10 }),
    },
    numbers: [2, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12],
    ports: 6,
    islandBonus: 0,
    discoveryBonus: true,
  },
  // Règles dans hanami.ts.
  hanami: {
    id: 'hanami',
    name: 'Hanami',
    summary: 'Un archipel en fleurs, une ligne de train construite à plusieurs, et un volcan qui se réveille.',
    vp: 12,
    maxPlayers: 4,
    rows: [
      '.......',
      '....MM.',
      '...MMS.',
      '.......',
      '...MMM.',
      '..MMMM.',
      '..MDM..',
      '.MMMM..',
      '.......',
      '.SMM...',
      '.MM....',
      '.......',
    ],
    pools: { M: T({ forest: 5, pasture: 4, fields: 5, hills: 3, mountains: 4 }) },
    numbers: [2, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 10, 11, 11, 12],
    ports: 7,
    islandBonus: 0,
    discoveryBonus: false,
  },
  // Règles dans energies.ts : une île autour d'une baie, donc beaucoup de côtes.
  energies: {
    id: 'energies',
    name: 'Énergies',
    summary: 'Charbon bon marché ou vent et soleil plus chers : si la pollution déborde, la mer prend la côte.',
    vp: 10,
    maxPlayers: 4,
    rows: [
      '.......',
      '..MMM..',
      '.MMMMM.',
      '.MMMMM.',
      '.MMDMM.',
      '.MM.MM.',
      '.......',
    ],
    pools: { M: T({ forest: 4, pasture: 4, fields: 5, hills: 4, mountains: 4 }) },
    numbers: [2, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 8, 8, 9, 9, 9, 10, 10, 11, 11, 12],
    ports: 8,
    islandBonus: 0,
    discoveryBonus: false,
  },
  // Règles dans crossing.ts : on part de l'ouest, l'est se découvre en avançant.
  crossing: {
    id: 'crossing',
    name: 'Grande traversée',
    summary: 'Une longue terre à découvrir d’ouest en est : trace la route et livre les bourgs avec ton convoi.',
    vp: 14,
    maxPlayers: 4,
    rows: [
      '...........',
      '.MMM?.V?.?.',
      '.MMMV??.?V.',
      '.MDM??V???.',
      '.MMM?V?.V?.',
      '..MM.??.??.',
      '...........',
    ],
    pools: { M: T({ forest: 3, pasture: 3, fields: 3, hills: 2, mountains: 2 }), '?': T({ forest: 4, pasture: 3, fields: 4, hills: 3, mountains: 4 }) },
    numbers: [2, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 8, 8, 8, 8, 9, 9, 9, 9, 10, 10, 10, 10, 11, 11, 11, 12],
    ports: 4,
    islandBonus: 0,
    discoveryBonus: true,
  },
  // Carte et règles dans space.ts.
  stars: {
    id: 'stars',
    name: 'Constellations',
    summary: 'Pas de routes : tes vaisseaux voyagent entre les étoiles, dévoilent des systèmes cachés et y fondent des bases.',
    vp: 12,
    maxPlayers: 4,
    rows: [],
    pools: {},
    numbers: [],
    ports: 0,
    islandBonus: 0,
    discoveryBonus: false,
  },
};

/** Modes propres à Tanca, à part de l'Archipel : ni navires ni corsaire. */
export const ownWorld = (id: ScenarioId | '' | null | undefined): id is 'stars' | 'hanami' | 'energies' | 'crossing' => id === 'stars' || id === 'hanami' || id === 'energies' || id === 'crossing';

export const isLand = (t: Tile) => !t.hidden && t.terrain !== 'sea' && t.terrain !== 'fog';
export const isSea = (t: Tile) => !t.hidden && t.terrain === 'sea';

export function generateScenarioBoard(rng: Rng, id: ScenarioId): { board: Board; robber: number; pirate: number | null } {
  const sc = SCENARIOS[id];
  const pools: Record<string, Terrain[]> = {};
  for (const [k, list] of Object.entries(sc.pools)) pools[k] = rng.shuffle([...list!]);

  const tiles: Tile[] = [];
  let pirateTile: number | null = null;
  let robberTile = -1;
  sc.rows.forEach((row, r0) => {
    [...row].forEach((ch, col) => {
      if (ch === ' ') return;
      const q = col;
      const r = r0 - (col - (col & 1)) / 2;
      const c = hexCenter(q, r);
      let terrain: Terrain;
      let start = false;
      let hidden = false;
      switch (ch) {
        case '.':
        case '~':
          terrain = 'sea';
          break;
        case 'D':
          terrain = 'desert';
          start = true;
          break;
        case 'S':
          terrain = 'desert';
          start = true;
          break;
        case 'V':
          terrain = 'desert';
          break;
        case 'G':
          terrain = 'gold';
          break;
        case 'M':
        case 'A':
          terrain = pools[ch].pop()!;
          start = true;
          break;
        case 'I':
          terrain = pools.I.pop()!;
          break;
        case '?':
          terrain = pools['?'].pop()!;
          hidden = true;
          break;
        default:
          throw new Error(`Carte ${id} : caractère inconnu « ${ch} ».`);
      }
      const id2 = tiles.length;
      if (ch === '~') pirateTile = id2;
      if (terrain === 'desert' && ch === 'D' && robberTile < 0) robberTile = id2;
      tiles.push({ id: id2, q, r, x: c.x, y: c.y, terrain, number: null, vertices: [], edges: [], hidden, start, island: null, ...(ch === 'V' ? { town: { name: '', wants: 'wood' as const } } : ch === 'S' ? { spring: true } : ch === 'D' && id === 'hanami' ? { volcano: true } : {}) });
    });
  });

  // On centre la carte sur les terres.
  const land = tiles.filter((t) => t.terrain !== 'sea');
  const cx = (Math.min(...land.map((t) => t.x)) + Math.max(...land.map((t) => t.x))) / 2;
  const cy = (Math.min(...land.map((t) => t.y)) + Math.max(...land.map((t) => t.y))) / 2;
  for (const t of tiles) {
    t.x -= cx;
    t.y -= cy;
  }

  const { vertices, edges } = buildGraph(tiles);
  placeNumbers(tiles, rng, sc.numbers);

  // Îles : terres voisines, brouillard compris (le numéro reste secret côté client).
  const adj = (a: Tile, b: Tile) => Math.hypot(a.x - b.x, a.y - b.y) < SQ3 + 0.01;
  let next = 0;
  for (const t of tiles) {
    if (t.terrain === 'sea' || t.island !== null) continue;
    const stack = [t];
    t.island = next;
    while (stack.length) {
      const cur = stack.pop()!;
      for (const o of tiles)
        if (o.terrain !== 'sea' && o.island === null && adj(cur, o)) {
          o.island = next;
          stack.push(o);
        }
    }
    next++;
  }

  // Ports : sur les côtes des terres de départ, répartis autour de leur centre.
  const startTiles = tiles.filter((t) => t.start);
  const sx = startTiles.reduce((n, t) => n + t.x, 0) / startTiles.length;
  const sy = startTiles.reduce((n, t) => n + t.y, 0) / startTiles.length;
  const coastal = edges
    .filter((e) => e.tiles.some((i) => tiles[i].start) && e.tiles.some((i) => tiles[i].terrain === 'sea' && !tiles[i].hidden))
    // Hanami : les détroits restent libres pour les viaducs.
    .filter((e) => id !== 'hanami' || e.tiles.every((i) => tiles[i].terrain !== 'sea' || new Set(tiles.filter((t) => t.island !== null && adj(t, tiles[i])).map((t) => t.island)).size < 2))
    .map((e) => {
      const va = vertices[e.a];
      const vb = vertices[e.b];
      const mx = (va.x + vb.x) / 2;
      const my = (va.y + vb.y) / 2;
      return { e, mx, my, ang: Math.atan2(my - sy, mx - sx) };
    })
    .sort((a, b) => a.ang - b.ang);
  const kinds: (Resource | 'any')[] = rng.shuffle(
    (['wood', 'brick', 'sheep', 'wheat', 'ore', 'any', 'any', 'any', 'any', 'any'] as (Resource | 'any')[]).slice(0, Math.max(5, sc.ports)),
  );
  while (kinds.length < sc.ports) kinds.push('any');
  const ports: Port[] = [];
  const used = new Set<number>();
  const startAt = rng.int(coastal.length);
  for (let i = 0; i < sc.ports; i++) {
    let k = Math.round((i * coastal.length) / sc.ports);
    // Deux ports ne partagent jamais un sommet.
    for (let tries = 0; tries < coastal.length; tries++, k++) {
      const c = coastal[(startAt + k) % coastal.length];
      if (used.has(c.e.a) || used.has(c.e.b)) continue;
      const tile = tiles[c.e.tiles.find((x) => tiles[x].start)!];
      const dx = c.mx - tile.x;
      const dy = c.my - tile.y;
      const len = Math.hypot(dx, dy);
      const id2 = ports.length;
      ports.push({ id: id2, kind: kinds[i], edge: c.e.id, x: c.mx + (dx / len) * 0.55, y: c.my + (dy / len) * 0.55, angle: Math.atan2(dy, dx) });
      vertices[c.e.a].port = id2;
      vertices[c.e.b].port = id2;
      used.add(c.e.a);
      used.add(c.e.b);
      break;
    }
  }

  if (robberTile < 0) robberTile = tiles.find((t) => t.terrain === 'desert')?.id ?? tiles.find((t) => t.terrain !== 'sea' && !t.hidden)!.id;
  return { board: { tiles, vertices, edges, ports, zoned: true }, robber: robberTile, pirate: pirateTile };
}

/** Nom complet, tel qu'on le montre au joueur. */
export const scenarioName = (id: ScenarioId) => (ownWorld(id) ? SCENARIOS[id].name : `Archipel : ${SCENARIOS[id].name}`);
