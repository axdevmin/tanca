import { describe, expect, it } from 'vitest';
import { applyAction, autoPlay, createGame, publicPoints, validRoads, validSettlements, viewFor, waitingOn } from '../src/shared/engine';
import { handLimit, knightMoves, knightSpots } from '../src/shared/ck';
import { Rng } from '../src/shared/board';
import { botMove } from '../src/shared/bots';
import { TRACKS, type Action, type CkRequest, type GameState, type ProgressCard } from '../src/shared/types';

const T0 = 1_700_000_000_000;
const players = ['Axel', 'Léa', 'Marc'].map((name, seat) => ({ seat, name, color: '#fff' }));

/** Partie mise en place, au tour du joueur 0, dés lancés, avec une main confortable. */
function ready(seed = 7): GameState {
  let s = createGame(players, seed, T0, { ck: true, vpToWin: 13 });
  while (s.phase === 'setup') {
    const p = s.current;
    s = applyAction(s, p, { type: 'placeSettlement', vertex: validSettlements(s, p)[0] }, T0).state;
    s = applyAction(s, p, { type: 'placeRoad', edge: validRoads(s, p)[0] }, T0).state;
  }
  s.rolled = true;
  s.turnNumber = 5;
  s.players[0].resources = { wood: 5, brick: 5, sheep: 5, wheat: 5, ore: 5, paper: 5, cloth: 5, coin: 5 };
  return s;
}
const act = (s: GameState, p: number, a: Action) => applyAction(s, p, a, T0).state;
const cityOf = (s: GameState, p: number) => Number(Object.entries(s.buildings).find(([, b]) => b.owner === p && b.kind === 'city')![0]);
const give = (s: GameState, p: number, ...cards: ProgressCard[]) => s.ck!.progress[p].push(...cards);

/** Rejoue des graines jusqu'à obtenir l'événement voulu au lancer. */
function rollUntil(s: GameState, ok: (r: GameState) => boolean): GameState {
  for (let i = 1; i < 500; i++) {
    const r = act({ ...structuredClone(s), rng: i * 7919, rolled: false }, s.current, { type: 'roll' });
    if (ok(r)) return r;
  }
  throw new Error('événement introuvable');
}

