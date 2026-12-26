/**
 * What each zone looks like, so you can tell where you are by looking around: the start is a bright
 * spring day, the average zone a desert cut by canyons, and the warzone a frozen forest cut by
 * rivers of lava. Only colours, light and things in the air: the shape of the land is part of the rules (see sim/zones.ts).
 */
import * as THREE from 'three';
import { Rng } from '../sim/math';
import type { World } from '../sim/world';
import type { Zone } from '../sim/zones';

export interface ZoneLook {
  sky: number;
  fogNear: number;
  fogFar: number;
  /** Light from above and from the ground, and the sun: where it stands, seen from the player. */
  skyLight: number;
  groundLight: number;
  skyPower: number;
  sun: number;
  sunPower: number;
  sunAt: [number, number, number];
  grass: number;
  lush: number;
  dry: number;
  rock: number;
  mud: number;
  bed: number;
  water: number;
  waterShine: number;
  trunk: number;
  blossom: number[];
  /** Tree crowns come in these colours. */
  leaves: number[];
  bush: number;
  /** Bushes in several colours, instead of all in the one above. */
  bushes?: number[];
  boulder: number;
  tuft: number;
  tufts: number;
  /** Land, water and trees on the maps. */
  map: { land: [number, number, number]; water: [number, number, number]; tree: string };
  /** What floats through the air: colours, how fast it falls (negative: rises), how big, and how much of it. */
  air?: { colors: number[]; fall: number; size: number; count: number; glow?: boolean };
  clouds?: number;
  /** The tint of the ghostly world behind you, close to the sky. */
  veil: number;
  /** Snow on top of trees, bushes and boulders, in these colours: what is under it keeps its own. */
  snow?: number[];
  /** Ice crystals of this colour around the bigger boulders. */
  crystals?: number;
  /** Lava in the streams instead of water, and the colour it casts on its banks. */
  lava?: { glow: number };
  /** A desert: its own plants (see desert.ts), green ground around the groves, and hills in layers of colour. */
  desert?: {
    /** The ground of an oasis. */
    oasis: number;
    /** The layers of rock that show on the higher ground, from low to high, over and over. */
    layers: number[];
    bark: number;
    acacia: number[];
    palmBark: number;
    palm: number[];
    cactus: number[];
    cactusFlower: number[];
    pillar: number[];
  };
  /** The bridges, if they are not of wood. */
  bridge?: { deck: number; rail: number };
}

const PLAIN_LOOK: ZoneLook = {
  sky: 0xa9d6f5,
  fogNear: 70,
  fogFar: 230,
  skyLight: 0xdff1ff,
  groundLight: 0x4f6b2f,
  skyPower: 1.4,
  sun: 0xfff2d6,
  sunPower: 2.2,
  sunAt: [30, 50, 20],
  grass: 0x7cb350,
  lush: 0x5e9a3e,
  dry: 0xa7b85a,
  rock: 0x8c8577,
  mud: 0x9c8a5e,
  bed: 0x6f6650,
  water: 0x3f8fd0,
  waterShine: 0x99ccff,
  trunk: 0x6b4a2b,
  blossom: [0xf6c4d8],
  leaves: [0x3f7a35],
  bush: 0x2f6b2a,
  boulder: 0x8f8b82,
  tuft: 0x5c9a3c,
  tufts: 14000,
  veil: 0xd3e2ec,
  map: { land: [110, 165, 75], water: [63, 143, 208], tree: 'rgba(30,70,30,0.5)' },
};

