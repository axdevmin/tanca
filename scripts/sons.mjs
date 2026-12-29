// Prépare les sons du jeu à partir des originaux (voir CREDITS.md) : `node scripts/sons.mjs <dossier des originaux>`.
// Découpe, égalise le volume et allège. Utilise `afconvert`, fourni avec macOS.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const from = process.argv[2];
if (!from) throw new Error('Donne le dossier des originaux.');
const out = 'src/client/public/sounds';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sons-'));
fs.mkdirSync(out, { recursive: true });
const RATE = 44100;

/** Une musique par lieu. */
const MUSIC = {
  base: 'apple_cider.ogg', ck: 'The_Old_Tower_Inn.mp3', isles: 'bossa town.mp3', hanami: 'hot_spring_town.ogg',
  energies: 'ChillLofi.ogg', crossing: 'Slow Stride Loop.ogg', stars: 'sparkling_cosmic_dust.mp3',
};
/** La nature, en boucles sans raccord : le fichier, et où commencer à chercher un passage régulier. */
const NATURE = { sea: '0266.ogg', shore: '0267.ogg', rain: '1290.ogg', wind: '0908.ogg' };
/** Les bruitages, tous dans un seul fichier ; `[début, durée]` quand on n'en garde qu'un morceau. */
const CLIPS = {
  dice1: ['dice-throw-1'], dice2: ['dice-throw-2'], dice3: ['dice-throw-3'],
  slide1: ['card-slide-1'], slide2: ['card-slide-2'], slide3: ['card-slide-4'], place1: ['card-place-1'], place2: ['card-place-2'], fan: ['card-fan-1'],
  coins1: ['handleCoins'], coins2: ['handleCoins2'],
  chop: ['chop'], thud1: ['bookPlace1'], thud2: ['bookPlace2'], thud3: ['bookPlace3'], door: ['doorClose_4'],
  cloth: ['cloth1'], creak1: ['creak1'], creak2: ['creak2'], leather: ['dropLeather'], hoof1: ['footstep00'], hoof2: ['footstep05'],
  blade: ['drawKnife2'], click: ['metalClick'], latch: ['metalLatch'], hit: ['impactMetal_000'],
  boom: ['lowFrequency_explosion_000'], crunch: ['explosionCrunch_000'], thruster: ['thrusterFire_003', 0, 1.6],
};

const db = (x) => 10 ** (x / 20);
function load(file, channels) {
  const wav = path.join(tmp, 'in.wav');
  execFileSync('afconvert', ['-f', 'WAVE', '-d', `LEI16@${RATE}`, '-c', String(channels), path.join(from, file), wav]);
  const b = fs.readFileSync(wav);
  const at = b.indexOf('data', 12, 'latin1') + 8;
  const n = Math.floor((b.length - at) / 2 / channels);
  return Array.from({ length: channels }, (_, c) => Float32Array.from({ length: n }, (_, i) => b.readInt16LE(at + (i * channels + c) * 2) / 32768));
}
function save(name, chans, bits) {
  const n = chans[0].length;
  const c = chans.length;
  const b = Buffer.alloc(44 + n * c * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * c * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(c, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * c * 2, 28); b.writeUInt16LE(c * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * c * 2, 40);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, chans[k][i])) * 32767), 44 + (i * c + k) * 2);
  const wav = path.join(tmp, 'out.wav');
  fs.writeFileSync(wav, b);
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', String(bits), '-q', '127', '-s', '2', wav, path.join(out, `${name}.m4a`)]);
  console.log(name.padEnd(16), `${(n / RATE).toFixed(1)} s`, `${Math.round(fs.statSync(path.join(out, `${name}.m4a`)).size / 1024)} Ko`);
}
/** Volume, bloc par bloc de 50 ms. */
const blocks = (x, w = RATE / 20) => Array.from({ length: Math.floor(x.length / w) }, (_, i) => Math.sqrt(x.subarray(i * w, (i + 1) * w).reduce((a, v) => a + v * v, 0) / w));
/** Volume ressenti : les silences ne comptent pas. */
const loud = (x) => {
  const l = blocks(x).filter((v) => v > 0.002);
  return Math.sqrt(l.reduce((a, v) => a + v * v, 0) / l.length);
};
/** Une crête s'arrondit au lieu de saturer. */
const soft = (v, top) => (Math.abs(v) <= top * 0.6 ? v : Math.sign(v) * top * (0.6 + 0.4 * Math.tanh((Math.abs(v) / top - 0.6) / 0.4)));
const scaled = (chans, target, top) => {
  const g = target / Math.max(...chans.map(loud));
  return chans.map((x) => x.map((v) => soft(v * g, top)));
};

