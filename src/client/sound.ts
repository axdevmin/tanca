// Sons de Tanca. Trois couches : la musique du lieu, la nature de la saison, et les bruitages des coups.
// Les enregistrements sont libres de droits (CREDITS.md) et préparés par `scripts/sons.mjs` ; ils ne se
// chargent que si le son est allumé. Les notes, et tout ce qui n'est pas encore chargé, sont fabriqués ici, à la volée.

import type { Season } from '../shared/seasons';
import type { GameEvent, GameView } from '../shared/types';
import { CLIPS, EFFECTS, type Clip } from './clips';
import type { ModeKey } from './modes';

export type Effect =
  | 'dice' | 'gain' | 'road' | 'settlement' | 'city' | 'ship' | 'wall' | 'knight' | 'card' | 'coins'
  | 'robber' | 'reveal' | 'horn' | 'drums' | 'lost' | 'offer' | 'turn' | 'win' | 'end' | 'fly' | 'chase' | 'upgrade' | 'rail' | 'train' | 'smoke' | 'eruption' | 'plant' | 'flood' | 'cart' | 'bell' | 'crate';

export interface Cue {
  effect: Effect;
  /** Attente en secondes : les sons suivent les animations du plateau. */
  at: number;
  /** Les coups des autres sont plus discrets que les siens. */
  level: number;
  /** Nombre de cartes gagnées. */
  n?: number;
}

/** Ce qu'on entend pour une série d'événements. */
export function cuesFor(events: GameEvent[], me: number | null, calm = false): Cue[] {
  const rolled = events.some((e) => e.type === 'roll');
  // Les dés se posent en 0,6 s, puis les cartes volent jusqu'à la main.
  const after = rolled && !calm ? 0.6 : 0;
  const out: Cue[] = [];
  for (const e of events) {
    const level = 'player' in e && e.player !== me ? 0.55 : 1;
    if (e.type === 'roll') out.push({ effect: 'dice', at: 0, level });
    else if (e.type === 'produce') {
      const n = me === null ? 0 : Object.values(e.gains[me] ?? {}).reduce((a, b) => a + (b ?? 0), 0);
      if (n) out.push({ effect: 'gain', at: after + (calm ? 0 : 0.6), level: 1, n });
    } else if (e.type === 'build') out.push({ effect: e.kind, at: 0.15, level });
    else if (e.type === 'fly' || e.type === 'chase' || e.type === 'upgrade') out.push({ effect: e.type, at: e.type === 'chase' ? 0.5 : 0, level });
    else if (e.type === 'track') out.push({ effect: 'rail', at: 0.1, level });
    else if (e.type === 'station') out.push({ effect: 'train', at: 0.45, level: 1 });
    else if (e.type === 'convoy') out.push({ effect: 'cart', at: 0, level });
    else if (e.type === 'load') out.push({ effect: 'crate', at: 0, level });
    else if (e.type === 'deliver') out.push({ effect: 'bell', at: 0.6, level: 1 });
    else if (e.type === 'toll') out.push({ effect: 'coins', at: 0.15, level });
    else if (e.type === 'east') out.push({ effect: 'drums', at: 0.9, level: 1 });
    else if (e.type === 'plant') out.push({ effect: 'plant', at: 0.1, level });
    else if (e.type === 'flood') out.push({ effect: 'flood', at: after + 0.3, level: 1 });
    else if (e.type === 'smog' && !events.some((x) => x.type === 'plant' || x.type === 'flood')) out.push({ effect: 'smoke', at: after, level: 0.8 });
    else if (e.type === 'volcano') out.push({ effect: e.ash ? 'eruption' : 'smoke', at: after, level: 1 });
    else if (e.type === 'reveal' && !out.some((c) => c.effect === 'reveal')) out.push({ effect: 'reveal', at: 0.3, level });
    else if (e.type === 'robber') out.push({ effect: 'robber', at: 0, level: e.victim === me ? 1 : level });
    else if (e.type === 'dev') out.push({ effect: 'card', at: 0, level });
    else if (e.type === 'trade') out.push({ effect: 'coins', at: 0, level: e.a === me || e.b === me ? 1 : 0.5 });
    else if (e.type === 'event' && e.event === 'barbarian') out.push({ effect: 'horn', at: after, level: 1 });
    else if (e.type === 'barbarians') out.push({ effect: e.won ? 'drums' : 'lost', at: after + 0.5, level: 1 });
    else if (e.type === 'win') out.push({ effect: e.player === me ? 'win' : 'end', at: 0.4, level: 1 });
  }
  return out;
}

/** Ce qui change sans événement : chevaliers, remparts et offres d'échange. */
export function changesFor(prev: GameView, next: GameView): Cue[] {
  const out: Cue[] = [];
  const cue = (effect: Effect, level: number) => out.push({ effect, at: 0.1, level });
  const moved = (f: (v: GameView) => unknown) => JSON.stringify(f(prev)) !== JSON.stringify(f(next));
  const level = next.current === next.me ? 1 : 0.5;
  if (next.ck && moved((v) => v.ck?.knights)) cue('knight', level);
  if (next.ck && next.ck.walls.length > (prev.ck?.walls.length ?? 0)) cue('wall', level);
  if (next.trade && next.trade.from !== next.me && moved((v) => v.trade && [v.trade.from, v.trade.give, v.trade.get])) cue('offer', 1);
  return out;
}

