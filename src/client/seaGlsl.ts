/** La mer de Tanca, en GLSL : la même sous le plateau 3D et derrière le hall. */
export const SEA_GLSL = /* glsl */ `
  float hash2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
  }
  float swell(vec2 p, float t) {
    return vnoise(p * 1.5 + vec2(t * 0.16, t * 0.09)) + 0.5 * vnoise(p * 3.4 - vec2(t * 0.14, t * 0.2));
  }
  /** Teinte de l'eau (linéaire) ; coast : distance à la terre la plus proche, en côtés de case. */
  vec3 seaColor(vec2 p, float coast, float t) {
    float drift = vnoise(p * 1.3 + t * 0.07);
    float broad = vnoise(p * 0.32 + vec2(t * 0.012, 4.0));
    vec3 water = mix(vec3(0.24, 0.80, 0.69), vec3(0.025, 0.43, 0.50), smoothstep(0.0, 0.95, coast + (drift - 0.5) * 0.3));
    water = mix(water, mix(vec3(0.010, 0.205, 0.300), vec3(0.016, 0.275, 0.365), broad), smoothstep(0.75, 2.7, coast + (drift - 0.5) * 0.6));
    // Filets de lumière, vifs là où l'on voit le fond.
    float web = 1.0 - abs(vnoise(p * 3.1 + t * 0.17) - vnoise(p * 3.1 + 7.3 - t * 0.13));
    water += vec3(0.32, 0.50, 0.42) * smoothstep(0.92, 1.0, web) * mix(0.42, 0.0, smoothstep(0.0, 1.7, coast));
    // Au large, de courtes crêtes couchées par le vent, par bancs.
    vec2 q = vec2(p.x * 1.1 + vnoise(p * 0.7) * 0.5, p.y * 3.4 + vnoise(p * vec2(1.3, 0.6)) * 0.9 - t * 0.22);
    float ridge = 1.0 - abs(vnoise(q) * 2.0 - 1.0);
    float bank = smoothstep(0.42, 0.7, vnoise(p * 0.55 + vec2(t * 0.03, 9.0)));
    water = mix(water, vec3(0.55, 0.86, 0.84), smoothstep(0.93, 0.995, ridge) * smoothstep(0.58, 0.74, vnoise(q * vec2(1.9, 0.6) + 21.0)) * bank * smoothstep(1.1, 2.2, coast) * 0.5);
    // Écume : un ourlet sur le sable, puis des vagues qui s'en approchent et se défont.
    float ragged = vnoise(p * 5.0 + 3.0);
    float hem = 1.0 - smoothstep(0.1, 0.16, coast - 0.05 * sin(t * 0.9 + ragged * 5.0));
    float crest = smoothstep(0.86, 0.98, sin(coast * 13.0 + t * 0.75 + drift * 3.0));
    float wave = crest * smoothstep(0.36, 0.62, ragged) * (1.0 - smoothstep(0.3, 1.15, coast));
    return mix(water, vec3(0.94, 0.99, 0.97), max(hem * 0.92, wave * 0.66));
  }
`;
