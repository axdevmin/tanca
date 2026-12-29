import * as THREE from 'three';

const SIDE = 256;
/** Tirages du bruit, faits une fois pour toutes : un point porte aussi ceux de ses trois voisins, une seule lecture suffit. */
function lots() {
  const rnd = (x: number, y: number) => {
    let h = Math.imul((x & 255) + 1, 374761393) ^ Math.imul((y & 255) + 1, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) & 255;
  };
  const px = new Uint8Array(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) px.set([rnd(x, y), rnd(x + 1, y), rnd(x, y + 1), rnd(x + 1, y + 1)], (y * SIDE + x) * 4);
  const t = new THREE.DataTexture(px, SIDE, SIDE);
  t.needsUpdate = true;
  return t;
}
/** À donner à toute matière qui emploie `NOISE_GLSL`. */
export const NOISE = { uNoise: { value: lots() } };

/** Bruit doux, sans carreaux visibles : l'interpolation garde ses pentes continues, et chaque couche est tournée. */
export const NOISE_GLSL = /* glsl */ `
  uniform sampler2D uNoise;
  /** Tirages de la case p et de ses voisines : à droite, dessous, en biais. */
  vec4 lots(vec2 p) { return texelFetch(uNoise, ivec2(floor(p)) & 255, 0); }
  float hash2(vec2 p) { return lots(p).x; }
  vec2 hash22(vec2 p) { return vec2(lots(p).x, lots(p.yx + vec2(91.0, 37.0)).x); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec4 h = lots(i);
    vec2 m = mix(h.xz, h.yw, f.x);
    return mix(m.x, m.y, f.y);
  }
  /** La pente du même bruit, sans le calculer trois fois. */
  vec2 vslope(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    vec4 h = lots(i);
    return du * vec2(mix(h.y - h.x, h.w - h.z, u.y), mix(h.z - h.x, h.w - h.y, u.x));
  }
  const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
  float soft2(vec2 p) { return vnoise(p) * 0.66 + vnoise(TURN * p * 2.07 + 7.1) * 0.34; }
`;

/**
 * La mer de Tanca, en GLSL. Des nappes de papier découpé qui s'assombrissent vers le large, un ourlet d'écume
 * et ce que la saison y dépose : pétales, feuilles, ronds de pluie, glace ou récifs.
 */