/** Bruitages d'un coup : les prises au choix, l'attente, le volume et la vitesse (plus lent : plus gros, plus grave). */
type Take = [clips: Clip[], at: number, level: number, rate?: number];
const SLIDES: Clip[] = ['slide1', 'slide2', 'slide3'];
const DICE: Clip[] = ['dice1', 'dice2', 'dice3'];
const COINS: Clip[] = ['coins1', 'coins2'];
const TAKES: Partial<Record<Effect, Take[]>> = {
  dice: [[DICE, 0, 0.75], [DICE, 0.3, 0.4]],
  road: [[['chop'], 0, 0.6], [['thud1'], 0.14, 0.7]],
  rail: [[['thud2'], 0, 0.7], [['hit'], 0.17, 0.8], [['latch'], 0.17, 0.25], [['hit'], 0.38, 0.8], [['latch'], 0.38, 0.2]],
  cart: [...Array.from({ length: 9 }, (_, i): Take => [[i % 2 ? 'hoof1' : 'hoof2'], i * 0.16 + (i % 2) * 0.03, i % 2 ? 0.35 : 0.5]), [['creak2'], 0.1, 0.35], [['creak1'], 0.85, 0.25]],
  crate: [[['thud1'], 0, 0.7], [['thud3'], 0.17, 0.6], [['leather'], 0.34, 0.7]],
  plant: [[['latch'], 0, 0.4], [['click'], 0.12, 0.5], [['hit'], 0.16, 0.7]],
  eruption: [[['boom'], 0, 0.9], [['crunch'], 0.05, 0.4, 0.55], [['boom'], 0.75, 0.6, 0.8]],
  fly: [[['thruster'], 0, 0.6]],
  upgrade: [[['latch'], 0, 0.4], [['click'], 0.09, 0.4]],
  wall: [[['thud2'], 0, 0.9, 0.62], [['thud3'], 0.2, 0.9, 0.55]],
  settlement: [[['chop'], 0, 0.6], [['thud1'], 0.16, 0.7], [['door'], 0.32, 0.6]],
  city: [[['chop'], 0, 0.6], [['thud3'], 0.14, 0.7], [['chop'], 0.28, 0.6, 0.9], [['door'], 0.42, 0.75, 0.85]],
  ship: [[['cloth'], 0, 0.9], [['creak1'], 0.12, 0.55], [['thud2'], 0.3, 0.4, 0.8]],
  knight: [[['blade'], 0, 0.8], [['click'], 0.14, 0.35]],
  card: [[SLIDES, 0, 0.6], [['place1', 'place2'], 0.2, 0.45]],
  coins: [[COINS, 0, 0.55]],
  reveal: [[['fan'], 0, 0.5]],
};

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Les instruments. Marche aussi bien en direct que pour un rendu hors ligne. */
export class Synth {
  readonly out: GainNode;
  private fx: GainNode;
  private bed: GainNode;
  /** Vagues et mouettes fabriquées. */
  private surf: GainNode;
  private room: ConvolverNode;
  private noise: AudioBuffer;
  private loops: AudioScheduledSourceNode[] = [];
  /** Prochaine mesure de musique à écrire. */
  private bar = 0;
  private nextBar = Infinity;
  private nextGull = 0;
  private place: ModeKey = 'base';
  /** Bruitages enregistrés, une fois chargés. */
  private bank: AudioBuffer | null = null;

  constructor(readonly ctx: BaseAudioContext) {
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -14;
    limit.ratio.value = 5;
    limit.connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.connect(limit);
    this.fx = this.gain(0.8, this.out);
    this.bed = this.gain(1, this.out);
    this.surf = this.gain(1, this.bed);

    // Bruit doux (rose) : la matière des vagues, des frottements et des chocs.
    const len = ctx.sampleRate * 7;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let a = 0, b = 0, c = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      a = 0.997 * a + 0.03 * w;
      b = 0.963 * b + 0.09 * w;
      c = 0.57 * c + 0.3 * w;
      d[i] = (a * 2 + b + c) * 0.6;
    }
    // Raccord de la boucle sans claquement.
    const seam = Math.floor(ctx.sampleRate * 0.25);
    for (let i = 0; i < seam; i++) d[i] = d[i] * (i / seam) + d[len - seam + i] * (1 - i / seam);
    // La fin rejoint le début, déjà fondu.
    this.loopEnd = 7 - 0.25;

