// Le rendu de Tanca : courbe de pellicule, voile de lumière et de grain, halos des fenêtres,
// petits nuages et temps qu'il fait. Chaque effet tient en un seul appel de dessin.

import * as THREE from 'three';
import { Rng } from '../../shared/board';
import { lump, pillow } from './decor3d';
import { LIFT } from './pieces3d';
import type { Air, Mood } from './moods';

/**
 * Courbe de pellicule : les blancs s'arrondissent au lieu de brûler, les noirs restent mats et un peu prune,
 * les clairs tirent vers la crème. Elle remplace la courbe vide que Three.js réserve à cet usage.
 */
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  /vec3 CustomToneMapping\( vec3 color \) \{[^}]*\}/,
  `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    float peak = max(color.r, max(color.g, color.b));
    float round = peak < 0.62 ? peak : 0.62 + 0.38 * (1.0 - exp(-(peak - 0.62) / 0.38));
    color *= round / max(peak, 1e-4);
    color = mix(color, vec3(round), 0.22 * smoothstep(0.75, 2.2, peak));
    vec3 s = sqrt(max(color, 0.0));
    s = mix(vec3(0.062, 0.044, 0.08), vec3(1.0, 0.988, 0.958), s);
    return s * s;
  }`,
);

/** À appeler une fois par moteur : tout ce qui n'est pas une étiquette passe par la pellicule. */
export function film(renderer: THREE.WebGLRenderer) {
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1;
}

// ───────────────────────── Voile ─────────────────────────

/** Bords assombris, lumière qui entre du côté du soleil et grain de papier, posés sur l'image. Les étiquettes passent devant. */
export class Veil {
  readonly mesh: THREE.Mesh;
  private uniforms = {
    uShade: { value: new THREE.Color() },
    uAmount: { value: 0.4 },
    uLeak: { value: new THREE.Color() },
    uGlow: { value: 0.2 },
    uTime: { value: 0 },
  };

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        // Écrit déjà en couleurs d'écran : ce voile se pose après la pellicule.
        fragmentShader: `
          varying vec2 vAt;
          uniform vec3 uShade, uLeak;
          uniform float uAmount, uGlow, uTime;
          float grain(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
          void main() {
            float far = length(vAt * vec2(0.82, 0.88));
            float edge = smoothstep(0.55, 1.42, far) * uAmount;
            float leak = smoothstep(1.9, 0.0, length((vAt - vec2(-1.05, 1.1)) * vec2(0.8, 0.95)));
            float g = (grain(floor(gl_FragCoord.xy / 1.5) + floor(uTime * 7.0) * 19.7) - 0.5) * 0.034;
            vec3 add = uLeak * leak * leak * uGlow + max(g, 0.0);
            float a = clamp(edge + max(-g, 0.0), 0.0, 1.0);
            gl_FragColor = vec4(uShade * edge + add * (1.0 - edge), a);
          }`,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4.6;
    this.mesh.raycast = () => {};
  }

  dress(m: Mood) {
    // Couleurs d'écran, telles qu'écrites dans l'ambiance.
    this.uniforms.uShade.value.set(m.veil.shade).convertLinearToSRGB();
    this.uniforms.uLeak.value.set(m.veil.leak).convertLinearToSRGB();
    this.uniforms.uAmount.value = m.veil.amount;
    this.uniforms.uGlow.value = m.veil.glow;
  }

  update(t: number) {
    this.uniforms.uTime.value = t;
  }
}

// ───────────────────────── Ce qui flotte dans l'air ─────────────────────────