const LOOKS: Record<Exclude<Zone['id'], 'mixed'>, ZoneLook> = {
  plain: PLAIN_LOOK,
  start: {
    ...PLAIN_LOOK,
    sky: 0x9edcff,
    fogNear: 100,
    fogFar: 290,
    skyPower: 1.6,
    sun: 0xfff6dc,
    sunPower: 2.5,
    sunAt: [22, 58, 16],
    grass: 0x8fd05a,
    lush: 0x72bd4a,
    dry: 0xc3d866,
    water: 0x45b4e6,
    waterShine: 0xd6f2ff,
    trunk: 0x80583a,
    blossom: [0xffc4dc, 0xffdbe8, 0xfff1f5, 0xffb3cf],
    leaves: [0x5fae45, 0x73bf50],
    bush: 0x3f8f38,
    boulder: 0xb3aea2,
    tuft: 0x74bf48,
    map: { land: [132, 196, 88], water: [72, 180, 230], tree: 'rgba(235,140,175,0.6)' },
    air: { colors: [0xffd3e4, 0xffffff], fall: 0.5, size: 0.13, count: 130 },
    clouds: 26,
  },
  average: {
    ...PLAIN_LOOK,
    sky: 0xf6d9ae,
    fogNear: 75,
    fogFar: 235,
    skyLight: 0xffeed6,
    groundLight: 0xa8683c,
    skyPower: 1.35,
    sun: 0xffd9a0,
    sunPower: 2.4,
    sunAt: [44, 36, 14],
    grass: 0xe6c088,
    lush: 0xdcb074,
    dry: 0xdfa468,
    rock: 0xb3603a,
    mud: 0xb3603a,
    bed: 0x8a4a2e,
    trunk: 0x7a5a3c,
    // (The colours on the maps: what they look like is in `desert`.)
    blossom: [0x5f8a4a],
    leaves: [0x7f9440],
    bush: 0x8f9a5c,
    bushes: [0x8f9a5c, 0xa3a566, 0x7d8c50, 0xb3a45c],
    boulder: 0xb96a42,
    tuft: 0xb5a14c,
    veil: 0xf3dfc0,
    map: { land: [218, 172, 104], water: [104, 46, 30], tree: 'rgba(80,115,45,0.6)' },
    air: { colors: [0xf0cf98, 0xe3b476], fall: 0.12, size: 0.07, count: 170 },
    desert: {
      oasis: 0x9aa64c,
      layers: [0xcf7a48, 0xe6b27a, 0xc06a40],
      bark: 0x8c6a4a,
      acacia: [0x7f9440, 0x6d8538, 0x8f9e48],
      palmBark: 0x9a7650,
      palm: [0x5f9a42, 0x74a84a, 0x528a3e],
      cactus: [0x5f8f52, 0x6d9a58, 0x54824c],
      cactusFlower: [0xff8fb0, 0xffe08a, 0xffffff],
      pillar: [0xb85a34, 0xdd9560, 0xa04a2c],
    },
  },
  warzone: {
    ...PLAIN_LOOK,
    sky: 0x9db8de,
    fogNear: 30,
    fogFar: 135,
    skyLight: 0xcfe0ff,
    groundLight: 0x8a7f98,
    skyPower: 2.1,
    sun: 0xffe6d2,
    sunPower: 2.2,
    sunAt: [48, 30, -18],
    grass: 0xd3e0ee,
    lush: 0xa9c8e0,
    dry: 0xeef4fb,
    rock: 0x5d7088,
    mud: 0x2c262c,
    bed: 0x2a1512,
    trunk: 0x3b3236,
    leaves: [0x35707a],
    bush: 0x437c80,
    boulder: 0x56657a,
    tuft: 0xb9d3e6,
    tufts: 6000,
    veil: 0xb4c4da,
    map: { land: [168, 187, 208], water: [240, 92, 28], tree: 'rgba(50,85,100,0.55)' },
    air: { colors: [0xffffff, 0xe6f1ff], fall: 0.9, size: 0.09, count: 260 },
    snow: [0xffffff, 0xeaf2fb, 0xdce8f5],
    crystals: 0x6fd8ff,
    lava: { glow: 0xff6a20 },
    bridge: { deck: 0x4d4a58, rail: 0x35323f },
  },
};

/** A zone's look. (A mixed world has the looks of its strips: see looksAt; on its own it looks average.) */
export const lookOf = (zone: Zone): ZoneLook => LOOKS[zone.id === 'mixed' ? 'average' : zone.id];

/** The looks of the zones at this x, with their shares: near a border, of both (see World.mixAt). */
export function looksAt(w: World, x: number): { look: ZoneLook; zone: Zone; weight: number }[] {
  return w.mixAt(x).map(({ strip, weight }) => ({ look: lookOf(w.strips[strip]), zone: w.strips[strip], weight }));
}

/** How much of the streams at x is lava: all or none of it, but for near a border with a zone that has none. */
export const lavaShare = (w: World, x: number): number => looksAt(w, x).reduce((sum, m) => sum + (m.look.lava ? m.weight : 0), 0);

/** How much of the land at x is desert. */
export const desertShare = (w: World, x: number): number => looksAt(w, x).reduce((sum, m) => sum + (m.look.desert ? m.weight : 0), 0);

/** One of the zones' looks at x, for a single thing there: near a border drawn by share, so the zones fade into each other. */
export function lookFor(w: World, x: number, rng: Rng): ZoneLook {
  const mix = looksAt(w, x);
  let r = rng.next();
  for (const m of mix) if ((r -= m.weight) <= 0) return m.look;
  return mix[mix.length - 1].look;
}