    // Petite pièce en bois : une réverbération courte et sourde.
    const tail = Math.floor(ctx.sampleRate * 1.5);
    const ir = ctx.createBuffer(2, tail, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const r = ir.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < tail; i++) {
        low += 0.25 * ((Math.random() * 2 - 1) * (1 - i / tail) ** 3 - low);
        r[i] = low;
      }
    }
    this.room = ctx.createConvolver();
    this.room.buffer = ir;
    this.room.connect(this.gain(0.5, this.out));
  }
  private loopEnd: number;

  private gain(v: number, to: AudioNode) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    g.connect(to);
    return g;
  }

  /** Enveloppe : montée, puis extinction. */
  private env(t: number, peak: number, attack: number, decay: number, to: AudioNode) {
    const g = this.gain(0, to);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }

  private tone(type: OscillatorType, f: number, t: number, dur: number, to: AudioNode, glide?: number) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur * 0.8);
    o.connect(to);
    o.start(t);
    o.stop(t + dur);
  }

  private hiss(t: number, dur: number, type: BiquadFilterType, f: number, q: number, to: AudioNode, glide?: number) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.Q.value = q;
    b.frequency.setValueAtTime(f, t);
    if (glide) b.frequency.exponentialRampToValueAtTime(glide, t + dur);
    s.connect(b).connect(to);
    s.start(t, Math.random() * 4, dur + 0.05);
  }

  /** Lamelle de kalimba. */
  private pluck(midi: number, t: number, v: number, to: AudioNode, long = 1.3) {
    const f = hz(midi);
    const g = this.env(t, v, 0.004, long, to);
    g.connect(this.room);
    this.tone('sine', f, t, long + 0.1, g);
    this.tone('sine', f * 2.01, t, 0.5, this.env(t, v * 0.22, 0.003, 0.4, to));
    this.tone('sine', f * 5.4, t, 0.12, this.env(t, v * 0.12, 0.001, 0.08, to));
  }

  /** Morceau de bois posé ou frappé. */
  private wood(t: number, f: number, v: number, to: AudioNode, len = 0.11) {
    this.tone('sine', f * 1.35, t, len + 0.05, this.env(t, v, 0.001, len, to), f);
    this.tone('triangle', f * 2.7, t, 0.06, this.env(t, v * 0.35, 0.001, 0.04, to));
    this.hiss(t, 0.05, 'bandpass', f * 5, 1.2, this.env(t, v * 1.3, 0.001, 0.035, to));
  }

  /** Métal clair : pièces et armures. */
  private metal(t: number, f: number, v: number, to: AudioNode, len = 0.4) {
    for (const [k, a] of [[1, 1], [2.76, 0.5], [5.4, 0.25]]) this.tone('sine', f * k, t, len + 0.05, this.env(t, v * a, 0.001, len / Math.sqrt(k), to));
  }

  private drum(t: number, v: number, to: AudioNode) {
    this.tone('sine', 125, t, 0.5, this.env(t, v, 0.003, 0.42, to), 52);
    this.hiss(t, 0.09, 'lowpass', 700, 0.7, this.env(t, v * 0.7, 0.002, 0.07, to));
  }

  /** Les bruitages sont là : ils prennent la place du bois et du métal fabriqués. */
  equip(bank: AudioBuffer) {
    this.bank = bank;
  }

  private take([clips, at, level, rate = 1]: Take, t: number, to: AudioNode) {
    const [start, length] = CLIPS[clips[Math.floor(Math.random() * clips.length)]];
    const s = this.ctx.createBufferSource();
    s.buffer = this.bank;
    // Jamais deux fois tout à fait le même bruit.
    s.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    // Attaque à peine adoucie : certains bruits commencent d'un coup.
    const g = this.gain(0, to);
    g.gain.setValueAtTime(0, t + at);
    g.gain.linearRampToValueAtTime(level * 0.85, t + at + 0.004);
    s.connect(g);
    s.start(t + at, start, length);
  }

  play({ effect, at, level, n = 1 }: Cue, base = this.ctx.currentTime + 0.02) {
    const t = base + at;
    const to = this.gain(level, this.fx);
    // Une carte glisse vers la main pour chaque carte gagnée.
    const takes = effect === 'gain' ? Array.from({ length: Math.min(6, n) }, (_, i): Take => [SLIDES, i * 0.09, 0.4]) : TAKES[effect];
    const real = !!this.bank && !!takes;
    if (real) for (const k of takes) this.take(k, t, to);
    const notes = (list: number[], step: number, v: number, long?: number) => list.forEach((m, i) => this.pluck(m, t + i * step, v, to, long));
    switch (effect) {
      case 'dice':
        // Deux dés qui roulent sur la table, puis se posent.
        if (!real) for (const [d, f, v] of [[0, 620, 0.2], [0.07, 760, 0.16], [0.15, 560, 0.2], [0.21, 820, 0.14], [0.31, 640, 0.17], [0.42, 700, 0.12], [0.55, 480, 0.26], [0.61, 540, 0.2]]) this.wood(t + d, f * (0.95 + Math.random() * 0.1), v, to, 0.05);
        break;
      case 'gain':
        // Une note par carte, de plus en plus haut.
        notes([72, 76, 79, 84, 88, 91].slice(0, Math.min(6, n)), 0.09, real ? 0.11 : 0.2, 0.8);
        break;
      case 'road':
        if (real) break;
        this.wood(t, 210, 0.42, to);
        this.wood(t + 0.13, 250, 0.3, to);
        break;
      case 'rail':
        // Le rail se pose, puis deux coups de masse.
        if (real) break;
        this.wood(t, 170, 0.3, to, 0.14);
        for (const d of [0.16, 0.36]) this.metal(t + d, 1050 + d * 300, 0.13, to, 0.3);
        break;
      case 'train':
        // Le train entre en gare : roulement qui ralentit, deux notes de sifflet, carillon.
        for (const d of [0, 0.14, 0.32, 0.46, 0.7, 0.86]) this.wood(t + d, 150, 0.2, to, 0.05);
        for (const [d, l] of [[0.1, 0.16], [0.34, 0.5]]) for (const f of [740, 932]) this.tone('triangle', f, t + d, l + 0.2, this.env(t + d, 0.05, 0.03, l, to));
        [74, 79, 81, 86].forEach((m, i) => this.pluck(m, t + 1 + i * 0.13, 0.18, to, 1.6));
        break;
      case 'cart':
        // Sabots au pas et bois qui grince.
        if (real) break;
        for (let i = 0; i < 9; i++) this.wood(t + i * 0.16 + (i % 2) * 0.03, i % 2 ? 340 : 290, i % 2 ? 0.13 : 0.19, to, 0.04);
        this.hiss(t, 1.5, 'bandpass', 420, 2.2, this.env(t, 0.35, 0.3, 1.1, to), 620);
        break;
      case 'crate':
        if (!real) for (const d of [0, 0.15, 0.29]) this.wood(t + d, 150 + d * 160, 0.32, to, 0.1);
        break;
      case 'bell':
        // La cloche du bourg, puis trois notes claires.
        for (const d of [0, 0.42]) this.metal(t + d, 660, 0.2, to, 1.5);
        [74, 78, 81].forEach((m, i) => this.pluck(m, t + 0.7 + i * 0.1, 0.18, to, 1.5));
        break;
      case 'plant':
        // Deux coups de clé, puis la machine qui prend son élan.
        if (!real) for (const d of [0, 0.14]) this.metal(t + d, 620 + d * 900, 0.12, to, 0.22);
        this.tone('triangle', 98, t + 0.24, 1.1, this.env(t + 0.24, 0.12, 0.3, 0.75, to), 196);
        [71, 76, 83].forEach((m, i) => this.pluck(m, t + 0.55 + i * 0.09, 0.15, to, 1.3));
        break;
      case 'flood':
        // La mer enfle, puis se couche sur la côte.
        this.hiss(t, 2.4, 'lowpass', 260, 0.6, this.env(t, 0.85, 0.9, 1.4, to), 1100);
        this.hiss(t + 0.9, 1.6, 'bandpass', 1500, 0.6, this.env(t + 0.9, 0.5, 0.15, 1.3, to), 500);
        [57, 53, 50].forEach((m, i) => this.pluck(m, t + 0.2 + i * 0.4, 0.22, to, 2));
        break;
      case 'smoke':
        this.hiss(t, 1.2, 'lowpass', 180, 0.8, this.env(t, 0.8, 0.3, 0.8, to), 420);
        this.pluck(46, t + 0.1, 0.2, to, 1.6);
        break;
      case 'eruption':
        this.hiss(t, 2.6, 'lowpass', 240, 0.7, this.env(t, real ? 0.7 : 1.3, 0.12, 2.3, to), 90);
        this.tone('sine', 58, t, 2, this.env(t, real ? 0.25 : 0.4, 0.05, 1.8, to), 34);
        if (!real) for (const d of [0.05, 0.4, 0.62, 1.05]) this.drum(t + d, 0.32, to);
        break;
      case 'fly':
        // Poussée du réacteur, qui s'éloigne.
        if (!real) this.hiss(t, 1.3, 'lowpass', 420, 0.9, this.env(t, 0.8, 0.16, 1.05, to), 1500);
        this.tone('sine', 90, t, 1.2, this.env(t, 0.2, 0.12, 1, to), 210);
        break;
      case 'chase':
        this.tone('triangle', 1300, t, 0.3, this.env(t, 0.12, 0.004, 0.24, to), 300);
        this.tone('triangle', 1500, t + 0.18, 0.3, this.env(t + 0.18, 0.12, 0.004, 0.24, to), 320);
        [72, 76, 79, 84].forEach((m, i) => this.pluck(m, t + 0.5 + i * 0.07, 0.18, to));
        break;
      case 'upgrade':
        if (!real) this.metal(t, 900, 0.1, to, 0.25);
        [67, 74, 79].forEach((m, i) => this.pluck(m, t + 0.12 + i * 0.08, 0.18, to));
        break;
      case 'wall':
        if (real) break;
        this.wood(t, 120, 0.3, to, 0.16);
        this.wood(t + 0.17, 105, 0.34, to, 0.2);
        break;
      case 'settlement':
        if (!real) for (const d of [0, 0.15, 0.3]) this.wood(t + d, 300 + d * 260, 0.34, to);
        this.pluck(72, t + 0.46, 0.18, to);
        this.pluck(76, t + 0.46, 0.13, to);
        break;
      case 'city':
        if (!real) for (const d of [0, 0.13, 0.26, 0.39]) this.wood(t + d, 220 + d * 260, 0.36, to);
        [67, 72, 76, 79].forEach((m, i) => this.pluck(m, t + 0.54 + i * 0.06, 0.17, to, 1.7));
        break;
      case 'ship':
        if (real) break;
        this.hiss(t, 0.7, 'bandpass', 500, 0.8, this.env(t, 0.5, 0.12, 0.5, to), 1500);
        this.wood(t + 0.1, 170, 0.32, to, 0.16);
        break;
      case 'knight':
        if (real) break;
        this.metal(t, 1250, 0.13, to, 0.35);
        this.metal(t + 0.09, 1580, 0.1, to, 0.5);
        this.wood(t, 260, 0.2, to);
        break;
      case 'card':
        if (real) break;
        this.hiss(t, 0.2, 'bandpass', 1800, 0.9, this.env(t, 0.9, 0.05, 0.13, to), 4200);
        this.wood(t + 0.17, 420, 0.14, to, 0.04);
        break;
      case 'coins':
        if (!real) [2100, 2500, 2250, 2800].forEach((f, i) => this.metal(t + i * 0.075, f, 0.1, to, 0.22));
        break;
      case 'robber':
        // La brume se déplace : un souffle grave et deux notes sombres.
        this.hiss(t, 1.3, 'bandpass', 260, 1.4, this.env(t, 0.9, 0.35, 0.9, to), 620);
        this.pluck(56, t + 0.1, 0.24, to, 1.4);
        this.pluck(55, t + 0.42, 0.22, to, 1.8);
        break;
      case 'reveal':
        notes([67, 71, 74, 79, 83], 0.07, 0.13, 1.2);
        break;
      case 'horn': {
        // Corne au loin : le navire barbare avance.
        const low = this.ctx.createBiquadFilter();
        low.type = 'lowpass';
        low.frequency.value = 520;
        const far = this.env(t, 0.13, 0.18, 1.1, to);
        low.connect(far);
        far.connect(this.room);
        this.tone('sawtooth', hz(45), t, 1.4, low);
        this.tone('sawtooth', hz(52), t, 1.4, low);
        break;
      }
      case 'drums':
        for (const d of [0, 0.22, 0.44, 0.55, 0.66]) this.drum(t + d, 0.36, to);
        [67, 72, 76, 79].forEach((m, i) => this.pluck(m, t + 0.95 + i * 0.09, 0.2, to, 1.6));
        break;
      case 'lost':
        for (const d of [0, 0.3, 0.6]) this.drum(t + d, 0.4, to);
        notes([64, 60, 57], 0.24, 0.2, 1.6);
        break;
      case 'offer':
        notes([76, 81], 0.12, 0.17, 0.9);
        break;
      case 'turn':
        notes([72, 79, 84], 0.14, 0.24, 1.6);
        break;
      case 'win':
        notes([60, 64, 67, 72, 76, 79, 84], 0.12, 0.19, 2);
        [72, 76, 79, 84].forEach((m) => this.pluck(m, t + 1.05, 0.12, to, 2.6));
        break;
      case 'end':
        notes([72, 69, 67, 64, 60], 0.2, 0.2, 2);
        break;
    }
  }

  /** Vagues : deux nappes de bruit qui montent et descendent à leur rythme, en attendant les vraies. */
  startSea(place: ModeKey, t = this.ctx.currentTime) {
    this.place = place;
    // Dans l'espace : ni vagues ni oiseaux, la musique seule.
    this.nextGull = place === 'stars' ? Infinity : t + 9;
    if (place === 'stars') return;
    for (const [type, f, q, v, period, pan] of [
      ['lowpass', 480, 0.4, 0.075, 11, -0.25],
      ['bandpass', 1150, 0.5, 0.04, 7.3, 0.3],
    ] as [BiquadFilterType, number, number, number, number, number][]) {
      const s = this.ctx.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      s.loopEnd = this.loopEnd;
      const b = this.ctx.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      const swell = this.gain(v * 0.6, this.pan(pan));
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 1 / period;
      lfo.connect(this.gain(v * 0.4, swell.gain as unknown as AudioNode));
      s.connect(b).connect(swell);
      s.start(t);
      lfo.start(t);
      this.loops.push(s, lfo);
    }
  }

  /** La vraie nature arrive en fondu ; vagues et mouettes fabriquées s'effacent. */
  nature(beds: { bed: Bed; sound: AudioBuffer }[], t = this.ctx.currentTime) {
    this.nextGull = Infinity;
    for (const s of this.loops) s.stop(t + 4);
    this.loops = [];
    this.surf.gain.setTargetAtTime(0, t, 1);
    for (const { bed, sound } of beds) {
      const s = this.ctx.createBufferSource();
      s.buffer = sound;
      s.loop = true;
      // Le fichier reprend son début à la fin : on boucle un peu à l'intérieur.
      s.loopStart = 0.2;
      s.loopEnd = 0.2 + LOOP;
      s.playbackRate.value = bed.rate ?? 1;
      const b = this.ctx.createBiquadFilter();
      b.type = 'lowpass';
      b.frequency.value = bed.dull ?? 9000;
      const g = this.gain(0, this.bed);
      g.gain.setTargetAtTime(bed.level, t, 1.5);
      if (bed.wave) {
        // L'averse passe et revient, le vent se lève et retombe.
        const lfo = this.ctx.createOscillator();
        lfo.frequency.value = 1 / bed.wave;
        lfo.connect(this.gain(bed.level * 0.6, g.gain as unknown as AudioNode));
        lfo.start(t);
        this.loops.push(lfo);
      }
      s.connect(b).connect(g);
      s.start(t, Math.random() * LOOP);
      this.loops.push(s);
    }
  }

  /** La musique fabriquée ne joue que si celle du lieu ne vient pas. */
  hum(on: boolean) {
    this.nextBar = on ? this.ctx.currentTime + 1 : Infinity;
  }

  private pan(x: number): AudioNode {
    const p = this.ctx.createStereoPanner();
    p.pan.value = x;
    p.connect(this.surf);
    return p;
  }

  /** Écrit la musique et les oiseaux jusqu'à `until` : à rappeler régulièrement. */
  score(until: number) {
    const BAR = 4.8;
    while (this.nextBar < until) {
      // Huit mesures de musique, puis six où l'on n'entend que la mer.
      const k = this.bar % 14;
      if (k < 8) this.measure(this.nextBar, BAR, k);
      this.bar++;
      this.nextBar += BAR;
    }
    while (this.nextGull < until) {
      this.gull(this.nextGull);
      this.nextGull += 16 + Math.random() * 26;
    }
  }

  private measure(t: number, len: number, k: number) {
    if (this.place === 'hanami') return this.breeze(t, len, k);
    if (this.place === 'energies') return this.turbine(t, len, k);
    if (this.place === 'crossing') return this.trek(t, len, k);
    const [bass, ...chord] = [[48, 64, 67, 72], [45, 64, 69, 72], [41, 65, 69, 72], [43, 62, 67, 71]][k % 4];
    // Nappe chaude, à peine audible.
    const pad = this.gain(0, this.bed);
    pad.gain.setValueAtTime(0, t);
    pad.gain.linearRampToValueAtTime(0.028, t + len * 0.45);
    pad.gain.linearRampToValueAtTime(0, t + len * 1.25);
    for (const m of [bass + 12, ...chord]) this.tone('triangle', hz(m - 12), t, len * 1.3, pad);
    this.pluck(bass + 12, t, 0.06, this.bed, 2.4);
    const scale = [...chord, ...chord.map((m) => m + 12)];
    for (let i = 1; i < 8; i++) if (Math.random() < (i % 2 ? 0.32 : 0.62)) this.pluck(scale[Math.floor(Math.random() * scale.length)], t + (i * len) / 8 + Math.random() * 0.03, 0.028 + Math.random() * 0.022, this.bed, 1.9);
  }

  /** Grande traversée : pas tranquille à la basse, et une mélodie qui prend le temps, sur cinq notes. */
  private trek(t: number, len: number, k: number) {
    const bass = [43, 48, 43, 50][k % 4];
    const pad = this.env(t, 0.022, len * 0.35, len * 0.9, this.bed);
    for (const m of [bass, bass + 7]) this.tone('triangle', hz(m), t, len * 1.3, pad);
    for (let i = 0; i < 8; i++) this.wood(t + (i * len) / 8, i % 2 ? 210 : 165, i % 2 ? 0.008 : 0.014, this.bed, 0.06);
    for (let i = 0; i < 4; i++) this.pluck(bass + (i % 2 ? 19 : 12), t + (i * len) / 4, 0.034, this.bed, 1.4);
    const scale = [67, 69, 71, 74, 76, 79];
    let at = 1 + (k % 4);
    for (let i = 0; i < 5; i++) {
      if (Math.random() < 0.35) continue;
      at = Math.max(0, Math.min(5, at + Math.round(Math.random() * 3 - 1.5)));
      this.pluck(scale[at], t + ((i * 1.5 + 0.5) * len) / 8, 0.036, this.bed, 2.4);
    }
  }

  /** Énergies : un arpège régulier qui tourne comme une hélice, sur une nappe claire. */
  private turbine(t: number, len: number, k: number) {
    const [bass, ...chord] = [[45, 64, 69, 71], [41, 64, 65, 69], [48, 64, 67, 71], [43, 62, 67, 69]][k % 4];
    const pad = this.env(t, 0.024, len * 0.4, len * 0.85, this.bed);
    for (const m of [bass, bass + 7, chord[1] - 12]) this.tone('triangle', hz(m), t, len * 1.3, pad);
    this.pluck(bass + 12, t, 0.05, this.bed, 2.6);
    const turn = [chord[0], chord[1], chord[2], chord[1]];
    for (let i = 0; i < 12; i++) if (Math.random() < 0.82) this.pluck(turn[i % 4] + (k % 2 && i > 5 ? 12 : 0), t + (i * len) / 12, i % 3 ? 0.02 : 0.034, this.bed, 1.2);
  }

  /** Hanami : peu de notes, sur cinq degrés, comme des cordes pincées qui se répondent. */
  private breeze(t: number, len: number, k: number) {
    const bass = [50, 43, 46, 45][k % 4];
    const pad = this.env(t, 0.026, len * 0.4, len * 0.9, this.bed);
    for (const m of [bass, bass + 7]) this.tone('triangle', hz(m), t, len * 1.3, pad);
    this.pluck(bass + 12, t, 0.055, this.bed, 3);
    const scale = [62, 63, 67, 69, 70, 74, 75, 79, 81];
    let at = 2 + Math.floor(Math.random() * 5);
    for (const beat of k % 2 ? [1, 2.5, 3] : [1.5, 2, 4, 5.5]) {
      if (Math.random() < 0.2) continue;
      at = Math.max(0, Math.min(scale.length - 1, at + Math.floor(Math.random() * 5) - 2));
      const s = t + (beat * len) / 7;
      // De temps en temps, une petite note glisse avant la vraie.
      if (Math.random() < 0.3 && at) this.pluck(scale[at - 1], s - 0.09, 0.02, this.bed, 0.5);
      this.pluck(scale[at], s, 0.045, this.bed, 2.6);
    }
  }

  private gull(t: number) {
    const to = this.pan(Math.random() * 1.4 - 0.7);
    const n = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      const s = t + i * 0.42;
      const o = this.ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(980, s);
      o.frequency.exponentialRampToValueAtTime(1480 - i * 70, s + 0.09);
      o.frequency.exponentialRampToValueAtTime(900, s + 0.32);
      const g = this.env(s, 0.011, 0.05, 0.28, to);
      g.connect(this.room);
      o.connect(g);
      o.start(s);
      o.stop(s + 0.4);
    }
  }

  stop() {
    for (const s of this.loops) s.stop();
    this.loops = [];
  }
}