const AIR: Record<Air, { kind: number; count: number; size: [number, number]; fall: number; from: number; sway: number; wind: number; tones: [string, string]; alpha: number; add?: boolean }> = {
  pollen: { kind: 0, count: 90, size: [0.022, 0.03], fall: -0.018, from: 1.7, sway: 0.22, wind: 0.5, tones: ['#ffe9a8', '#fffbe6'], alpha: 0.85, add: true },
  glints: { kind: 0, count: 70, size: [0.02, 0.028], fall: -0.022, from: 1.6, sway: 0.2, wind: 0.6, tones: ['#fff6c8', '#ffffff'], alpha: 0.75, add: true },
  petals: { kind: 1, count: 130, size: [0.075, 0.045], fall: 0.05, from: 2.1, sway: 0.17, wind: 1.8, tones: ['#ff9db6', '#ffe6ee'], alpha: 0.95 },
  leaves: { kind: 2, count: 95, size: [0.07, 0.04], fall: 0.045, from: 2.3, sway: 0.24, wind: 2.2, tones: ['#d9622b', '#f6b63c'], alpha: 0.95 },
  snow: { kind: 3, count: 260, size: [0.03, 0.035], fall: 0.055, from: 2.8, sway: 0.2, wind: 0.8, tones: ['#ffffff', '#eef4ff'], alpha: 0.92 },
  rain: { kind: 4, count: 240, size: [0.3, 0.16], fall: 1.15, from: 3.2, sway: 0, wind: 0.5, tones: ['#f3fbff', '#dcecf4'], alpha: 0.34 },
};

/** Pollen, pétales, feuilles, flocons ou pluie : un seul nuage de points, animé par la carte graphique. */
export class Weather {
  readonly points: THREE.Points;
  private uniforms = { uTime: { value: 0 }, uScale: { value: 1 } };

