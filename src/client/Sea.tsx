import { useEffect, useRef } from 'react';
import { SEA_GLSL } from './seaGlsl';

const FRAG = `precision highp float; uniform vec2 uSize; uniform float uTime; uniform float uUnit; ${SEA_GLSL}
void main() {
  vec2 p = vec2(gl_FragCoord.x, -gl_FragCoord.y) / uUnit;
  // Un haut-fond dans le coin : l'eau s'y éclaircit, sans jamais gêner la lecture.
  float shoal = length(vec2((gl_FragCoord.x / uUnit) - uSize.x / uUnit * 0.96, (uSize.y - gl_FragCoord.y) / uUnit)) - 0.4;
  vec3 c = seaColor(p, 1.25 + shoal * 0.42, uTime);
  gl_FragColor = vec4(pow(c * 0.82, vec3(1.0 / 2.2)), 1.0);
}`;

/** La mer derrière le hall et les salons : la même que sous le plateau. Une couleur unie la remplace si WebGL manque. */
export function Sea() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const gl = c.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
    if (!gl) return;
    const prog = gl.createProgram()!;
    for (const [type, src] of [
      [gl.VERTEX_SHADER, 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }'],
      [gl.FRAGMENT_SHADER, FRAG],
    ] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(prog, 0, 'a');
    gl.vertexAttribPointer(gl.getAttribLocation(prog, 'a'), 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const [uSize, uTime, uUnit] = [u('uSize'), u('uTime'), u('uUnit')];
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let last = 0;
    const draw = (now: number) => {
      raf = calm ? 0 : requestAnimationFrame(draw);
      // 30 images par seconde et demi-définition : c'est un fond, il ne doit rien coûter.
      if (document.hidden || (last && now - last < 32)) return;
      last = now;
      const [w, h] = [Math.ceil(innerWidth * 0.75), Math.ceil(innerHeight * 0.75)];
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
        gl.viewport(0, 0, w, h);
      }
      gl.uniform2f(uSize, w, h);
      gl.uniform1f(uTime, now / 1000);
      gl.uniform1f(uUnit, 62 * 0.75);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    draw(performance.now());
    const again = () => calm && draw(performance.now() + 1e3);
    addEventListener('resize', again);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', again);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, []);
  return <canvas ref={ref} className="sea" aria-hidden="true" />;
}
