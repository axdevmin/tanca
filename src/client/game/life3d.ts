// Ce qui vit autour de l'île sans rien dire du jeu : ombres de nuages et mouettes ; et les dés qu'on lance.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SEA_GLSL } from '../seaGlsl';
import { Kit, lifted } from './pieces3d';

/** Ombres de nuages qui glissent sur l'eau et les terres : une seule nappe, qui assombrit ce qu'elle couvre. */
export function cloudShadows(time: { value: number }) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: time },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform float uTime; ${SEA_GLSL}
      void main() {
        vec2 p = vP * 0.16 + vec2(uTime * 0.018, uTime * 0.007);
        float c = vnoise(p) * 0.65 + vnoise(p * 2.3 + 5.0) * 0.35;
        float k = smoothstep(0.56, 0.74, c);
        gl_FragColor = vec4(mix(vec3(1.0), vec3(0.70, 0.79, 0.88), k), 1.0);
      }`,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.ZeroFactor,
    depthTest: false,
    depthWrite: false,
    transparent: true,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), m);
  mesh.position.y = 0.3;
  mesh.renderOrder = -1;
  mesh.raycast = () => {};
  return mesh;
}

const FEATHER = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });

/** Aile d'une mouette, charnière à l'origine : blanche, bout noir. */
function wing(side: 1 | -1) {
  const s = new THREE.Shape([new THREE.Vector2(0, -0.055), new THREE.Vector2(0.19, -0.075), new THREE.Vector2(0.4, 0.045), new THREE.Vector2(0.2, 0.035), new THREE.Vector2(0, 0.06)]);
  const g = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
  if (side < 0) g.scale(-1, 1, 1);
  return new Kit().add(g, (x) => new THREE.Color(Math.abs(x) > 0.3 ? '#3f4a52' : '#f4f8f8')).merge();
}

export class Gulls {
  readonly group = new THREE.Group();
  private birds: { root: THREE.Group; wings: [THREE.Mesh, THREE.Mesh]; phase: number; speed: number; lane: number }[] = [];
  /** Demi-largeurs des terres : elles volent autour, jamais au-dessus des numéros. */
  span = { x: 5, z: 5, cx: 0, cz: 0 };

  constructor() {
    const body = new Kit()
      .add(new THREE.SphereGeometry(0.065, 12, 8).scale(0.8, 0.75, 2.1), '#ffffff')
      .add(new THREE.SphereGeometry(0.05, 10, 8), '#ffffff', 0, 0.025, -0.14)
      .add(new THREE.ConeGeometry(0.018, 0.07, 6), '#f2a02c', 0, 0.018, -0.2, -Math.PI / 2)
      .merge();
    const [right, left] = [wing(1), wing(-1)];
    for (let i = 0; i < 5; i++) {
      const root = new THREE.Group();
      const wings: [THREE.Mesh, THREE.Mesh] = [new THREE.Mesh(right, FEATHER), new THREE.Mesh(left, FEATHER)];
      root.add(new THREE.Mesh(body, FEATHER), ...wings);
      root.traverse((o) => ((o.castShadow = true), (o.raycast = () => {})));
      root.scale.setScalar(1.05);
      this.birds.push({ root, wings, phase: i * 0.32 + (i > 2 ? 2.7 : 0), speed: i > 2 ? -0.1 : 0.085, lane: 0.9 + (i % 3) * 0.32 });
      this.group.add(root);
    }
  }

  update(t: number) {
    for (const [i, b] of this.birds.entries()) {
      const a = t * b.speed + b.phase;
      const rx = this.span.x + b.lane;
      const rz = this.span.z + b.lane;
      b.root.position.set(this.span.cx + Math.cos(a) * rx, 1.5 + Math.sin(t * 0.5 + i * 2) * 0.2, this.span.cz + Math.sin(a) * rz);
      const s = Math.sign(b.speed);
      b.root.rotation.set(0, Math.atan2(Math.sin(a) * rx * s, -Math.cos(a) * rz * s), -0.22 * s, 'YXZ');
      // Quelques battements, puis elles planent.
      const flap = Math.max(0, Math.sin(t * 0.45 + i * 1.7)) ** 0.5 * Math.sin(t * 9 + i) * 0.55 + 0.16;
      b.wings[0].rotation.z = flap;
      b.wings[1].rotation.z = -flap;
    }
  }
}

/** Faces d'un dé : direction de la normale quand la valeur est sur le dessus. */
const UP: Record<number, THREE.Euler> = {
  1: new THREE.Euler(0, 0, 0),
  6: new THREE.Euler(Math.PI, 0, 0),
  2: new THREE.Euler(-Math.PI / 2, 0, 0),
  5: new THREE.Euler(Math.PI / 2, 0, 0),
  3: new THREE.Euler(0, 0, Math.PI / 2),
  4: new THREE.Euler(0, 0, -Math.PI / 2),
};
const SPOTS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, 1], [-1, 1], [1, -1]],
  5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]],
  6: [[-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]],
};

export function dieMesh(red: boolean) {
  const k = new Kit().add(new RoundedBoxGeometry(1, 1, 1, 5, 0.17), red ? '#d8412c' : '#fffdf6');
  const ink = red ? '#fffdf6' : '#17343c';
  for (const v of [1, 2, 3, 4, 5, 6]) {
    // La face qui porte `v` est celle que UP[v] amène en haut.
    const back = new THREE.Quaternion().setFromEuler(UP[v]).invert();
    for (const [x, y] of SPOTS[v]) {
      const g = new THREE.CylinderGeometry(v === 1 ? 0.13 : 0.095, v === 1 ? 0.13 : 0.095, 0.02, 18).translate(x * 0.25, 0.496, y * 0.25).applyQuaternion(back);
      k.add(g, ink);
    }
  }
  const m = new THREE.Mesh(k.merge(), lifted(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32 })));
  m.castShadow = true;
  m.raycast = () => {};
  return m;
}

/** Orientation finale d'un dé qui montre `value`, un peu de travers. */
export const dieRest = (value: number, twist: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), twist).multiply(new THREE.Quaternion().setFromEuler(UP[value]));
