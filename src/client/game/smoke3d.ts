// Fumée des cheminées : un seul nuage de points pour tout le plateau, animé par la carte graphique.

import * as THREE from 'three';
import { LIFT } from './pieces3d';

const PUFFS = 4;

export class Smoke {
  readonly points: THREE.Points;
  private uniforms = { uTime: { value: 0 }, uScale: { value: 1 } };

  /** Au moins une cheminée fume. */
  lit = false;

  constructor(color = '#fffaf2', size = 1) {
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float phase;
        uniform float uTime, uScale;
        varying float vAlpha;
        void main() {
          float k = fract(uTime * 0.16 + phase);
          vec3 p = position;
          p.y += k * 0.42;
          p.x += k * 0.12 + sin(k * 7.0 + phase * 20.0) * 0.022;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          // Même avance que les pièces, sinon leur toit la cacherait.
          vec4 front = projectionMatrix * vec4(mv.xy, mv.z + ${LIFT.toFixed(2)}, 1.0);
          gl_Position.z = front.z / front.w * gl_Position.w;
          gl_PointSize = (0.07 + k * 0.17) * ${size.toFixed(2)} * uScale / -mv.z;
          vAlpha = smoothstep(0.0, 0.14, k) * (1.0 - k) * 0.62;
        }`,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(${new THREE.Color(color).toArray().map((c) => c.toFixed(3)).join(', ')}, vAlpha * smoothstep(1.0, 0.15, d));
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(new THREE.BufferGeometry(), material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  /** Remplace les cheminées qui fument. */
  setFlues(flues: THREE.Vector3[]) {
    const pos: number[] = [];
    const phase: number[] = [];
    flues.forEach((f, i) => {
      for (let j = 0; j < PUFFS; j++) {
        pos.push(f.x, f.y, f.z);
        phase.push((j / PUFFS + i * 0.377) % 1);
      }
    });
    this.points.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('phase', new THREE.Float32BufferAttribute(phase, 1));
    this.points.geometry = g;
    this.lit = this.points.visible = flues.length > 0;
  }

  /** `scale` : pixels par unité à une distance de 1. */
  update(time: number, scale: number) {
    this.uniforms.uTime.value = time;
    this.uniforms.uScale.value = scale;
  }
}