// ───────────────────────── Nature et musique ─────────────────────────

/** Durée d'une boucle de nature, en secondes (`scripts/sons.mjs`). */
const LOOP = 24;

interface Bed {
  file: 'sea' | 'shore' | 'rain' | 'wind';
  level: number;
  rate?: number;
  /** Au-dessus de cette fréquence, le son s'étouffe. */
  dull?: number;
  /** Va et vient, en secondes. */
  wave?: number;
}
/** Ce qu'on entend derrière la musique, saison par saison. */
const BEDS: Record<Season | 'night', Bed[]> = {
  spring: [{ file: 'sea', level: 0.22 }, { file: 'rain', level: 0.06, dull: 4000, wave: 53 }],
  summer: [{ file: 'shore', level: 0.26 }],
  autumn: [{ file: 'sea', level: 0.2 }, { file: 'wind', level: 0.12, wave: 41 }],
  winter: [{ file: 'sea', level: 0.17, dull: 900 }, { file: 'wind', level: 0.16, rate: 0.62, wave: 37 }],
  night: [],
};

/** Hanami a des pétales, pas d'averse, et une musique trop feutrée pour couvrir l'eau : la nature y reste au loin. */
export const bedsOf = (place: ModeKey, season: Season | 'night'): Bed[] =>
  place !== 'hanami' ? BEDS[season] : BEDS[season].filter((b) => b.file !== 'rain').map((b) => ({ ...b, level: b.level * 0.5, dull: Math.min(b.dull ?? 9000, 1800) }));