  /** `share` : part de la quantité habituelle, quand deux choses se partagent l'air. */
  constructor(air: Air, span: { x: number; z: number; cx: number; cz: number }, share = 1) {
    const a = AIR[air];
    const rng = new Rng(share === 1 ? 11 : 29);
    const [w, d] = [span.x + 1.6, span.z + 1.6];
    // Une grande carte en demande davantage, pour la même impression.
    const wide = THREE.MathUtils.clamp((w * d) / 32, 0.8, 2.4);
    const count = Math.round(a.count * wide * share);
    // Vue de plus loin, une grande carte veut des flocons et des pétales un peu plus gros.
    const grow = a.kind === 4 ? 1 : THREE.MathUtils.clamp(Math.sqrt(wide), 1, 1.5);
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos.set([span.cx + (rng.next() * 2 - 1) * w, 0, span.cz + (rng.next() * 2 - 1) * d], i * 3);
      seed[i] = rng.next();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const rgb = (c: string) => new THREE.Color(c).convertLinearToSRGB().toArray().map((v) => v.toFixed(3)).join(', ');
    const n = (v: number) => v.toFixed(4);
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: a.add ? THREE.AdditiveBlending : THREE.NormalBlending,
        vertexShader: `
          attribute float seed;
          uniform float uTime, uScale;
          varying float vSpin, vAlpha, vTint;
          varying vec2 vDown;
          void main() {
            float k = fract(uTime * ${n(a.fall)} * (0.75 + seed * 0.5) + seed * 7.0);
            vec3 p = position;
            p.y = mix(${n(a.from)}, 0.3, k);
            p.x += (k - 0.5) * ${n(a.wind)} + sin(uTime * 0.8 + seed * 40.0) * ${n(a.sway)};
            p.z += cos(uTime * 0.62 + seed * 60.0) * ${n(a.sway * 0.9)};
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = (${n(a.size[0] * grow)} + seed * ${n(a.size[1] * grow)}) * uScale / -mv.z;
            // Sens de la chute à l'écran, pour coucher les traits de pluie.
            vec3 fall = (modelViewMatrix * vec4(${n(a.wind)}, -2.9, 0.0, 0.0)).xyz;
            vDown = normalize(vec2(fall.x, -fall.y) + 1e-5);
            vSpin = uTime * (0.7 + seed * 1.5) + seed * 30.0;
            vAlpha = smoothstep(0.0, 0.12, k) * smoothstep(1.0, 0.88, k);
            vTint = fract(seed * 13.0);
          }`,
        fragmentShader: `
          varying float vSpin, vAlpha, vTint;
          varying vec2 vDown;
          void main() {
            vec2 q = gl_PointCoord - 0.5;
            float a = 0.0;
            ${
              [
                // Poussière de lumière, qui s'allume et s'éteint.
                'a = pow(max(0.0, 1.0 - length(q) * 2.0), 1.7) * (0.35 + 0.65 * max(0.0, sin(vSpin)));',
                // Pétale échancré, qui tourne sur lui-même.
                `q = mat2(cos(vSpin), -sin(vSpin), sin(vSpin), cos(vSpin)) * q;
                q.y /= 0.5 + 0.5 * abs(sin(vSpin * 0.7));
                a = smoothstep(0.42, 0.34, length(vec2(q.x, q.y * 1.7))) * (1.0 - smoothstep(0.1, 0.0, length(q - vec2(0.42, 0.0))));`,
                // Feuille en amande, avec sa nervure.
                `q = mat2(cos(vSpin), -sin(vSpin), sin(vSpin), cos(vSpin)) * q;
                q.y /= 0.45 + 0.55 * abs(sin(vSpin * 0.6));
                float w = 0.23 * (1.0 - pow(abs(q.x) / 0.45, 1.8));
                a = smoothstep(w, w - 0.05, abs(q.y)) * step(abs(q.x), 0.45) * (1.0 - 0.25 * smoothstep(0.03, 0.0, abs(q.y)));`,
                'a = smoothstep(0.5, 0.12, length(q));',
                // Trait de pluie, effilé vers le haut.
                `float along = dot(q, vDown), side = abs(dot(q, vec2(-vDown.y, vDown.x)));
                a = smoothstep(0.02, 0.006, side) * smoothstep(-0.48, 0.4, along) * step(along, 0.45);`,
              ][a.kind]
            }
            a *= vAlpha * ${n(a.alpha)};
            if (a < 0.01) discard;
            gl_FragColor = vec4(mix(vec3(${rgb(a.tones[0])}), vec3(${rgb(a.tones[1])}), vTint), a);
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.points.raycast = () => {};
  }

  update(t: number, scale: number) {
    this.uniforms.uTime.value = t;
    this.uniforms.uScale.value = scale;
  }

  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

// ───────────────────────── Halos ─────────────────────────

/** Lumière douce autour des fenêtres et des lanternes : chacune vacille à son rythme. */
export class Halos {
  readonly points: THREE.Points;
  private uniforms = { uTime: { value: 0 }, uScale: { value: 1 }, uPower: { value: 0.5 } };

  constructor() {
    this.points = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          attribute vec2 reach;
          uniform float uTime, uScale, uPower;
          varying float vPower;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            // Même avance que les pièces, et un peu plus : le mur qui porte la fenêtre ne mange pas la lumière.
            vec4 front = projectionMatrix * vec4(mv.xy, mv.z + ${(LIFT + 0.12).toFixed(2)}, 1.0);
            gl_Position.z = front.z / front.w * gl_Position.w;
            gl_PointSize = reach.x * uScale / -mv.z;
            float own = position.x * 13.7 + position.z * 7.3;
            vPower = uPower * reach.y * (0.86 + 0.09 * sin(uTime * 2.3 + own) + 0.05 * sin(uTime * 5.9 + own * 2.0));
          }`,
        fragmentShader: `
          varying float vPower;
          void main() {
            float d = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0);
            gl_FragColor = vec4(vec3(1.0, 0.72, 0.36) * d * d * vPower, 1.0);
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 3.5;
    this.points.raycast = () => {};
    this.points.visible = false;
  }

  /** Points allumés : x, y, z, rayon, éclat. */
  set(list: number[][], power: number) {
    this.points.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((l) => l.slice(0, 3)), 3));
    g.setAttribute('reach', new THREE.Float32BufferAttribute(list.flatMap((l) => l.slice(3)), 2));
    this.points.geometry = g;
    this.points.visible = list.length > 0;
    this.uniforms.uPower.value = power;
  }

  update(t: number, scale: number) {
    this.uniforms.uTime.value = t;
    this.uniforms.uScale.value = scale;
  }
}

const lampCache = new WeakMap<THREE.BufferGeometry, number[][]>();
/** Fenêtres et lanternes d'un modèle : là où ses sommets portent leur propre lumière. */
export function lampsOf(geo: THREE.BufferGeometry): number[][] {
  let out = lampCache.get(geo);
  if (out) return out;
  const cells = new Map<string, number[]>();
  const surf = geo.getAttribute('surf');
  const glow = geo.getAttribute('glow');
  const p = geo.getAttribute('position');
  if (surf || glow)
    for (let i = 0; i < p.count; i++) {
      if ((glow ? glow.getX(i) : surf.getY(i)) < 0.3) continue;
      const at = [p.getX(i), p.getY(i), p.getZ(i)];
      const key = at.map((v) => Math.round(v / 0.2)).join();
      const c = cells.get(key) ?? [0, 0, 0, 0];
      cells.set(key, [c[0] + at[0], c[1] + at[1], c[2] + at[2], c[3] + 1]);
    }
  out = [...cells.values()].map(([x, y, z, n]) => [x / n, y / n, z / n]);
  lampCache.set(geo, out);
  return out;
}

// ───────────────────────── Nuages ─────────────────────────

/** Petits nuages joufflus autour des terres : ils restent au large et ne passent jamais devant un numéro. */
export class Clouds {
  readonly group = new THREE.Group();
  private cloth = new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, opacity: 0.94 });
  private all: { m: THREE.Mesh; u: number; lane: number; off: number }[] = [];
  span = { x: 5, z: 5, cx: 0, cz: 0 };

  constructor() {
    const shapes = [
      [[0, 0.1, 0, 0.25], [0.3, 0.02, 0.06, 0.2], [-0.3, 0.03, 0.05, 0.2], [0.17, 0.2, -0.08, 0.17], [-0.15, 0.18, -0.02, 0.17], [0.06, 0.02, 0.18, 0.18], [0.52, -0.03, 0.02, 0.13], [-0.52, -0.03, 0.03, 0.13], [-0.16, 0, 0.2, 0.15]],
      [[0, 0.08, 0, 0.2], [0.24, 0.01, 0.04, 0.17], [-0.24, 0.01, 0.02, 0.16], [0.07, 0.17, -0.03, 0.14], [0.02, 0, 0.15, 0.15], [0.42, -0.03, 0, 0.1], [-0.4, -0.03, 0.02, 0.09]],
    ].map((b) => pillow(lump(b, 7, 0.016), 0.25).scale(1, 0.82, 0.95));
    // Deux coins opposés : le reste du ciel est laissé libre.
    for (const [u, lane, off, s] of [[-2.5, 1.5, 0, 1], [-2.2, 2.3, 1, 0.7], [-0.6, 1.8, 2, 0.85], [0.66, 1.6, 3, 0.9], [0.92, 2.5, 4, 0.62], [2.45, 1.9, 5, 0.75]]) {
      const m = new THREE.Mesh(shapes[off % 2], this.cloth);
      m.castShadow = true;
      m.scale.setScalar(s * 1.25);
      m.raycast = () => {};
      this.group.add(m);
      this.all.push({ m, u, lane, off });
    }
  }

  dress(color: string) {
    this.cloth.color.set(color);
    this.cloth.emissive.set(color).multiplyScalar(0.18);
  }

  update(t: number) {
    for (const c of this.all) {
      const a = c.u + Math.sin(t * 0.021 + c.off * 1.9) * 0.16;
      // Le long d'un rectangle, pas d'une ellipse : elle couperait les coins, au-dessus des terres.
      const [x, z] = [Math.cos(a), Math.sin(a)];
      const k = 1 / Math.max(Math.abs(x), Math.abs(z));
      c.m.position.set(this.span.cx + x * k * (this.span.x + c.lane), 1.25 + (c.off % 3) * 0.16 + Math.sin(t * 0.3 + c.off) * 0.03, this.span.cz + z * k * (this.span.z + c.lane));
      c.m.rotation.y = c.off + t * 0.01;
    }
  }
}