for (const [name, file] of Object.entries(MUSIC)) {
  let chans = load(file, 2);
  const env = blocks(chans[0]);
  const top = Math.max(...env);
  const first = Math.max(0, env.findIndex((v) => v > top * 0.01) - 1) * (RATE / 20);
  const last = Math.min(env.length, env.findLastIndex((v) => v > top * 0.01) + 4) * (RATE / 20);
  chans = scaled(chans.map((x) => x.slice(first, last)), db(-20), db(-1.5));
  // Un morceau prévu pour boucler finit d'un coup : il s'éteint doucement.
  const n = chans[0].length;
  const fade = RATE * 4;
  for (const x of chans) for (let i = 0; i < fade; i++) x[n - 1 - i] *= Math.sin(((i / fade) * Math.PI) / 2);
  save(`music-${name}`, chans, 96000);
}

for (const [name, file] of Object.entries(NATURE)) {
  const [x] = load(file, 1);
  const len = 24 * RATE;
  const blend = 4 * RATE;
  // Le passage le plus régulier : ni choc, ni trou.
  const env = blocks(x, RATE);
  let start = 0;
  let best = Infinity;
  for (let s = 1; s + 29 < env.length; s++) {
    const part = env.slice(s, s + 28);
    const mean = part.reduce((a, v) => a + v, 0) / 28;
    const uneven = Math.max(...part.map((v) => Math.abs(v - mean))) / mean;
    if (uneven < best) [best, start] = [uneven, s * RATE];
  }
  const loop = Float32Array.from({ length: len }, (_, i) => {
    if (i >= blend) return x[start + i];
    const k = ((i / blend) * Math.PI) / 2;
    return x[start + i] * Math.sin(k) + x[start + len + i] * Math.cos(k);
  });
  const [even] = scaled([loop], db(-24), db(-3));
  // Une demi-seconde de reprise : le lecteur boucle à l'intérieur, loin des bords.
  save(name, [Float32Array.from({ length: len + RATE / 2 }, (_, i) => even[i % len])], 64000);
}

const parts = [];
const at = {};
let t = 0.05;
for (const [name, [file, cut = 0, long = Infinity]] of Object.entries(CLIPS)) {
  const [raw] = load(`${file}.ogg`, 1);
  const x = raw.slice(cut * RATE, Math.min(raw.length, (cut + long) * RATE));
  const env = blocks(x, RATE / 200);
  const top = Math.max(...env);
  const first = Math.max(0, env.findIndex((v) => v > top * 0.03) - 1) * (RATE / 200);
  const last = Math.min(env.length, env.findLastIndex((v) => v > top * 0.015) + 2) * (RATE / 200);
  const clip = x.slice(first, last);
  // Le même volume au moment le plus fort, sans dépasser.
  const g = Math.min(db(-14) / Math.max(...blocks(clip, RATE / 40), 0.001), db(-2) / clip.reduce((a, v) => Math.max(a, Math.abs(v)), 0));
  const end = Math.min(clip.length, long < Infinity ? RATE * 0.5 : RATE * 0.03);
  for (let i = 0; i < clip.length; i++) clip[i] *= g * Math.min(1, (clip.length - i) / end);
  at[name] = [Number(t.toFixed(3)), Number((clip.length / RATE + 0.06).toFixed(3))];
  parts.push([Math.round(t * RATE), clip]);
  t += clip.length / RATE + 0.15;
}
const strip = new Float32Array(Math.ceil(t * RATE));
for (const [i, clip] of parts) strip.set(clip, i);
save('effects', [strip], 80000);
const mark = createHash('sha1').update(fs.readFileSync(path.join(out, 'effects.m4a'))).digest('hex').slice(0, 8);
fs.writeFileSync(
  'src/client/clips.ts',
  `// Écrit par scripts/sons.mjs : où commence chaque bruitage dans sounds/effects.m4a, et sa durée, en secondes.\n\n/** L'adresse change avec le fichier : les repères ci-dessous ne valent que pour lui. */\nexport const EFFECTS = '/sounds/effects.m4a?v=${mark}';\n\nexport const CLIPS = {\n${Object.entries(at).map(([k, [a, d]]) => `  ${k}: [${a}, ${d}],`).join('\n')}\n} as const satisfies Record<string, readonly [at: number, length: number]>;\n\nexport type Clip = keyof typeof CLIPS;\n`,
);
fs.rmSync(tmp, { recursive: true });