describe('Cités et Remparts', () => {
  it('donne une ville à la mise en place, sans cartes développement', () => {
    const s = ready();
    for (let p = 0; p < 3; p++) expect(publicPoints(s, p)).toBe(3);
    expect(() => act(s, 0, { type: 'buyDev' })).toThrow();
    expect(TRACKS.reduce((n, t) => n + s.ck!.decks[t].length, 0)).toBe(54);
  });

  it('recrute, active, puis n’agit qu’au tour suivant', () => {
    let s = ready();
    const v = knightSpots(s, 0)[0];
    s = act(s, 0, { type: 'recruitKnight', vertex: v });
    s = act(s, 0, { type: 'activateKnight', vertex: v });
    s.roads[validRoads(s, 0)[0]] = 0;
    const to = knightMoves(s, v).move[0];
    expect(() => act(s, 0, { type: 'moveKnight', from: v, to })).toThrow(/activé ce tour/);
    s.turnNumber++;
    s = act(s, 0, { type: 'moveKnight', from: v, to });
    expect(s.ck!.knights[to]).toMatchObject({ owner: 0, active: false });
    expect(s.ck!.knights[v]).toBeUndefined();
  });

  it('exige la forteresse pour un chevalier de niveau 3', () => {
    let s = ready();
    const v = knightSpots(s, 0)[0];
    s.ck!.knights[v] = { owner: 0, level: 2, active: false, activatedOn: -1, promotedOn: -1 };
    expect(() => act(s, 0, { type: 'promoteKnight', vertex: v })).toThrow(/forteresse/);
    s.ck!.levels[0].politics = 3;
    s = act(s, 0, { type: 'promoteKnight', vertex: v });
    expect(s.ck!.knights[v].level).toBe(3);
    expect(() => act(s, 0, { type: 'promoteKnight', vertex: v })).toThrow();
  });

  it('un rempart relève la limite de main de 2', () => {
    const s = act(ready(), 0, { type: 'buildWall', vertex: cityOf(ready(), 0) });
    expect(handLimit(s, 0)).toBe(9);
    expect(handLimit(s, 1)).toBe(7);
  });

  it('fonde une métropole au niveau 4, laisse choisir la ville, et se la fait prendre au niveau 5', () => {
    let s = ready();
    const colony = Number(Object.entries(s.buildings).find(([, b]) => b.owner === 0 && b.kind === 'settlement')![0]);
    s.buildings[colony].kind = 'city';
    s.ck!.levels[0].science = 3;
    const before = publicPoints(s, 0);
    s = act(s, 0, { type: 'improve', track: 'science' });
    expect(s.players[0].resources.paper).toBe(1);
    expect(s.pending?.kind).toBe('respond');
    s = act(s, 0, { type: 'respond', option: colony });
    expect(s.ck!.metropolis.science).toBe(colony);
    expect(s.pending).toBeNull();
    expect(publicPoints(s, 0)).toBe(before + 2);
    s.current = 1;
    s.ck!.levels[1].science = 4;
    s.players[1].resources.paper = 5;
    s = act(s, 1, { type: 'improve', track: 'science' });
    expect(s.ck!.metropolis.science).toBe(cityOf(s, 1));
    expect(publicPoints(s, 0)).toBe(before);
  });

  it('les barbares pillent le moins bon défenseur, épargnent les métropoles et réveillent la brume', () => {
    const s = ready();
    s.ck!.barbarian = 6;
    s.ck!.metropolis.trade = cityOf(s, 2);
    s.ck!.knights[knightSpots(s, 0)[0]] = { owner: 0, level: 1, active: true, activatedOn: 1, promotedOn: -1 };
    const r = rollUntil(s, (x) => x.ck!.event === 'barbarian');
    expect(Object.values(r.buildings).filter((b) => b.kind === 'city').map((b) => b.owner).sort()).toEqual([0, 2]);
    expect(r.ck).toMatchObject({ barbarian: 0, attacks: 1 });
    expect(Object.values(r.ck!.knights).every((k) => !k.active)).toBe(true);
  });

  it('repoussés, les barbares valent un point au meilleur défenseur', () => {
    const s = ready();
    s.ck!.barbarian = 6;
    s.ck!.knights[knightSpots(s, 0)[0]] = { owner: 0, level: 3, active: true, activatedOn: 1, promotedOn: -1 };
    const r = rollUntil(s, (x) => x.ck!.event === 'barbarian');
    expect(r.ck!.defender[0]).toBe(1);
    expect(publicPoints(r, 0)).toBe(4);
  });

  it('la brume ne bouge pas sur un 7 avant la première attaque', () => {
    const s = ready();
    s.players[0].resources = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
    const seven = (x: GameState) => x.dice![0] + x.dice![1] === 7 && x.ck!.event !== 'barbarian';
    expect(rollUntil(s, seven).pending).toBeNull();
    s.ck!.attacks = 1;
    expect(rollUntil(s, seven).pending?.kind).toBe('robber');
  });

  it('l’alchimiste choisit les dés, avant le lancer seulement', () => {
    const s = ready();
    give(s, 0, 'alchemist');
    expect(() => act(s, 0, { type: 'playProgress', card: 'alchemist', dice: [2, 6] })).toThrow();
    const r = act({ ...s, rolled: false }, 0, { type: 'playProgress', card: 'alchemist', dice: [2, 6] });
    expect(r.dice).toEqual([2, 6]);
  });

  it('le mariage fait répondre les plus riches hors tour, sans montrer leur demande aux autres', () => {
    let s = ready();
    give(s, 0, 'wedding');
    s.ck!.defender[1] = 2;
    s.players[1].resources = { wood: 1, brick: 0, sheep: 0, wheat: 0, ore: 2, cloth: 1 };
    s = act(s, 0, { type: 'playProgress', card: 'wedding' });
    expect(waitingOn(s)).toEqual([1]);
    const seen = (me: number) => (viewFor(s, me).pending as { requests: Record<number, { kinds: string[] }> }).requests[1].kinds.length;
    expect(seen(0)).toBe(0);
    expect(seen(1)).toBeGreaterThan(0);
    expect(() => act(s, 1, { type: 'respond', cards: { ore: 1 } })).toThrow();
    s = act(s, 1, { type: 'respond', cards: { ore: 1, cloth: 1 } });
    expect(s.players[0].resources).toMatchObject({ ore: 6, cloth: 6 });
    expect(s.pending).toBeNull();
  });

  it('un adversaire absent ne fait pas perdre son tour au joueur actif', () => {
    let s = ready();
    give(s, 0, 'wedding');
    s.ck!.defender[1] = 2;
    s.players[1].resources.ore = 3;
    s = act(s, 0, { type: 'playProgress', card: 'wedding' });
    const r = autoPlay(s, T0 + 1000).state;
    expect(r.pending).toBeNull();
    expect(r.current).toBe(0);
    expect(r.deadline).toBe(T0 + 1000 + r.config.turnMs);
  });

  it('cache les cartes progrès des autres et montre la main visée par l’espion', () => {
    let s = ready();
    give(s, 0, 'spy');
    give(s, 1, 'warlord', 'crane');
    expect(viewFor(s, 0).players[1]).toMatchObject({ progress: null, progressCount: 2 });
    s = act(s, 0, { type: 'playProgress', card: 'spy', player: 1 });
    expect(viewFor(s, 0).ck!.reveal?.progress).toEqual(['warlord', 'crane']);
    expect(viewFor(s, 2).ck!.reveal).toBeUndefined();
    s = act(s, 0, { type: 'pickFrom', progress: 1 });
    expect(s.ck!.progress[0]).toEqual(['crane']);
  });

  /** Barbares sur le point d'attaquer, repoussés à égalité par les joueurs 0 et 1. */
  function tied(cards: ProgressCard[]): GameState {
    const s = ready();
    s.ck!.barbarian = 6;
    for (const p of [0, 1]) s.ck!.knights[knightSpots(s, p)[0]] = { owner: p, level: 3, active: true, activatedOn: 1, promotedOn: -1 };
    s.ck!.decks = { science: cards, trade: [], politics: [] };
    return rollUntil(s, (x) => x.ck!.event === 'barbarian');
  }

  it('à égalité de défense, ne demande rien quand il ne reste aucune carte progrès', () => {
    const r = tied([]);
    expect(r.ck).toMatchObject({ barbarian: 0, attacks: 1, defender: {} });
    expect(r.pending?.kind).not.toBe('respond');
  });

  it('à égalité de défense, la dernière carte prise ne laisse pas de choix vide aux autres', () => {
    let s = tied(['crane']);
    expect(waitingOn(s)).toEqual([0, 1]);
    s = act(s, 1, { type: 'respond', option: TRACKS.indexOf('science') });
    expect(s.ck!.progress[1]).toEqual(['crane']);
    expect(s.pending?.kind).not.toBe('respond');
  });

  it('une partie enregistrée avec un choix vide repart, avec un bot comme avec un absent', () => {
    const s = ready();
    const request = (): CkRequest => ({ type: 'option', ctx: 'defender', reason: 'Égalité de défense', options: [] });
    s.pending = { kind: 'respond', requests: { 1: request(), 2: request() } };
    expect(autoPlay(s, T0 + 1000).state.pending).toBeNull();
    let b = s;
    for (const p of [1, 2]) b = act(b, p, botMove(b, p, 'medium', new Rng(1))!);
    expect(b.pending).toBeNull();
  });
});