async function sample(ctx: BaseAudioContext, url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} : ${res.status}`);
  return ctx.decodeAudioData(await res.arrayBuffer());
}

/** Charge bruitages et nature. Ce qui manque reste fabriqué. */
export async function equip(synth: Synth, place: ModeKey, season: Season | 'night', open = () => true) {
  const effects = sample(synth.ctx, EFFECTS).then((b) => open() && synth.equip(b));
  const beds = bedsOf(place, season);
  const nature = Promise.all(beds.map(async (bed) => ({ bed, sound: await sample(synth.ctx, `/sounds/${bed.file}.m4a`) }))).then((l) => open() && l.length && synth.nature(l));
  await Promise.allSettled([effects, nature]);
}

export const MUSIC_LEVEL = 0.24;
/** Silence entre deux passages : on n'entend plus que la nature. */
const REST = 40_000;

/** La musique du lieu, lue au fil de l'eau : jamais tout entière en mémoire. */
class Tune {
  private el = new Audio();
  private out: GainNode;
  private rest: ReturnType<typeof setTimeout> | undefined;

  constructor(private ctx: AudioContext, to: AudioNode, place: ModeKey, failed: () => void) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.gain.setTargetAtTime(MUSIC_LEVEL, ctx.currentTime + 0.5, 1.5);
    this.out.connect(to);
    ctx.createMediaElementSource(this.el).connect(this.out);
    this.el.onended = () => {
      this.rest = setTimeout(() => {
        this.rest = undefined;
        this.wake();
      }, REST);
    };
    this.el.onerror = failed;
    this.el.src = `/sounds/music-${place}.m4a`;
    this.wake();
  }

  /** Comme le reste du son, elle attend parfois un premier geste. */
  wake() {
    if (this.rest === undefined && this.el.paused && !document.hidden) void this.el.play().catch(() => {});
  }

  pause() {
    this.el.pause();
  }

  /** S'efface un instant derrière un grand moment. */
  duck(at: number) {
    this.out.gain.setTargetAtTime(MUSIC_LEVEL * 0.3, this.ctx.currentTime + at, 0.15);
    this.out.gain.setTargetAtTime(MUSIC_LEVEL, this.ctx.currentTime + at + 3, 1);
  }

  stop() {
    clearTimeout(this.rest);
    this.el.onerror = this.el.onended = null;
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    setTimeout(() => {
      this.el.pause();
      this.el.removeAttribute('src');
      this.el.load();
    }, 400);
  }
}

// ───────────────────────── En direct ─────────────────────────

const KEY = 'tanca.son';
const MUSIC = 'tanca.musique';
let live: { ctx: AudioContext; synth: Synth; timer: ReturnType<typeof setInterval>; tune?: Tune } | null = null;
let playing: { place: ModeKey; season: Season | 'night' } | null = null;

export const soundOn = () => localStorage.getItem(KEY) === 'oui';
/** La musique suit le son, sauf si on n'en veut pas. */
export const musicOn = () => localStorage.getItem(MUSIC) !== 'non';

/** Le navigateur ne laisse sortir du son qu'après un geste : on retente à chaque appui. */
const wake = () => {
  if (!live || document.hidden) return;
  if (live.ctx.state !== 'running') void live.ctx.resume().catch(() => {});
  live.tune?.wake();
};
const onHide = () => {
  if (!live) return;
  if (!document.hidden) return wake();
  live.tune?.pause();
  void live.ctx.suspend().catch(() => {});
};

function startTune() {
  if (!live || !playing || live.tune || !musicOn()) return;
  const { ctx, synth } = live;
  live.tune = new Tune(ctx, synth.out, playing.place, () => synth.hum(true));
}

function start() {
  if (live || !playing || typeof AudioContext === 'undefined') return;
  // iPhone : respecte le bouton silencieux et ne coupe pas la musique du joueur.
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = 'ambient';
  const ctx = new AudioContext();
  const synth = new Synth(ctx);
  synth.out.gain.setValueAtTime(0, ctx.currentTime);
  synth.out.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.2);
  synth.startSea(playing.place);
  synth.score(ctx.currentTime + 4);
  live = { ctx, synth, timer: setInterval(() => ctx.state === 'running' && synth.score(ctx.currentTime + 4), 1500) };
  startTune();
  void equip(synth, playing.place, playing.season, () => live?.ctx === ctx);
  addEventListener('pointerdown', wake);
  addEventListener('keydown', wake);
  document.addEventListener('visibilitychange', onHide);
  wake();
}

function stop() {
  if (!live) return;
  const { ctx, synth, timer, tune } = live;
  live = null;
  clearInterval(timer);
  removeEventListener('pointerdown', wake);
  removeEventListener('keydown', wake);
  document.removeEventListener('visibilitychange', onHide);
  tune?.stop();
  synth.out.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
  setTimeout(() => void ctx.close().catch(() => {}), 450);
}

/** À l'ouverture d'une partie ; rend de quoi tout arrêter en la quittant. */
export function enterGame(place: ModeKey, season: Season | 'night') {
  playing = { place, season };
  if (soundOn()) start();
  return () => {
    playing = null;
    stop();
  };
}

/** À appeler sur un clic. */
export function setSound(on: boolean) {
  localStorage.setItem(KEY, on ? 'oui' : 'non');
  if (on && playing) {
    start();
    live?.synth.play({ effect: 'turn', at: 0.3, level: 1 });
  } else stop();
}

/** À appeler sur un clic. */
export function setMusic(on: boolean) {
  localStorage.setItem(MUSIC, on ? 'oui' : 'non');
  if (on) return startTune();
  live?.tune?.stop();
  live?.synth.hum(false);
  if (live) live.tune = undefined;
}

/** Ceux-là méritent qu'on baisse la musique. */
const BIG = new Set<Effect>(['win', 'end', 'lost', 'drums', 'horn', 'eruption', 'flood', 'train', 'bell']);

export function sing(cues: Cue[]) {
  // Rien ne s'accumule pendant que le jeu est caché : on n'entendrait qu'un paquet de bruits au retour.
  if (!live || document.hidden || live.ctx.state !== 'running') return;
  for (const c of cues) {
    live.synth.play(c);
    if (BIG.has(c.effect)) live.tune?.duck(c.at);
  }
}