/** A colour of the looks at x, blended by their shares. */
export function blendColor(w: World, x: number, pick: (l: ZoneLook) => number, out = new THREE.Color()): THREE.Color {
  const mix = looksAt(w, x);
  if (mix.length === 1) return out.set(pick(mix[0].look));
  const c = new THREE.Color();
  out.setRGB(0, 0, 0);
  for (const { look, weight } of mix) {
    c.set(pick(look));
    out.r += c.r * weight;
    out.g += c.g * weight;
    out.b += c.b * weight;
  }
  return out;
}

/** The sky, fog and light for someone at x: the looks there blended (lists and flags from the larger share). */
export function blendLook(w: World, x: number): ZoneLook {
  const mix = looksAt(w, x);
  const main = mix.reduce((a, b) => (b.weight > a.weight ? b : a)).look;
  if (mix.length === 1) return main;
  const num = (pick: (l: ZoneLook) => number) => mix.reduce((sum, m) => sum + pick(m.look) * m.weight, 0);
  const col = (pick: (l: ZoneLook) => number) => blendColor(w, x, pick).getHex();
  return {
    ...main,
    sky: col((l) => l.sky),
    fogNear: num((l) => l.fogNear),
    fogFar: num((l) => l.fogFar),
    skyLight: col((l) => l.skyLight),
    groundLight: col((l) => l.groundLight),
    skyPower: num((l) => l.skyPower),
    sun: col((l) => l.sun),
    sunPower: num((l) => l.sunPower),
    sunAt: [0, 1, 2].map((i) => num((l) => l.sunAt[i])) as [number, number, number],
    veil: col((l) => l.veil),
  };
}

/** Land and water on the map at x, blended like the land. */
export function mapColorsAt(w: World, x: number): { land: [number, number, number]; water: [number, number, number] } {
  const mix = looksAt(w, x);
  const blend = (pick: (l: ZoneLook) => [number, number, number]) =>
    [0, 1, 2].map((i) => mix.reduce((sum, m) => sum + pick(m.look)[i] * m.weight, 0)) as [number, number, number];
  return { land: blend((l) => l.map.land), water: blend((l) => l.map.water) };
}

/** Half the size of the box around the viewer that petals, leaves or snow float in. */
const AIR_BOX = 22;
const AIR_HEIGHT = 12;

/** Petals, leaves or snow floating around the viewer. They stay in a box that moves along, wrapping around its sides. */
export class ZoneAir {
  readonly points: THREE.Points;
  private readonly pos: THREE.BufferAttribute;
  private readonly sway: Float32Array;
  private readonly fall: number;

  constructor(air: NonNullable<ZoneLook['air']>, texture: THREE.Texture) {
    const rng = new Rng(77);
    const at = new Float32Array(air.count * 3);
    const colors = new Float32Array(air.count * 3);
    this.sway = new Float32Array(air.count);
    this.fall = air.fall;
    const c = new THREE.Color();
    for (let i = 0; i < air.count; i++) {
      at.set([rng.range(-AIR_BOX, AIR_BOX), rng.range(0, AIR_HEIGHT), rng.range(-AIR_BOX, AIR_BOX)], i * 3);
      c.set(air.colors[i % air.colors.length]).toArray(colors, i * 3);
      this.sway[i] = rng.range(0, Math.PI * 2);
    }
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(at, 3);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: air.size * 2,
        map: texture,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: air.glow ? THREE.AdditiveBlending : THREE.NormalBlending,
      }),
    );
    this.points.frustumCulled = false;
  }

  /** Moves everything on by dt, in the box around a point. */
  update(dt: number, time: number, center: THREE.Vector3) {
    const around = (x: number, c: number) => c + ((((x - c + AIR_BOX) % (2 * AIR_BOX)) + 2 * AIR_BOX) % (2 * AIR_BOX)) - AIR_BOX;
    const low = center.y - 3;
    for (let i = 0; i < this.sway.length; i++) {
      const s = this.sway[i];
      const x = this.pos.getX(i) + (0.5 + Math.sin(time * 1.3 + s) * 0.7) * dt;
      const z = this.pos.getZ(i) + Math.cos(time * 0.9 + s) * 0.6 * dt;
      const y = this.pos.getY(i) - this.fall * (0.7 + 0.3 * Math.sin(s * 5)) * dt;
      this.pos.setXYZ(i, around(x, center.x), low + ((((y - low) % AIR_HEIGHT) + AIR_HEIGHT) % AIR_HEIGHT), around(z, center.z));
    }
    this.pos.needsUpdate = true;
  }
}

/** A round, soft dot. */
export function dotTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(16, 16, 4, 16, 16, 15);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