export const SEA_GLSL = /* glsl */ `
  uniform vec3 uWater[4];
  uniform vec3 uFoam;
  uniform float uWeb;
  uniform int uDrift;
  ${NOISE_GLSL}
  /** Normale de la houle, vers le haut. */
  vec3 swellUp(vec2 p, float t) {
    vec2 s = vslope(TURN * p * 1.05 + vec2(t * 0.1, t * 0.06)) * TURN * 0.84 + vslope(p * 2.1 - vec2(t * 0.09, t * 0.13)) * 0.84;
    return normalize(vec3(-0.05 * s.x, 0.42, -0.05 * s.y));
  }
  /** Une marche entre deux nappes, avec un fin liseré clair sur l'arête. */
  vec3 sheet(vec3 above, vec3 below, float d, float at, float soft) {
    float k = smoothstep(at - soft, at + soft, d), e = (d - at + soft) / (soft * 0.9);
    return mix(above, below, k) + above * 0.1 * exp(-e * e);
  }
  /** Petites taches ovales, une par carreau, qui dérivent : pétales ou feuilles posés sur l'eau. */
  vec4 flecks(vec2 p, float t, float size, float share, vec3 a, vec3 b) {
    p += vec2(sin(t * 0.11 + p.y * 0.4), cos(t * 0.09 + p.x * 0.4)) * 0.16;
    vec2 cell = p / size, id = floor(cell);
    vec2 h = hash22(id);
    vec2 q = (fract(cell) - 0.5 - (h - 0.5) * 0.56) * size;
    float ang = h.x * 6.28 + sin(t * 0.3 + h.y * 9.0) * 0.5;
    q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * q;
    float r = 0.034 + h.y * 0.02;
    float m = smoothstep(1.0, 0.72, length(q / vec2(r, r * 0.58))) * step(fract(h.x * 7.3 + h.y * 3.1), share);
    return vec4(mix(a, b, h.y), m);
  }
  /** Ronds de pluie : chaque carreau a sa goutte et son rythme. */
  float drops(vec2 p, float t, float size) {
    vec2 id = floor(p / size);
    vec2 h = hash22(id);
    float beat = t * (0.55 + h.x * 0.4) + h.y * 7.0;
    h = hash22(id + floor(beat) * 3.7);
    vec2 q = (fract(p / size) - 0.5 - (h - 0.5) * 0.4) * size;
    float k = fract(beat), r = k * size * 0.3, l = length(q);
    return (smoothstep(0.014, 0.0, abs(l - r)) + 0.5 * smoothstep(0.011, 0.0, abs(l - r * 0.5))) * (1.0 - k) * (1.0 - k);
  }
  /** Plaques de glace : distance au bord de la plaque, et numéro de la plaque. */
  vec2 floes(vec2 p) {
    vec2 i = floor(p), f = fract(p), near = vec2(0.0);
    float best = 9.0, id = 0.0;
    vec2 to = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y), r = g + 0.18 + 0.64 * hash22(i + g) - f;
      float d = dot(r, r);
      if (d < best) { best = d; to = r; near = g; id = hash2(i + g + 53.0); }
    }
    float edge = 9.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = near + vec2(x, y), r = g + 0.18 + 0.64 * hash22(i + g) - f, d = r - to;
      if (dot(d, d) > 1e-4) edge = min(edge, dot(0.5 * (to + r), normalize(d)));
    }
    return vec2(edge, id);
  }

  /** Teinte de l'eau (linéaire) ; coast : distance à la terre la plus proche, en côtés de case. */
  vec3 seaColor(vec2 p, float coast, float t) {
    float broad = soft2(p * 0.26 + vec2(t * 0.008, 4.0));
    float wob = (soft2(p * 0.8 + t * 0.03) - 0.5) * 0.46;
    float d = coast + wob * smoothstep(0.02, 0.4, coast);
    vec3 water = sheet(uWater[0], uWater[1], d, 0.3, 0.06);
    water = sheet(water, uWater[2], d, 0.86, 0.075);
    water = sheet(water, mix(uWater[2], uWater[3], 0.62), d + (broad - 0.5) * 0.3, 1.62, 0.1);
    water = sheet(water, uWater[3], d + (broad - 0.5) * 0.7, 2.6, 0.13);
    // Un lavis : l'aquarelle n'est jamais tout à fait unie.
    water *= 1.0 + (broad - 0.5) * 0.2 + (vnoise(TURN * p * vec2(0.9, 2.6) + t * 0.02) - 0.5) * 0.05;

    // Chaque parure ne se calcule que là où elle se voit.
    if (uDrift == 5 && coast > 0.32 && coast < 2.1) {
      // Récifs : des ombres vertes et corail sous l'eau claire.
      float reef = smoothstep(0.6, 0.72, soft2(p * 1.25 + 30.0)) * smoothstep(0.32, 0.55, coast) * smoothstep(2.1, 1.1, coast);
      vec3 coral = mix(uWater[2] * vec3(0.72, 0.9, 0.82), uWater[1] * vec3(1.12, 0.82, 0.8), smoothstep(0.46, 0.6, soft2(TURN * p * 3.1 + 3.0)));
      water = mix(water, coral, reef * 0.42);
    }
    // Filets de lumière sur les hauts-fonds.
    if (uWeb > 0.0 && coast > 0.1 && coast < 1.9) {
      vec2 w = p * 1.9 + vec2(soft2(p * 1.4 + t * 0.06), soft2(p * 1.4 + 9.0 - t * 0.05)) * 1.3;
      float web = 1.0 - abs(vnoise(w + t * 0.05) * 2.0 - 1.0);
      float web2 = 1.0 - abs(vnoise(TURN * w * 1.3 + 5.0 - t * 0.06) * 2.0 - 1.0);
      water += uWater[0] * smoothstep(0.86, 1.0, max(web, web2)) * uWeb * 0.3 * smoothstep(1.9, 0.35, coast) * smoothstep(0.1, 0.3, coast);
    }

    // Éclats au large : de petits traits couchés, bien nets, qui s'allument et s'éteignent.
    if (coast > 0.9) {
      vec2 gp = p + vec2(t * 0.035, 0.0), gi = floor(gp / vec2(1.15, 0.62));
      vec2 gh = hash22(gi);
      vec2 gq = (fract(gp / vec2(1.15, 0.62)) - 0.5 - (gh - 0.5) * 0.5) * vec2(1.15, 0.62);
      gq.y += sin(gq.x * 15.0 + gh.x * 6.0) * 0.011;
      float len = 0.07 + gh.x * 0.13;
      float glint = smoothstep(1.0, 0.55, length(gq / vec2(len, 0.0135))) * step(0.52, fract(gh.x * 5.1 + gh.y * 2.7)) * (0.35 + 0.65 * max(0.0, sin(t * 0.5 + gh.y * 40.0)));
      water = mix(water, uFoam, glint * smoothstep(0.9, 1.7, coast) * 0.42);
    }

    if (uDrift == 1 && coast < 2.6) {
      vec4 f = flecks(p, t, 0.2, 0.62, vec3(0.98, 0.58, 0.68), vec3(1.0, 0.82, 0.86));
      float raft = smoothstep(0.56, 0.7, soft2(p * 0.75 + vec2(t * 0.012, 2.0))) * smoothstep(2.6, 0.7, coast) + smoothstep(0.55, 0.2, coast) * 0.55;
      water = mix(water, f.rgb, f.a * min(1.0, raft) * 0.92);
    } else if (uDrift == 2 && coast < 2.4) {
      vec4 f = flecks(p, t, 0.27, 0.5, vec3(0.86, 0.3, 0.07), vec3(0.98, 0.62, 0.12));
      float raft = smoothstep(0.58, 0.72, soft2(p * 0.7 + vec2(t * 0.012, 2.0))) * smoothstep(2.4, 0.6, coast) + smoothstep(0.5, 0.2, coast) * 0.4;
      water = mix(water, f.rgb, f.a * min(1.0, raft) * 0.9);
    } else if (uDrift == 3) {
      water += uFoam * (drops(p, t, 0.52) + drops(TURN * p + 5.3, t * 1.1, 0.71)) * 0.26;
    } else if (uDrift == 4 && coast < 1.5) {
      // La glace serre la côte, puis se défait en plaques.
      vec2 ice = floes(p * 2.4 + vec2(t * 0.006, 0.0));
      float hold = coast + (soft2(p * 0.9 + 12.0) - 0.5) * 1.25;
      float gap = mix(0.035, 0.24, smoothstep(0.25, 0.95, hold)) + ice.y * 0.05;
      float m = smoothstep(gap, gap + 0.035, ice.x) * smoothstep(1.02, 0.86, hold + ice.y * 0.24);
      float lip = smoothstep(gap + 0.09, gap + 0.03, ice.x);
      water = mix(water, mix(vec3(0.83, 0.91, 0.95), vec3(0.97, 0.99, 1.0), ice.y * 0.6 + lip * 0.4), m);
    }

    // Écume : un ourlet qui respire sur le sable, et deux vaguelettes qui viennent s'y défaire.
    if (coast > 0.95) return water;
    float breath = sin(t * 0.7 + vnoise(p * 1.1) * 7.0);
    float hem = 1.0 - smoothstep(0.1, 0.135, coast - 0.03 * breath - (vnoise(p * 3.4) - 0.5) * 0.05);
    float waves = 0.0;
    for (int i = 0; i < 2; i++) {
      float q = fract(t * 0.055 + float(i) * 0.5);
      float at = mix(0.78, 0.14, q);
      float thin = mix(0.012, 0.03, q);
      float torn = smoothstep(0.4, 0.52, vnoise(p * 1.35 + float(i) * 11.0 + floor(t * 0.055 + float(i) * 0.5) * 5.0));
      waves += smoothstep(thin, thin * 0.35, abs(d - at)) * torn * smoothstep(0.0, 0.18, q) * smoothstep(1.0, 0.86, q);
    }
    return mix(water, uFoam, max(hem * 0.96, min(1.0, waves) * 0.8));
  }
`;

/** Numéros des saisons, dans l'ordre où `seaColor` les lit. */
export const DRIFTS = { none: 0, petals: 1, leaves: 2, rain: 3, ice: 4, reef: 5 } as const;
