/**
 * Rivers of lava: slabs of dark crust drifting on something very hot, with sparks rising off it. Only a
 * look: to the rules it is a stream like any other (see World.blocked), and it burns nobody.
 */
import * as THREE from 'three';
import { Rng } from '../sim/math';
import { Stream, STREAM_HALF_WIDTH, World } from '../sim/world';
import type { StreamKind } from '../sim/zones';
import { falls } from './canyon';
import { looksAt } from './zoneLooks';

/** How far to the side of a stream's course its surface is drawn: a little into the banks. */
export const SURFACE_HALF_WIDTH = STREAM_HALF_WIDTH + 0.8;
/** About how many meters of river the noise covers before it repeats. */
const NOISE_LENGTH = 14;
const SPARKS_PER_POINT = 3;

/** How hot the lava is at x: near a border with a zone that has water, it cools down. (A canyon does not cool it.) */
function heat(w: World, x: number): number {
  const mix = looksAt(w, x).filter((m) => m.zone.streams !== 'canyon');
  const all = mix.reduce((sum, m) => sum + m.weight, 0);
  return mix.reduce((sum, m) => sum + (m.look.lava ? m.weight : 0), 0) / (all || 1);
}

export class Lava {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };

  constructor(w: World, fogNear: number, fogFar: number, dot: THREE.Texture) {
    const mat = this.surface();
    for (const s of w.streams) {
      const last = s.points.length - 1;
      const eastWest = Math.abs(s.points[last].x - s.points[0].x) > Math.abs(s.points[last].z - s.points[0].z);
      // The noise fits a whole number of times (an even one: it is also drawn at half the size) along the river, so its ends meet.
      const repeats = 2 * Math.round((eastWest ? w.sizeX : w.sizeZ) / NOISE_LENGTH / 2);
      for (const part of streamParts(w, s, 'lava')) {
        const geo = ribbon(part.points, part.height);
        const uv: number[] = [];
        const hotness: number[] = [];
        part.points.forEach((p, i) => {
          const along = ((part.from + i) / last) * repeats;
          uv.push(0, along, (2 * SURFACE_HALF_WIDTH) / NOISE_LENGTH, along);
          const share = heat(w, p.x);
          hotness.push(share, share);
        });
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setAttribute('share', new THREE.Float32BufferAttribute(hotness, 1));
        this.group.add(new THREE.Mesh(keepKind(w, geo, 'lava'), mat));
      }
    }
    const fall = falls(w, 'lava', NOISE_LENGTH, (2 * SURFACE_HALF_WIDTH) / NOISE_LENGTH);
    if (fall) {
      fall.setAttribute('share', new THREE.Float32BufferAttribute(new Array(fall.getAttribute('position').count).fill(1), 1));
      this.group.add(new THREE.Mesh(fall, mat));
    }
    this.group.add(this.sparks(w, fogNear, fogFar, dot));
  }

  update(time: number) {
    this.time.value = time;
  }

  private surface(): THREE.Material {
    return new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        time: this.time,
        noise: { value: noiseTexture() },
        crust: { value: new THREE.Color(0x3a1410) },
        hot: { value: new THREE.Color(0xff4a0c) },
        core: { value: new THREE.Color(0xffc63d) },
      },
      fog: true,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        #include <fog_pars_vertex>
        attribute float share;
        varying vec2 vUv;
        varying float vShare;
        void main() {
          vUv = uv;
          vShare = share;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <fog_pars_fragment>
        uniform sampler2D noise;
        uniform float time;
        uniform vec3 crust;
        uniform vec3 hot;
        uniform vec3 core;
        varying vec2 vUv;
        varying float vShare;
        void main() {
          float across = abs(vUv.x / ${((2 * SURFACE_HALF_WIDTH) / NOISE_LENGTH).toFixed(5)} - 0.5) * 2.0;
          // The middle of the river flows faster than its sides.
          vec2 flow = vec2(0.0, fract(time * 0.02));
          float slow = texture2D(noise, vUv + flow).r;
          float swirl = texture2D(noise, vUv * 2.0 + flow * 3.0 + slow * 0.35).r;
          float heat = slow * 0.5 + swirl * 0.38 + texture2D(noise, vUv * 5.0 + flow * 5.0 + swirl * 0.3).r * 0.12;
          // It cools along the banks, and breathes a little.
          heat += 0.04 * sin(time * 0.8 + slow * 12.0) - 0.16 * across * across * across;
          // Where a zone with water begins, it has cooled to a crust.
          heat -= (1.0 - vShare) * 0.5;
          vec3 col = mix(crust, hot, smoothstep(0.38, 0.47, heat));
          col = mix(col, core, smoothstep(0.5, 0.66, heat));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
  }

  /** Sparks along the rivers, each rising a few meters and going out, over and over. */
  private sparks(w: World, fogNear: number, fogFar: number, dot: THREE.Texture): THREE.Points {
    const rng = new Rng(45);
    const at: number[] = [];
    const colors: number[] = [];
    const phase: number[] = [];
    const palette = [0xff7a2a, 0xffb04a, 0xff5a1a].map((c) => new THREE.Color(c));
    for (const s of w.streams) {
      s.points.forEach((p, i) => {
        if (w.streamKindAt(p.x) !== 'lava' || heat(w, p.x) < 0.75) return;
        for (let k = 0; k < SPARKS_PER_POINT; k++) {
          at.push(p.x + rng.range(-2.2, 2.2), s.waterY[i], p.z + rng.range(-2.2, 2.2));
          palette[rng.int(0, palette.length)].toArray(colors, colors.length);
          phase.push(rng.next());
        }
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('phase', new THREE.Float32BufferAttribute(phase, 1));
    // No fog: sparks are light added to the picture, so they fade to nothing with distance instead.
    const mat = new THREE.PointsMaterial({
      size: 0.22,
      map: dot,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.time = this.time;
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'uniform float time;\nattribute float phase;\nvoid main() {')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float life = fract(time * (0.18 + 0.14 * phase) + phase * 7.0);
          transformed.y += life * (2.0 + 2.5 * phase);
          transformed.x += sin(life * 6.0 + phase * 40.0) * 0.5 * life;
          transformed.z += cos(life * 5.0 + phase * 30.0) * 0.5 * life;`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vColor *= (1.0 - life) * (1.0 - smoothstep(${fogNear.toFixed(1)}, ${(fogFar * 0.8).toFixed(1)}, -mvPosition.z));`,
        );
    };
    return new THREE.Points(geo, mat);
  }
}

/**
 * The stretches of a stream of one kind; `from` is where each starts along it. In a world of one zone: all of it or nothing.
 * Elsewhere they run on a little way into the next zone: cut them off at the border with keepKind.
 */
export function streamParts(w: World, s: Stream, kind: StreamKind): { from: number; points: Stream['points']; height: number[] }[] {
  const parts: { from: number; points: Stream['points']; height: number[] }[] = [];
  const is = s.points.map((p) => w.streamKindAt(p.x) === kind);
  const near = is.map((_, i) => [-2, -1, 0, 1, 2].some((k) => is[i + k]));
  for (let i = 0; i < near.length; i++) {
    if (!near[i]) continue;
    const from = i;
    while (i + 1 < near.length && near[i + 1]) i++;
    parts.push({ from, points: s.points.slice(from, i + 1), height: s.waterY.slice(from, i + 1) });
  }
  return parts;
}

/** What is left of a shape in the zones with streams of this kind: cut off along the borders. */
export function keepKind(w: World, geo: THREE.BufferGeometry, kind: StreamKind): THREE.BufferGeometry {
  if (!w.mixed) return geo;
  const flat = geo.index ? geo.toNonIndexed() : geo;
  const names = Object.keys(flat.attributes);
  const sizes = names.map((n) => flat.getAttribute(n).itemSize);
  const out: number[][] = names.map(() => []);
  // A corner is all its attributes in a row; x comes first.
  const offset = sizes.map((_, i) => sizes.slice(0, i).reduce((a, b) => a + b, 0));
  const xAt = offset[names.indexOf('position')];
  const corner = (i: number) => names.flatMap((n, a) => Array.from({ length: sizes[a] }, (_, c) => flat.getAttribute(n).array[i * sizes[a] + c]));
  /** The part of a polygon on one side of a line of constant x. */
  const side = (poly: number[][], x: number, sign: number) =>
    poly.flatMap((p, i) => {
      const q = poly[(i + 1) % poly.length];
      const [dp, dq] = [(p[xAt] - x) * sign, (q[xAt] - x) * sign];
      const here = dp >= 0 ? [p] : [];
      return dp >= 0 === dq >= 0 ? here : [...here, p.map((c, k) => c + ((q[k] - c) * dp) / (dp - dq))];
    });
  for (let i = 0; i < flat.getAttribute('position').count; i += 3) {
    let rest = [corner(i), corner(i + 1), corner(i + 2)];
    const xs = rest.map((p) => p[xAt]);
    const strip = (x: number) => Math.round(x / w.stripWidth);
    for (let k = strip(Math.min(...xs)); k <= strip(Math.max(...xs)); k++) {
      const border = (k + 0.5) * w.stripWidth;
      const poly = side(rest, border, -1);
      rest = side(rest, border, 1);
      if (poly.length < 3 || w.streamKindAt(k * w.stripWidth) !== kind) continue;
      for (let c = 2; c < poly.length; c++) {
        for (const p of [poly[0], poly[c - 1], poly[c]]) out.forEach((list, a) => list.push(...p.slice(offset[a], offset[a] + sizes[a])));
      }
    }
  }
  const cut = new THREE.BufferGeometry();
  names.forEach((n, a) => cut.setAttribute(n, new THREE.Float32BufferAttribute(out[a], sizes[a])));
  return cut;
}

/** A strip along a stream's course, at the height of its surface. */
export function ribbon(points: { x: number; z: number }[], height: number[]): THREE.BufferGeometry {
  const half = SURFACE_HALF_WIDTH;
  const verts: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const l = Math.hypot(tx, tz) || 1;
    const nx = -tz / l;
    const nz = tx / l;
    const p = points[i];
    const y = height[i];
    verts.push(p.x + nx * half, y, p.z + nz * half, p.x - nx * half, y, p.z - nz * half);
    if (i > 0) {
      const k = i * 2;
      idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Cloudy noise, 0 to 1, that repeats seamlessly. */
function noiseTexture(): THREE.Texture {
  const n = 128;
  const rng = new Rng(46);
  const sum = new Float32Array(n * n);
  for (const [cells, weight] of [[4, 0.5], [8, 0.3], [16, 0.2]]) {
    const at = Array.from({ length: cells * cells }, () => rng.next());
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = (i / n) * cells;
        const y = (j / n) * cells;
        const x0 = Math.floor(x);
        const y0 = Math.floor(y);
        const ease = (t: number) => t * t * (3 - 2 * t);
        const v = (a: number, b: number) => at[(b % cells) * cells + (a % cells)];
        const top = THREE.MathUtils.lerp(v(x0, y0), v(x0 + 1, y0), ease(x - x0));
        const low = THREE.MathUtils.lerp(v(x0, y0 + 1), v(x0 + 1, y0 + 1), ease(x - x0));
        sum[j * n + i] += weight * THREE.MathUtils.lerp(top, low, ease(y - y0));
      }
    }
  }
  const data = new Uint8Array(n * n * 4);
  sum.forEach((s, i) => data.fill(Math.round(s * 255), i * 4, i * 4 + 4));
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
