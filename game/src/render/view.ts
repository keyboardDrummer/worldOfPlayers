import * as THREE from 'three';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Rng, Vec2, angleDiff, dist, heading, nearCopy, sub, wrapDelta } from '../sim/math';
import {
  ARROW_LAUNCH_HEIGHT,
  ARROW_SPEED,
  Arrow,
  BOW_DRAW,
  BallField,
  BALL_RESERVE,
  CATAPULT_DRAW,
  Flower,
  PICK_TIME,
  Pigeon,
  Player,
  Sim,
  Totem,
  TotemKind,
  pigeonAt,
} from '../sim/sim';
import { Arena, Bridge, STREAM_HALF_WIDTH, World } from '../sim/world';
import { COSMETICS, Outfit, SLOTS } from '../sim/cosmetics';
import { buildCosmetic, displayModel } from './cosmetics';

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

interface PlayerView {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  label: HTMLDivElement;
  pickBar: HTMLDivElement;
  bob: number;
  blink: number;
  eyes: THREE.Mesh[];
  sword: THREE.Object3D;
  bow: THREE.Object3D;
  shield: THREE.Object3D;
  catapult: THREE.Object3D;
  /** Little devil horns or an angel halo, worn during a quest. */
  horns: THREE.Object3D;
  halo: THREE.Object3D;
  ghost: boolean;
  /** Time left on the follow-through after a sword strike. */
  follow: number;
  wasSwinging: boolean;
  /** Which combo step the current or last swing is. */
  swingStep: number;
  trail: THREE.Mesh;
  nocked: THREE.Object3D;
  labelObj: CSS2DObject;
  labelHtml: string;
  /** Drawn heading and speed, eased toward the simulated ones. */
  yaw: number;
  speed: number;
  /** Whether this character casts shadows (only those near the camera do). */
  shadows: boolean;
  /** The little sprout on top of the head; a hat hides it. */
  sprout: THREE.Object3D;
  /** What the model is dressed in now, and the clothes' models. */
  outfitKey: string;
  outfit: THREE.Object3D[];
  flappers: { obj: THREE.Object3D; side: number }[];
}

interface ShopView {
  group: THREE.Group;
  sign: THREE.Object3D;
  display: THREE.Group;
  beacon: THREE.Mesh;
  /** Which item the stall shows off now, and since when. */
  showing: number;
  shownAt: number;
}

/** The shops' colour: a ghostly violet. */
export const SHOP_COLOR = 0xc77dff;

/** Which sport a game totem stands for. */
type Sport = 'flowers' | 'pigeons';

interface HuntMarker {
  group: THREE.Group;
  ring: THREE.Mesh;
  /** A glowing band around the pedestal in the game's state colour. */
  band: THREE.Mesh;
  /** What sits on top (the bouquet or the pigeon): it moves a little, so it looks alive. */
  sway: THREE.Object3D;
  beacon: THREE.Mesh;
  boundary: THREE.Mesh | null;
  arenaId: number;
}

/** A keep-up ball in flight and its shadow on the ground. */
interface BallView {
  ball: THREE.Group;
  shadow: THREE.Mesh;
}

/** Keep-up posts: violet when free, magenta during a rally, grey while resting. */
const KEEPUP_COLORS = { free: 0xb388ff, rally: 0xff4fd8, rest: 0x999999 };

interface TotemView {
  group: THREE.Group;
  spin: THREE.Group;
  beacon: THREE.Mesh;
  kind: TotemKind;
}

const QUEST_LOOK = {
  horn: new THREE.ConeGeometry(0.075, 0.28, 8),
  hornMat: new THREE.MeshLambertMaterial({ color: 0xd8262a, emissive: 0x5a0808 }),
  halo: new THREE.TorusGeometry(0.24, 0.035, 8, 24),
  haloMat: new THREE.MeshBasicMaterial({ color: 0xffd54a }),
};

const TOTEM_LOOK: Record<TotemKind, { stone: number; glow: number; label: string }> = {
  devil: { stone: 0x7a2a2a, glow: 0xff3b30, label: 'Devil totem' },
  angel: { stone: 0xf2efe6, glow: 0xffd54a, label: 'Angel totem' },
  revive: { stone: 0x7fa6b8, glow: 0x5ff0ff, label: 'Revival totem' },
};

const GHOST_MAT = new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.38, depthWrite: false });
const PARTICLE_GEO = new THREE.BoxGeometry(0.09, 0.09, 0.02);
const SLASH_GEO = {
  // A curved ribbon around the player, flat for slashes and upright for the overhead.
  flat: new THREE.RingGeometry(0.7, 2.1, 24, 1, -Math.PI / 2 - 1.1, 2.2),
  overhead: new THREE.RingGeometry(0.7, 2.7, 24, 1, -0.7, 2.4),
};
const SLASH_MAT = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.6,
  side: THREE.DoubleSide,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
/** The colours of a pigeon shoot's marker: free, running, resting. */
export const SHOOT_COLORS = { free: 0x6ab7ff, running: 0xff9f40, resting: 0x999999 };

/**
 * How far up the shot goes for a camera pitch: level with the default view, up
 * when the camera looks up (negative pitch), a little down when it looks down.
 */
export const AIM_LEVEL_PITCH = 0.42;
export const aimElevation = (cameraPitch: number) => Math.max(-0.25, Math.min(1.35, AIM_LEVEL_PITCH - cameraPitch));
/** The lowest the camera goes: below this it stays put and tilts up instead, so it never digs into the ground. */
const CAMERA_LOW_PITCH = 0.1;

const PIGEON_LOOK = {
  body: new THREE.SphereGeometry(0.17, 12, 10),
  head: new THREE.SphereGeometry(0.1, 10, 8),
  beak: new THREE.ConeGeometry(0.025, 0.08, 6),
  wing: new THREE.SphereGeometry(0.15, 10, 6),
  tail: new THREE.BoxGeometry(0.12, 0.02, 0.16),
  eye: new THREE.SphereGeometry(0.018, 6, 4),
  grey: new THREE.MeshLambertMaterial({ color: 0x9aa3b0 }),
  dark: new THREE.MeshLambertMaterial({ color: 0x6a7280 }),
  neck: new THREE.MeshLambertMaterial({ color: 0x5e8f7d, emissive: 0x2a2a55, emissiveIntensity: 0.4 }),
  beakMat: new THREE.MeshLambertMaterial({ color: 0xe0a25a }),
};

interface PigeonView {
  root: THREE.Group;
  wings: THREE.Object3D[];
  shown: number;
}

const ARROW_GEO = {
  shaft: new THREE.CylinderGeometry(0.02, 0.02, 0.8, 5),
  tip: new THREE.ConeGeometry(0.05, 0.15, 6),
  shaftMat: new THREE.MeshLambertMaterial({ color: 0x8a6a42 }),
  tipMat: new THREE.MeshLambertMaterial({ color: 0x555555 }),
};

const STONE_GEO = new THREE.DodecahedronGeometry(0.07, 0);
const STONE_MAT = new THREE.MeshLambertMaterial({ color: 0x8a8578 });

/** A pigeon model facing +z, about 0.5 m long, with its wings on pivots for flapping. */
function buildPigeon(): { root: THREE.Group; wings: THREE.Object3D[] } {
  const root = new THREE.Group();
  const L = PIGEON_LOOK;
  const body = new THREE.Mesh(L.body, L.grey);
  body.scale.set(1, 0.9, 1.35);
  const head = new THREE.Mesh(L.head, L.dark);
  head.position.set(0, 0.15, 0.17);
  const neck = new THREE.Mesh(L.head, L.neck);
  neck.scale.setScalar(0.9);
  neck.position.set(0, 0.08, 0.13);
  const beak = new THREE.Mesh(L.beak, L.beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.14, 0.29);
  const tail = new THREE.Mesh(L.tail, L.dark);
  tail.position.set(0, 0.02, -0.27);
  tail.rotation.x = -0.25;
  root.add(body, neck, head, beak, tail);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(L.eye, EYE_MAT);
    eye.position.set(0.07 * side, 0.18, 0.23);
    root.add(eye);
  }
  const wings: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.1 * side, 0.06, 0);
    const wing = new THREE.Mesh(L.wing, L.dark);
    wing.scale.set(1.5, 0.18, 0.9);
    wing.position.x = 0.17 * side;
    pivot.add(wing);
    root.add(pivot);
    wings.push(pivot);
  }
  return { root, wings };
}

const BOUQUET_COLORS = [0xff5fa2, 0xffd23f, 0xb084ff, 0xff7b39, 0xffffff, 0x6ad1ff];

/** A big flower for the flower hunt's totem: a stem, a ring of petals and a yellow heart. */
function bigFlower(color: number, stemLength: number): THREE.Group {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, stemLength, 6), lambert(0x3c8a2e));
  stem.position.y = stemLength / 2;
  g.add(stem);
  const petalMat = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.25 });
  const petal = new THREE.SphereGeometry(0.13, 10, 8);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = new THREE.Mesh(petal, petalMat);
    p.position.set(Math.sin(a) * 0.15, stemLength, Math.cos(a) * 0.15);
    p.scale.set(1, 0.45, 1);
    g.add(p);
  }
  const heart = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), lambert(0xffe066));
  heart.position.y = stemLength + 0.03;
  g.add(heart);
  return g;
}

function makeBeacon(color: number, radius: number) {
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 120, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  beacon.position.y = 60;
  return beacon;
}

const SKIN_TONES = [0xffdcc2, 0xf3c39b, 0xd99f74, 0xb57a52, 0x8a5a3c, 0xf7cfae];
const HAIR_COLORS = [0x4a3020, 0x2b1d14, 0xc98b3c, 0xe8c66a, 0x9c4a2a, 0x3a3a46, 0xd96a5a];

/** Shared geometry for the round, chunky characters. */
const CHAR_GEO = {
  head: new THREE.SphereGeometry(0.4, 20, 16),
  hair: new THREE.SphereGeometry(0.42, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42),
  tuft: new THREE.SphereGeometry(0.13, 10, 8),
  eye: new THREE.SphereGeometry(0.055, 10, 8),
  shine: new THREE.SphereGeometry(0.018, 6, 4),
  cheek: new THREE.CircleGeometry(0.075, 14),
  smile: new THREE.TorusGeometry(0.07, 0.016, 6, 14, Math.PI),
  body: new THREE.CapsuleGeometry(0.27, 0.22, 6, 14),
  limb: new THREE.CapsuleGeometry(0.085, 0.2, 4, 8),
  hand: new THREE.SphereGeometry(0.09, 10, 8),
  shoe: new THREE.SphereGeometry(0.11, 10, 8),
  stem: new THREE.CylinderGeometry(0.012, 0.016, 0.16, 5),
  leaf: new THREE.SphereGeometry(0.06, 8, 6),
};
const EYE_MAT = new THREE.MeshBasicMaterial({ color: 0x2a1d1a });
const SHINE_MAT = new THREE.MeshBasicMaterial({ color: 0xffffff });
const CHEEK_MAT = new THREE.MeshBasicMaterial({ color: 0xff8fa3, transparent: true, opacity: 0.55, depthWrite: false });
const LEAF_MAT = new THREE.MeshLambertMaterial({ color: 0x5fbf4a });

interface FlowerView {
  root: THREE.Group;
  sparkle: THREE.Sprite | null;
  shown: number; // 0..1 fade
  trampled: boolean;
}

/** Draws the simulation with three.js. Owns no game state. */
export class WorldView {
  readonly renderer: THREE.WebGLRenderer;
  readonly labels: CSS2DRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 600);
  cameraYaw = Math.PI;
  cameraPitch = 0.42;
  cameraDistance = 9;

  private players = new Map<number, PlayerView>();
  private flowers = new Map<number, FlowerView>();
  private sun!: THREE.DirectionalLight;
  private markers: HuntMarker[] = [];
  private fieldMarkers: HuntMarker[] = [];
  /** The balls piled on each keep-up post: one goes each time the post hands one out. */
  private fieldPiles: THREE.Object3D[][] = [];
  private ballViews: BallView[] = [];
  private totemViews = new Map<number, TotemView>();
  private arrowViews: THREE.Group[] = [];
  private pigeonViews = new Map<number, PigeonView>();
  private shootMarkers: HuntMarker[] = [];
  private shopViews = new Map<number, ShopView>();
  /** The crosshair, shown while holding a bow or a catapult. */
  private crosshair: HTMLDivElement;
  private particles: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number; max: number; gravity: number }[] = [];
  private seenEventSeq = 0;
  private senseBeam!: THREE.Mesh;
  private sparkleTexture = makeSparkleTexture();
  private flowerParts = {
    stem: new THREE.CylinderGeometry(0.025, 0.03, 0.4, 5),
    petal: new THREE.SphereGeometry(0.09, 8, 6),
    center: new THREE.SphereGeometry(0.07, 8, 6),
    stemMat: new THREE.MeshLambertMaterial({ color: 0x3c8a2e }),
    centerMat: new THREE.MeshLambertMaterial({ color: 0xffe066 }),
  };
  private trampledMat = new THREE.MeshLambertMaterial({ color: 0x6b5b3a });
  /** Tree crowns and boulders as spheres, so the camera can avoid ending up behind one. */
  private occluders: { c: THREE.Vector3; r: number }[] = [];
  /**
   * The map wraps around, so things are drawn at their copy nearest the viewer,
   * and the landscape is drawn nine times, in a 3 x 3 grid around the map.
   */
  private focus: Vec2 = { x: 0, z: 0 };
  private landscape = new THREE.Group();

  constructor(
    container: HTMLElement,
    private readonly sim: Sim,
    private readonly viewer: Player,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);
    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'labels';
    container.appendChild(this.labels.domElement);
    this.buildStatic(sim.world);
    this.crosshair = document.createElement('div');
    this.crosshair.className = 'crosshair';
    container.appendChild(this.crosshair);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  get canvas() {
    return this.renderer.domElement;
  }

  /** Where to draw something: its copy on the wrap-around map nearest the viewer. */
  private near(p: Vec2): Vec2 {
    return nearCopy(p, this.focus);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---- static world --------------------------------------------------------

  private buildStatic(w: World) {
    const s = this.scene;
    s.background = new THREE.Color(0xa9d6f5);
    s.fog = new THREE.Fog(0xa9d6f5, 70, 230);

    s.add(new THREE.HemisphereLight(0xdff1ff, 0x4f6b2f, 1.4));
    this.sun = new THREE.DirectionalLight(0xfff2d6, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -40;
    sc.right = sc.top = 40;
    sc.far = 200;
    this.sun.shadow.bias = -0.0005;
    s.add(this.sun, this.sun.target);

    // The landscape is built once and drawn as a 3 x 3 grid of copies: the map wraps
    // around, so past every edge you see the other side of the map continue seamlessly.
    const land = this.landscape;
    land.add(this.buildTerrain(w));
    land.add(this.buildWater(w));
    for (const b of w.bridges) land.add(this.buildBridge(b));

    const rng = new Rng(42);
    const rot = () => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng.range(0, 6), 0));

    // Trees: blossom trees in the open, dark green ones in groves.
    const trunks: THREE.Matrix4[] = [];
    const blossomCrowns: THREE.Matrix4[] = [];
    const leafCrowns: THREE.Matrix4[] = [];
    for (const t of w.trees) {
      const y = w.terrainAt(t.pos.x, t.pos.z) - 0.1;
      const trunkH = t.height * 0.45;
      const k = t.trunkRadius / 0.3;
      trunks.push(compose(t.pos.x, y + trunkH / 2, t.pos.z, new THREE.Quaternion(), k, trunkH, k));
      const r = t.blossom ? t.height * 0.42 : t.height * 0.38;
      const cy = y + trunkH + r * 0.7;
      (t.blossom ? blossomCrowns : leafCrowns).push(compose(t.pos.x, cy, t.pos.z, rot(), r, r * 0.85, r));
      this.occluders.push({ c: new THREE.Vector3(t.pos.x, cy, t.pos.z), r: r * 0.95 });
    }
    land.add(instanced(new THREE.CylinderGeometry(0.22, 0.32, 1, 7), lambert(0x6b4a2b), trunks, true));
    const crownGeo = new THREE.IcosahedronGeometry(1, 1);
    land.add(instanced(crownGeo, lambert(0xf6c4d8, true), blossomCrowns, true));
    land.add(instanced(crownGeo, lambert(0x3f7a35, true), leafCrowns, true));

    // Boulders.
    const boulders = w.boulders.map((b) => {
      const y = w.terrainAt(b.pos.x, b.pos.z);
      this.occluders.push({ c: new THREE.Vector3(b.pos.x, y + b.height * 0.4, b.pos.z), r: b.radius * 0.9 });
      return compose(b.pos.x, y + b.height * 0.25, b.pos.z, rot(), b.radius, b.height, b.radius);
    });
    land.add(instanced(new THREE.DodecahedronGeometry(1, 0), lambert(0x8f8b82, true), boulders, true));

    // Bushes, where flowers hide.
    const bushes = w.bushes.map((b) =>
      compose(b.pos.x, w.terrainAt(b.pos.x, b.pos.z) + b.radius * 0.5, b.pos.z, rot(), b.radius, b.radius * 0.75, b.radius),
    );
    land.add(instanced(new THREE.IcosahedronGeometry(1, 1), lambert(0x2f6b2a, true), bushes, true));

    // Grass tufts.
    const tufts: THREE.Matrix4[] = [];
    for (let i = 0; i < 14000; i++) {
      const x = rng.range(-w.halfSize, w.halfSize);
      const z = rng.range(-w.halfSize, w.halfSize);
      if (w.isWater({ x, z })) continue;
      const h = rng.range(0.15, 0.35);
      tufts.push(compose(x, w.terrainAt(x, z) + h / 2, z, rot(), 1, h, 1));
    }
    land.add(instanced(new THREE.ConeGeometry(0.07, 1, 4), lambert(0x5c9a3c), tufts, false));

    const L = w.size;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const copy = i === 0 && j === 0 ? land : land.clone();
        copy.position.set(i * L, 0, j * L);
        s.add(copy);
      }
    }

    // Sixth sense beam.
    this.senseBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.25, 30, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffe9a8,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.senseBeam.visible = false;
    s.add(this.senseBeam);
  }

  private buildTerrain(w: World): THREE.Mesh {
    const size = w.halfSize * 2;
    const geo = new THREE.PlaneGeometry(size, size, size, size); // one vertex per meter
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const grass = new THREE.Color(0x7cb350);
    const lush = new THREE.Color(0x5e9a3e);
    const dry = new THREE.Color(0xa7b85a);
    const rock = new THREE.Color(0x8c8577);
    const mud = new THREE.Color(0x9c8a5e);
    const bed = new THREE.Color(0x6f6650);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = w.terrainAt(x, z);
      pos.setY(i, y);
      const slope =
        Math.abs(w.terrainAt(x + 1, z) - w.terrainAt(x - 1, z)) + Math.abs(w.terrainAt(x, z + 1) - w.terrainAt(x, z - 1));
      const sd = w.streamDistAt({ x, z });
      c.copy(grass).lerp(y > 4 ? dry : lush, Math.min(1, Math.abs(y - 1) / 10));
      if (slope > 1.1) c.lerp(rock, Math.min(1, (slope - 1.1) * 1.2));
      if (sd < STREAM_HALF_WIDTH + 2.5) c.lerp(sd < STREAM_HALF_WIDTH ? bed : mud, sd < STREAM_HALF_WIDTH ? 1 : 0.7);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildWater(w: World): THREE.Group {
    const group = new THREE.Group();
    const mat = new THREE.MeshPhongMaterial({
      color: 0x3f8fd0,
      transparent: true,
      opacity: 0.82,
      shininess: 90,
      specular: 0x99ccff,
      side: THREE.DoubleSide,
    });
    for (const s of w.streams) {
      const half = STREAM_HALF_WIDTH + 0.8;
      const verts: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i < s.points.length; i++) {
        const a = s.points[Math.max(0, i - 1)];
        const b = s.points[Math.min(s.points.length - 1, i + 1)];
        const tx = b.x - a.x;
        const tz = b.z - a.z;
        const l = Math.hypot(tx, tz) || 1;
        const nx = -tz / l;
        const nz = tx / l;
        const p = s.points[i];
        const y = s.waterY[i];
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
      group.add(new THREE.Mesh(geo, mat));
    }
    return group;
  }

  private buildBridge(b: Bridge): THREE.Group {
    const g = new THREE.Group();
    const wood = lambert(0x8a6a42);
    const dark = lambert(0x6b4f30);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(b.width, 0.25, b.length), wood);
    deck.castShadow = true;
    deck.receiveShadow = true;
    g.add(deck);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, b.length), dark);
      rail.position.set((side * b.width) / 2, 0.85, 0);
      g.add(rail);
      for (let t = -b.length / 2 + 0.3; t <= b.length / 2; t += 2) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.6, 0.15), dark);
        post.position.set((side * b.width) / 2, 0.1, t);
        g.add(post);
      }
    }
    g.position.set(b.center.x, (b.yA + b.yB) / 2, b.center.z);
    g.rotation.order = 'YXZ';
    g.rotation.y = heading(b.dir);
    g.rotation.x = -Math.atan2(b.yB - b.yA, b.length);
    return g;
  }

  /**
   * The totem in the middle of a game's area, where you start (or join) the game: a
   * stone pedestal with what the game is about on top, so it is recognisable from
   * afar. The flower hunt has a basket full of flowers, the pigeon shoot a big pigeon
   * on a perch with a catapult leaning against it.
   */
  private buildMarker(sport: Sport): HuntMarker {
    const group = new THREE.Group();
    const shadow = (o: THREE.Object3D) => {
      o.traverse((c) => {
        if (c instanceof THREE.Mesh) c.castShadow = true;
      });
      return o;
    };
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 1.0, 8), lambert(0x9a9a92, true));
    pedestal.position.y = 0.5;
    pedestal.castShadow = true;
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.06, 8, 28), new THREE.MeshBasicMaterial({ color: 0x55cc55 }));
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.82;
    const sway = new THREE.Group();
    sway.position.y = 1.0;
    const wood = lambert(0x8a5a2e);
    if (sport === 'flowers') {
      // A wicker basket...
      const wicker = new THREE.MeshLambertMaterial({ color: 0xc8954f, side: THREE.DoubleSide, flatShading: true });
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.42, 0.55, 16, 1, true), wicker);
      basket.position.y = 0.28;
      const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 16), wicker);
      bottom.position.y = 0.02;
      sway.add(basket, bottom);
      for (const [y, r, t] of [
        [0.13, 0.47, 0.025],
        [0.32, 0.53, 0.025],
        [0.55, 0.6, 0.045],
      ]) {
        const weave = new THREE.Mesh(new THREE.TorusGeometry(r, t, 6, 28), wood);
        weave.rotation.x = Math.PI / 2;
        weave.position.y = y;
        sway.add(weave);
      }
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.045, 6, 22, Math.PI), wood);
      handle.position.y = 0.55;
      sway.add(handle);
      // ...full of big flowers, leaning out.
      const n = BOUQUET_COLORS.length;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.3;
        const f = bigFlower(BOUQUET_COLORS[i], 0.85 + (i % 3) * 0.2);
        f.position.set(Math.sin(a) * 0.22, 0.2, Math.cos(a) * 0.22);
        f.rotation.set(Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35);
        sway.add(f);
      }
      const middle = bigFlower(0xff5fa2, 1.35);
      middle.position.y = 0.2;
      sway.add(middle);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const leaf = new THREE.Mesh(CHAR_GEO.leaf, LEAF_MAT);
        leaf.scale.set(3.2, 1, 1.6);
        leaf.position.set(Math.sin(a) * 0.5, 0.58, Math.cos(a) * 0.5);
        leaf.rotation.y = a + Math.PI / 2;
        leaf.rotation.z = 0.4;
        sway.add(leaf);
      }
    } else {
      // A perch with a big pigeon on it...
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.1, 8), wood);
      post.position.y = 0.55;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), wood);
      bar.rotation.z = Math.PI / 2;
      bar.position.y = 1.1;
      sway.add(post, bar);
      const bird = buildPigeon().root;
      bird.scale.setScalar(2.6);
      bird.position.y = 1.5;
      sway.add(bird);
      // ...and a catapult leaning against the pedestal.
      const catapult = new THREE.Group();
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.6, 8), wood);
      handle.position.y = 0.3;
      catapult.add(handle);
      for (const side of [-1, 1]) {
        const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.4, 8), wood);
        prong.position.set(0.12 * side, 0.75, 0);
        prong.rotation.z = -0.4 * side;
        catapult.add(prong);
      }
      const rubber = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.03, 0.03), lambert(0xc0392b));
      rubber.position.y = 0.93;
      catapult.add(rubber);
      catapult.position.set(0, 0, 0.66);
      catapult.rotation.x = -0.3;
      group.add(shadow(catapult));
    }
    shadow(sway);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.2, 2.6, 48),
      new THREE.MeshBasicMaterial({ color: 0x55cc55, transparent: true, opacity: 0.7, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    const beacon = makeBeacon(0x55cc55, 0.6);
    // No floating label: the totem and the light beam mark the spot.
    group.add(pedestal, band, sway, ring, beacon);
    this.scene.add(group);
    return { group, ring, band, sway, beacon, boundary: null, arenaId: -1 };
  }

  /**
   * A keep-up post: the game totem's pedestal, with its reserve of beach balls piled on top
   * in a rim (7, then 4, then 1). The pile shrinks as the post hands balls out.
   */
  private buildFieldMarker(): HuntMarker {
    const m = this.buildMarker('flowers');
    m.sway.clear();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 6, 28), lambert(0x8a5a2e));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.06;
    m.sway.add(rim);
    const r = 0.21;
    const spots: [number, number, number][] = [[0, r, 0]];
    for (let k = 0; k < 6; k++) spots.push([Math.sin((k * Math.PI) / 3) * 0.42, r, Math.cos((k * Math.PI) / 3) * 0.42]);
    for (let k = 0; k < 4; k++) spots.push([Math.sin((k + 0.5) * (Math.PI / 2)) * 0.24, r + 0.3, Math.cos((k + 0.5) * (Math.PI / 2)) * 0.24]);
    spots.push([0, r + 0.58, 0]);
    const pile = spots.slice(0, BALL_RESERVE).map(([x, y, z], k) => {
      const ball = this.makeBall(r);
      ball.position.set(x, y, z);
      ball.rotation.set(k * 1.3, k * 0.7, 0);
      m.sway.add(ball);
      return ball;
    });
    this.fieldPiles.push(pile);
    return m;
  }

  /** A beach ball: coloured segments around a white core. */
  private makeBall(r: number): THREE.Group {
    const g = new THREE.Group();
    const colors = [0xff5252, 0xffffff, 0x40c4ff, 0xffffff, 0xffd740, 0xffffff];
    colors.forEach((c, i) => {
      const seg = new THREE.Mesh(
        new THREE.SphereGeometry(r, 12, 10, (i / colors.length) * Math.PI * 2, (Math.PI * 2) / colors.length),
        lambert(c),
      );
      g.add(seg);
    });
    return g;
  }

  private makeBallView(): BallView {
    const ball = this.makeBall(0.3);
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.35, 20),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    this.scene.add(ball, shadow);
    return { ball, shadow };
  }

  /** A soft glowing ring on the ground marks the edge of a hunt area (no fence). */
  private placeMarker(m: HuntMarker, a: Arena) {
    if (m.arenaId === a.id) return;
    m.arenaId = a.id;
    if (m.boundary) {
      this.scene.remove(m.boundary);
      m.boundary.geometry.dispose();
    }
    const w = this.sim.world;
    const verts: number[] = [];
    const idx: number[] = [];
    const n = 160;
    for (let i = 0; i <= n; i++) {
      const ang = (i / n) * Math.PI * 2;
      for (const r of [a.radius - 0.3, a.radius + 0.3]) {
        const x = Math.sin(ang) * r;
        const z = Math.cos(ang) * r;
        verts.push(x, w.groundAt({ x: a.center.x + x, z: a.center.z + z }) + 0.1, z);
      }
      if (i > 0) {
        const k = i * 2;
        idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(idx);
    m.boundary = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.scene.add(m.boundary);
  }

  /** Devil, angel and revival totems: carved pillars with a light beam while they are there. */
  private totemView(t: Totem): TotemView {
    let tv = this.totemViews.get(t.id);
    if (tv) return tv;
    const group = new THREE.Group();
    const look = TOTEM_LOOK[t.kind];
    const stoneMat = lambert(look.stone, true);
    const glowMat = new THREE.MeshBasicMaterial({ color: look.glow });
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 2.2, 7), stoneMat);
    pillar.position.y = 1.1;
    pillar.castShadow = true;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), stoneMat);
    cap.position.y = 2.35;
    cap.castShadow = true;
    group.add(pillar, cap);
    // Two glowing eyes on the head.
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), glowMat);
      eye.position.set(0.17 * side, 2.4, 0.43);
      group.add(eye);
    }
    const spin = new THREE.Group();
    spin.position.y = 2.35;
    if (t.kind === 'devil') {
      for (const side of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.6, 8), lambert(0x2a1010));
        horn.position.set(0.32 * side, 0.4, 0);
        horn.rotation.z = -0.5 * side;
        group.add(horn);
        horn.position.y += 2.35;
      }
      // A sword and a bow hang on the pillar.
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.02), lambert(0xd8dde4));
      blade.position.set(0.5, 1.2, 0.2);
      blade.rotation.z = 0.3;
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.035, 6, 16, Math.PI), lambert(0x7a4a22));
      bow.position.set(-0.5, 1.2, 0.2);
      bow.rotation.z = Math.PI / 2;
      group.add(blade, bow);
    } else if (t.kind === 'angel') {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 8, 24), glowMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 0.75;
      spin.add(halo);
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), lambert(0xffffff));
        wing.scale.set(0.25, 1, 0.6);
        wing.position.set(0.62 * side, 1.7, -0.15);
        wing.rotation.z = 0.4 * side;
        group.add(wing);
      }
      const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 16), lambert(0xd9b44a));
      shield.rotation.x = Math.PI / 2;
      shield.position.set(0, 1.2, 0.5);
      group.add(shield);
    } else {
      // A floating ring of light: come back to life here.
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 8, 28), glowMat);
      ring.position.y = 0.9;
      spin.add(ring);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), glowMat);
      orb.position.y = 0.9;
      spin.add(orb);
    }
    group.add(spin);
    const beacon = makeBeacon(look.glow, 0.45);
    group.add(beacon);
    // No label: the shape, colour and light beam tell the totems apart.
    this.scene.add(group);
    tv = { group, spin, beacon, kind: t.kind };
    this.totemViews.set(t.id, tv);
    return tv;
  }

  // ---- dynamic -------------------------------------------------------------

  private playerView(p: Player): PlayerView {
    let pv = this.players.get(p.id);
    if (pv) return pv;
    const root = new THREE.Group();
    const body = new THREE.Group();
    const rng = new Rng(p.id * 7919 + 13);
    const skin = lambert(SKIN_TONES[p.id % SKIN_TONES.length]);
    const hairMat = lambert(HAIR_COLORS[Math.floor(rng.next() * HAIR_COLORS.length)]);
    const shirt = lambert(p.color);
    const pants = lambert(new THREE.Color(p.color).multiplyScalar(0.55).getHex());
    const shoeMat = lambert(0x5a4636);
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = shadow;
      return o;
    };

    // Stubby legs, pivoting at the hips.
    const leg = (side: number) => {
      const g = new THREE.Group();
      g.position.set(0.12 * side, 0.36, 0);
      g.add(mesh(CHAR_GEO.limb, pants, 0, -0.16, 0));
      const shoe = mesh(CHAR_GEO.shoe, shoeMat, 0, -0.3, 0.04);
      shoe.scale.set(1, 0.7, 1.35);
      g.add(shoe);
      return g;
    };
    const legL = leg(1);
    const legR = leg(-1);

    // A small round body.
    const torso = mesh(CHAR_GEO.body, shirt, 0, 0.62, 0);
    torso.scale.set(1, 1, 0.85);

    // Stubby arms, pivoting at the shoulders.
    const arm = (side: number) => {
      const g = new THREE.Group();
      g.position.set(0.31 * side, 0.78, 0);
      g.rotation.z = 0.35 * side;
      g.add(mesh(CHAR_GEO.limb, shirt, 0, -0.13, 0));
      g.add(mesh(CHAR_GEO.hand, skin, 0, -0.28, 0));
      return g;
    };
    const armL = arm(1);
    const armR = arm(-1);

    // The big round head with a face on the +z side.
    const head = new THREE.Group();
    head.position.y = 1.28;
    head.add(mesh(CHAR_GEO.head, skin));
    const hair = mesh(CHAR_GEO.hair, hairMat, 0, 0.03, -0.02);
    hair.rotation.x = -0.35;
    head.add(hair);
    const tuftCount = 2 + Math.floor(rng.next() * 3);
    for (let i = 0; i < tuftCount; i++) {
      const a = -0.6 + (1.2 * i) / Math.max(1, tuftCount - 1);
      head.add(mesh(CHAR_GEO.tuft, hairMat, Math.sin(a) * 0.24, 0.26, 0.2 + Math.cos(a) * 0.02, false));
    }
    const eyes: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const eye = mesh(CHAR_GEO.eye, EYE_MAT, 0.13 * side, 0.0, 0.37, false);
      eye.scale.set(0.85, 1.2, 0.6);
      eyes.push(eye);
      head.add(eye);
      head.add(mesh(CHAR_GEO.shine, SHINE_MAT, 0.13 * side + 0.02, 0.03, 0.405, false));
      const cheek = mesh(CHAR_GEO.cheek, CHEEK_MAT, 0.23 * side, -0.1, 0.32, false);
      cheek.lookAt(cheek.position.clone().multiplyScalar(2));
      head.add(cheek);
    }
    const smile = mesh(CHAR_GEO.smile, EYE_MAT, 0, -0.1, 0.385, false);
    smile.rotation.z = Math.PI;
    head.add(smile);
    // A little sprout on top, because these are flower hunters.
    const sprout = new THREE.Group();
    sprout.position.set(0, 0.4, -0.04);
    sprout.rotation.z = (rng.next() - 0.5) * 0.6;
    sprout.add(mesh(CHAR_GEO.stem, LEAF_MAT, 0, 0.08, 0, false));
    for (const side of [-1, 1]) {
      const leaf = mesh(CHAR_GEO.leaf, LEAF_MAT, 0.06 * side, 0.16, 0, false);
      leaf.scale.set(1.3, 0.45, 0.8);
      leaf.rotation.z = 0.5 * side;
      sprout.add(leaf);
    }
    head.add(sprout);
    // Quest looks: small red horns for the devil's hunters, a golden halo for the angel's.
    const horns = new THREE.Group();
    for (const side of [-1, 1]) {
      const horn = mesh(QUEST_LOOK.horn, QUEST_LOOK.hornMat, 0.24 * side, 0.34, 0.04, false);
      horn.rotation.z = -0.45 * side;
      horns.add(horn);
    }
    const halo = mesh(QUEST_LOOK.halo, QUEST_LOOK.haloMat, 0, 0.62, 0, false);
    halo.rotation.x = Math.PI / 2;
    horns.visible = halo.visible = false;
    head.add(horns, halo);

    // Quest gear, shown only while held. The right hand holds a sword or a bow, the left a shield.
    const sword = new THREE.Group();
    const blade = mesh(new THREE.BoxGeometry(0.07, 0.75, 0.025), lambert(0xdfe5ec), 0, -0.62, 0.1);
    const guard = mesh(new THREE.BoxGeometry(0.28, 0.05, 0.06), lambert(0x8a6a42), 0, -0.25, 0.1);
    const hilt = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.15, 6), lambert(0x5a3a22), 0, -0.17, 0.1);
    sword.add(blade, guard, hilt);
    sword.position.y = -0.1;
    sword.rotation.x = Math.PI;
    const bow = new THREE.Group();
    const limb = mesh(new THREE.TorusGeometry(0.42, 0.03, 6, 18, Math.PI), lambert(0x7a4a22), 0, 0, 0);
    limb.rotation.y = Math.PI / 2;
    const string = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.84, 4), lambert(0xeeeeee), 0, 0, 0, false);
    string.rotation.x = Math.PI / 2;
    bow.add(limb, string);
    bow.position.set(0, -0.3, 0.05);
    bow.rotation.x = Math.PI / 2;
    const shield = new THREE.Group();
    const board = mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 18), lambert(0xd9b44a), 0, 0, 0);
    const boss = mesh(new THREE.SphereGeometry(0.08, 8, 6), lambert(0xfff2b0), 0, 0.04, 0);
    shield.add(board, boss);
    shield.position.set(0.06, -0.24, 0.14);
    shield.rotation.x = Math.PI / 2;
    shield.rotation.z = Math.PI / 2;
    // A catapult: a forked stick with a rubber band, for the pigeon shoot.
    const catapult = new THREE.Group();
    const wood = lambert(0x8a5a2e);
    const handle = mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.22, 6), wood, 0, 0, 0);
    catapult.add(handle);
    for (const side of [-1, 1]) {
      const prong = mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.16, 6), wood, 0.05 * side, 0.17, 0);
      prong.rotation.z = -0.4 * side;
      catapult.add(prong);
    }
    const band = mesh(new THREE.BoxGeometry(0.16, 0.012, 0.012), lambert(0xc0392b), 0, 0.24, 0, false);
    catapult.add(band);
    catapult.position.set(0, -0.32, 0.06);
    catapult.rotation.x = Math.PI / 2;
    armR.add(sword, bow, catapult);
    // An arrow on the string while drawing; it slides back as the string is pulled.
    const nocked = new THREE.Group();
    const nShaft = mesh(ARROW_GEO.shaft, ARROW_GEO.shaftMat, 0, 0, 0, false);
    nShaft.rotation.x = Math.PI / 2;
    const nTip = mesh(ARROW_GEO.tip, ARROW_GEO.tipMat, 0, 0, 0.45, false);
    nTip.rotation.x = Math.PI / 2;
    nocked.add(nShaft, nTip);
    nocked.position.set(-0.2, 0.8, 0.5);
    nocked.visible = false;
    body.add(nocked);
    // The gleam of a slash.
    const trail = new THREE.Mesh(SLASH_GEO.flat, SLASH_MAT.clone());
    trail.visible = false;
    root.add(trail);
    armL.add(shield);
    sword.visible = bow.visible = shield.visible = catapult.visible = false;

    body.add(legL, legR, torso, armL, armR, head);
    root.add(body);

    const label = document.createElement('div');
    label.className = 'player-label' + (p.isHuman ? ' me' : '');
    const pickBar = document.createElement('div');
    pickBar.className = 'pick-bar';
    pickBar.innerHTML = '<div></div>';
    const wrap = document.createElement('div');
    wrap.className = 'label-wrap';
    wrap.append(label, pickBar);
    const obj = new CSS2DObject(wrap);
    obj.position.y = 2.05;
    root.add(obj);
    this.scene.add(root);
    pv = { root, body, head, armL, armR, legL, legR, label, pickBar, bob: 0, blink: 2 + rng.next() * 3, eyes, sword, bow, shield, catapult, horns, halo, ghost: false, follow: 0, wasSwinging: false, swingStep: 0, trail, nocked, labelObj: obj, labelHtml: '', shadows: true, yaw: p.facing, speed: 0, sprout, outfitKey: '', outfit: [], flappers: [] };
    this.players.set(p.id, pv);
    return pv;
  }

  /** Removes a player's model, for example when a multiplayer guest leaves. */
  removePlayer(id: number) {
    const pv = this.players.get(id);
    if (!pv) return;
    pv.root.traverse((o) => {
      if (o instanceof CSS2DObject) o.element.remove();
    });
    this.scene.remove(pv.root);
    this.players.delete(id);
  }

  private flowerView(f: Flower): FlowerView {
    let fv = this.flowers.get(f.id);
    if (fv) return fv;
    const ground = this.sim.world.terrainAt(f.pos.x, f.pos.z);
    const root = new THREE.Group();
    const parts = this.flowerParts;
    const stem = new THREE.Mesh(parts.stem, parts.stemMat);
    stem.position.y = 0.2;
    const petalMat = new THREE.MeshLambertMaterial({ color: f.color, emissive: f.color, emissiveIntensity: 0.25 });
    root.add(stem);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const petal = new THREE.Mesh(parts.petal, petalMat);
      petal.position.set(Math.sin(a) * 0.11, 0.42, Math.cos(a) * 0.11);
      petal.scale.set(1, 0.5, 1);
      root.add(petal);
    }
    const center = new THREE.Mesh(parts.center, parts.centerMat);
    center.position.y = 0.44;
    root.add(center);
    root.position.y = ground;
    root.scale.setScalar(0.001);
    let sparkle: THREE.Sprite | null = null;
    if (f.hidden) {
      // Hidden flowers are inside bushes: a sparkle above the bush shows when spotted.
      sparkle = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.sparkleTexture,
          color: f.color,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      sparkle.scale.setScalar(0.001);
      sparkle.position.y = ground + 1.9;
      this.scene.add(sparkle);
    }
    this.scene.add(root);
    fv = { root, sparkle, shown: 0, trampled: false };
    this.flowers.set(f.id, fv);
    return fv;
  }

  update(dt: number, time: number) {
    const sim = this.sim;
    const w = sim.world;
    const me = this.viewer;
    // Crossing an edge of the map moves you to the other side: carry what lingers along.
    const jx = me.pos.x - this.focus.x - wrapDelta(me.pos.x - this.focus.x);
    const jz = me.pos.z - this.focus.z - wrapDelta(me.pos.z - this.focus.z);
    if (jx || jz) for (const q of this.particles) q.mesh.position.add(new THREE.Vector3(jx, 0, jz));
    this.focus = { ...me.pos };

    for (const p of sim.players) {
      const pv = this.playerView(p);
      // With big crowds, skip what is far away: no model beyond 120 m, no name tag beyond 45 m, no shadow beyond 30 m.
      const dView = dist(p.pos, me.pos);
      pv.root.visible = dView < 120;
      if (!pv.root.visible) continue;
      pv.labelObj.visible = p === me || dView < 45;
      const shadows = dView < 30;
      if (shadows !== pv.shadows) {
        pv.shadows = shadows;
        pv.body.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material !== GHOST_MAT && o !== pv.trail) o.castShadow = shadows;
        });
      }
      const at = this.near(p.pos);
      pv.root.position.set(at.x, w.groundAt(p.pos) + (p.jumpY ?? 0), at.z);
      // Turn and change pace smoothly: AI steering adjusts many times a second, and
      // drawing every small change made heads and bodies stutter.
      pv.yaw += angleDiff(p.facing, pv.yaw) * Math.min(1, dt * (p.action ? 25 : 12));
      pv.root.rotation.y = pv.yaw;
      pv.speed += (Math.hypot(p.vel.x, p.vel.z) - pv.speed) * Math.min(1, dt * 5);
      const speed = pv.speed;
      pv.bob += dt * (speed * 2.6 + 0.8);
      const picking = p.pickTarget !== null;
      const moving = Math.min(1, speed / 3);
      const swing = Math.sin(pv.bob * 1.6) * (p.sprinting ? 1.0 : 0.7) * moving;
      const idle = Math.sin(time * 2.2 + p.id) * 0.03;
      pv.body.position.y = picking ? -0.25 : Math.abs(Math.sin(pv.bob * 1.6)) * 0.1 * moving + idle * 0.5;
      pv.body.rotation.x = picking ? 0.45 : p.sprinting ? 0.22 : 0;
      pv.legL.rotation.x = picking ? -0.9 : swing;
      pv.legR.rotation.x = picking ? -0.9 : -swing;
      pv.armL.rotation.x = picking ? -1.2 + Math.sin(time * 14) * 0.2 : -swing * 0.9;
      pv.armR.rotation.x = picking ? -1.2 - Math.sin(time * 14) * 0.2 : swing * 0.9;
      this.poseGear(p, pv, dt);
      this.dress(pv, p.outfit);
      for (const f of pv.flappers) f.obj.rotation.y = f.side * (0.35 + Math.sin(time * (p.ghost ? 3 : 2 + speed)) * 0.3);
      if (p.ghost !== pv.ghost) this.setGhost(pv, p.ghost);
      if (p.ghost) {
        // Ghosts float.
        pv.body.position.y = 0.35 + Math.sin(time * 2.5 + p.id) * 0.12;
        pv.legL.rotation.x = pv.legR.rotation.x = 0.3;
      }
      pv.head.rotation.z = Math.sin(pv.bob * 0.8) * 0.06 * moving + idle;
      pv.head.rotation.x = picking ? 0.3 : 0;
      // Blink now and then.
      pv.blink -= dt;
      const closed = pv.blink < 0.12;
      if (pv.blink < 0) pv.blink = 2 + Math.random() * 4;
      for (const e of pv.eyes) e.scale.y = closed ? 0.15 : 1.2;
      const html =
        `<span class="dot" style="background:${hex(p.color)}"></span>${escapeHtml(p.name)}` +
        ` <span class="prestige">★ ${p.prestige}</span>`;
      if (pv.labelHtml !== html) pv.label.innerHTML = pv.labelHtml = html;
      pv.pickBar.style.display = picking ? 'block' : 'none';
      (pv.pickBar.firstChild as HTMLDivElement).style.width = `${Math.min(100, (p.pickProgress / PICK_TIME) * 100)}%`;
    }
    for (const id of [...this.players.keys()]) if (!sim.player(id)) this.removePlayer(id);

    // Flowers: shown only if the viewer can perceive them (Sight / Sixth sense).
    const live = new Set<number>();
    for (const f of sim.flowers) {
      live.add(f.id);
      const fv = this.flowerView(f);
      const fp = this.near(f.pos);
      fv.root.position.x = fp.x;
      fv.root.position.z = fp.z;
      if (fv.sparkle) fv.sparkle.position.set(fp.x, fv.sparkle.position.y, fp.z);
      const target = sim.canSee(me, f) ? 1 : 0;
      fv.shown += (target - fv.shown) * Math.min(1, dt * 6);
      if (f.state === 'trampled' && dist(me.pos, f.pos) < 25) {
        if (!fv.trampled) {
          // Trampled flowers lie flat and brown where they were.
          fv.trampled = true;
          fv.root.rotation.z = Math.PI / 2.2;
          fv.root.position.y += 0.05;
          fv.root.traverse((o) => {
            if (o instanceof THREE.Mesh) o.material = this.trampledMat;
          });
        }
        fv.root.scale.setScalar(1);
      } else {
        fv.root.scale.setScalar(Math.max(0.001, fv.shown) * (f.hidden ? 0.8 : 1));
        if (!fv.trampled) fv.root.rotation.y = time * 0.6 + f.id;
      }
      if (fv.sparkle) {
        const k = fv.shown * (0.8 + 0.3 * Math.sin(time * 6 + f.id));
        fv.sparkle.scale.setScalar(Math.max(0.001, k * 1.3));
      }
    }
    for (const [id, fv] of this.flowers) {
      if (live.has(id)) continue;
      this.scene.remove(fv.root);
      if (fv.sparkle) this.scene.remove(fv.sparkle);
      this.flowers.delete(id);
    }

    // Sixth sense beam on the sensed flower.
    const sensed = me.sense && me.sense.flowerId !== null ? sim.flower(me.sense.flowerId) : undefined;
    if (sensed && sensed.state === 'growing') {
      this.senseBeam.visible = true;
      const sp = this.near(sensed.pos);
      this.senseBeam.position.set(sp.x, w.terrainAt(sensed.pos.x, sensed.pos.z) + 15, sp.z);
      (this.senseBeam.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.15 * Math.sin(time * 5);
    } else {
      this.senseBeam.visible = false;
    }

    // Hunt spots: boundary ring and marker. Green when free, pink while a hunt runs, grey while resting.
    while (this.markers.length < sim.hunts.length) this.markers.push(this.buildMarker('flowers'));
    this.markers.forEach((m, i) => {
      const h = sim.hunts[i];
      m.group.visible = !!h;
      if (m.boundary) m.boundary.visible = !!h;
      if (!h) return;
      this.placeMarker(m, h.arena);
      const c = this.near(h.arena.center);
      m.group.position.set(c.x, w.terrainAt(c.x, c.z), c.z);
      m.boundary!.position.set(c.x, 0, c.z);
      let color = 0x55cc55;
      if (h.game) color = 0xff5fa2;
      else if (sim.time < h.freeAt) color = 0x999999;
      for (const o of [m.ring, m.band, m.beacon, m.boundary!]) (o.material as THREE.MeshBasicMaterial).color.setHex(color);
      (m.ring.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.3 * Math.sin(time * 3);
      (m.boundary!.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.15 * Math.sin(time * 2);
      // The beacon guides players from afar and fades when you are close.
      const dm = dist(me.pos, h.arena.center);
      (m.beacon.material as THREE.MeshBasicMaterial).opacity = Math.min(0.35, Math.max(0, (dm - 15) / 60));
      // The bouquet sways in the breeze.
      m.sway.rotation.z = Math.sin(time * 1.6 + i) * 0.05;
      m.sway.rotation.x = Math.sin(time * 1.1 + i * 2) * 0.04;
    });

    // Keep-up fields: the post, the edge of the field, and the balls with their shadows (nothing marks where they come down: read the flight).
    while (this.fieldMarkers.length < sim.fields.length) this.fieldMarkers.push(this.buildFieldMarker());
    const balls = sim.fields.flatMap((f: BallField) => f.balls);
    while (this.ballViews.length < balls.length) this.ballViews.push(this.makeBallView());
    sim.fields.forEach((f: BallField, i) => {
      const m = this.fieldMarkers[i];
      this.placeMarker(m, f.arena);
      // Drawn at the copy nearest to the camera, since the map wraps around.
      const fc = this.near(f.arena.center);
      m.group.position.set(fc.x, w.terrainAt(fc.x, fc.z), fc.z);
      m.boundary!.position.set(fc.x, 0, fc.z);
      const color = f.balls.length ? KEEPUP_COLORS.rally : f.reserve > 0 ? KEEPUP_COLORS.free : KEEPUP_COLORS.rest;
      for (const o of [m.ring, m.band, m.beacon, m.boundary!]) (o.material as THREE.MeshBasicMaterial).color.setHex(color);
      (m.ring.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.3 * Math.sin(time * 3);
      (m.boundary!.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.1 * Math.sin(time * 2);
      // What is left of the reserve, the top of the pile going first.
      this.fieldPiles[i].forEach((ball, k) => (ball.visible = k < f.reserve));
      m.sway.rotation.z = Math.sin(time * 1.6 + i) * 0.04;
      const dm = dist(me.pos, f.arena.center);
      (m.beacon.material as THREE.MeshBasicMaterial).opacity = Math.min(0.35, Math.max(0, (dm - 15) / 60));
    });
    this.ballViews.forEach((bv, i) => {
      const b = balls[i];
      bv.ball.visible = bv.shadow.visible = !!b;
      if (!b) return;
      const bp = this.near(b.pos);
      bv.ball.position.set(bp.x, b.y, bp.z);
      bv.ball.rotation.set(time * 3, time * 2, 0);
      const ground = w.groundAt(b.pos);
      bv.shadow.position.set(bp.x, ground + 0.06, bp.z);
      const above = Math.max(0, b.y - ground);
      bv.shadow.scale.setScalar(1 + above * 0.08);
      (bv.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.08, 0.35 - above * 0.03);
    });

    // Pigeon shoot spots: blue when free, orange while a shoot runs, grey while resting.
    while (this.shootMarkers.length < sim.ranges.length) this.shootMarkers.push(this.buildMarker('pigeons'));
    this.shootMarkers.forEach((m, i) => {
      const r = sim.ranges[i];
      m.group.visible = !!r;
      if (m.boundary) m.boundary.visible = !!r;
      if (!r) return;
      this.placeMarker(m, r.arena);
      const c = this.near(r.arena.center);
      m.group.position.set(c.x, w.terrainAt(c.x, c.z), c.z);
      m.boundary!.position.set(c.x, 0, c.z);
      const color = r.game ? SHOOT_COLORS.running : sim.time < r.freeAt ? SHOOT_COLORS.resting : SHOOT_COLORS.free;
      for (const o of [m.ring, m.band, m.beacon, m.boundary!]) (o.material as THREE.MeshBasicMaterial).color.setHex(color);
      (m.ring.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.3 * Math.sin(time * 3);
      (m.boundary!.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.12 * Math.sin(time * 2);
      const dm = dist(me.pos, r.arena.center);
      (m.beacon.material as THREE.MeshBasicMaterial).opacity = Math.min(0.35, Math.max(0, (dm - 15) / 60));
      // The pigeon looks around now and then.
      m.sway.rotation.y = Math.round(Math.sin(time * 0.6 + i * 1.7) * 2) * 0.5;
    });

    // Pigeons: up in the trees (seen only within Sight), flapping between them, or tumbling down when hit.
    const livePigeons = new Set<number>();
    for (const pg of sim.pigeons) {
      livePigeons.add(pg.id);
      this.drawPigeon(pg, time, dt);
    }
    for (const [id, v] of this.pigeonViews) {
      if (livePigeons.has(id)) continue;
      this.scene.remove(v.root);
      this.pigeonViews.delete(id);
    }

    // Shops: only ghosts can see them.
    for (const shop of sim.shops) {
      const sv = this.shopView(shop.id);
      sv.group.visible = me.ghost;
      if (!me.ghost) continue;
      const sp = this.near(shop.pos);
      sv.group.position.set(sp.x, w.terrainAt(shop.pos.x, shop.pos.z), sp.z);
      sv.group.rotation.y = shop.id * 1.7;
      sv.sign.rotation.y = time * 1.2;
      // The stall shows off a different item every few seconds.
      if (time - sv.shownAt > 4 || sv.shownAt === 0) {
        sv.shownAt = time;
        sv.showing = (sv.showing + 1 + shop.id * 5) % COSMETICS.length;
        sv.display.clear();
        const m = displayModel(COSMETICS[sv.showing].id);
        m.scale.setScalar(1.3);
        sv.display.add(m);
      }
      sv.display.rotation.y = time * 0.8;
      sv.display.position.y = 1.95 + Math.sin(time * 2 + shop.id) * 0.06;
      const ds = dist(me.pos, shop.pos);
      (sv.beacon.material as THREE.MeshBasicMaterial).opacity = Math.min(0.3, Math.max(0, (ds - 10) / 60));
    }

    // Totems: there while ready; gone (respawning elsewhere) otherwise.
    const liveTotems = new Set<number>();
    for (const t of sim.totems) {
      liveTotems.add(t.id);
      const tv = this.totemView(t);
      const ready = t.readyAt <= sim.time;
      tv.group.visible = ready;
      if (!ready) continue;
      const tp = this.near(t.pos);
      tv.group.position.set(tp.x, w.terrainAt(t.pos.x, t.pos.z), tp.z);
      tv.spin.rotation.y = time * 1.5;
      tv.spin.position.y = 2.35 + Math.sin(time * 2 + t.id) * 0.1;
      const dt2 = dist(me.pos, t.pos);
      // Ghosts look for revival totems; the living for quests.
      const relevant = me.ghost ? t.kind === 'revive' : t.kind !== 'revive';
      (tv.beacon.material as THREE.MeshBasicMaterial).opacity = relevant ? Math.min(0.3, Math.max(0, (dt2 - 10) / 60)) : 0.04;
    }
    for (const [id, tv] of this.totemViews) {
      if (liveTotems.has(id)) continue;
      tv.group.traverse((o) => {
        if (o instanceof CSS2DObject) o.element.remove();
      });
      this.scene.remove(tv.group);
      this.totemViews.delete(id);
    }

    // Bursts: gold confetti for a disarm, a rising puff of spirit for a kill.
    for (const e of sim.events) {
      if (e.seq <= this.seenEventSeq) continue;
      this.seenEventSeq = e.seq;
      if (!e.at || dist(e.at, me.pos) > 60) continue;
      const y = w.groundAt(e.at);
      if (e.type === 'disarm') this.burst(e.at, y + 1.2, [0xffd54a, 0xfff2b0, 0xff8fa3, 0x8fd3ff], 40, 6, 9);
      else if (e.type === 'kill') this.burst(e.at, y + 0.9, [0xdff6ff, 0xffffff], 24, 2.2, -1.5);
      else if (e.type === 'block') this.burst(e.at, y + 1.1, [0xfff2b0], 10, 4, 6);
      else if (e.type === 'pass') this.burst(e.at, y + 2, [0xff5252, 0x40c4ff, 0xffd740, 0xffffff], 14, 3, 5);
      else if (e.type === 'drop') this.burst(e.at, y + 0.2, [0x8a6a42, 0x6b5b3a], 10, 2, 8);
      else if (e.type === 'pigeon') this.burst(e.at, e.y ?? y + 4, [0xffffff, 0xcfd6df, 0x9aa3b0], 22, 2.5, 3);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const q = this.particles[i];
      q.life -= dt;
      if (q.life <= 0) {
        this.scene.remove(q.mesh);
        (q.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      q.vel.y -= q.gravity * dt;
      q.mesh.position.addScaledVector(q.vel, dt);
      q.mesh.rotation.x += dt * 5;
      q.mesh.rotation.y += dt * 3;
      (q.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, q.life / (q.max * 0.5));
    }

    // Arrows in flight.
    while (this.arrowViews.length < sim.arrows.length) this.arrowViews.push(this.makeArrow());
    this.arrowViews.forEach((g, i) => {
      const a: Arrow | undefined = sim.arrows[i];
      g.visible = !!a;
      if (!a) return;
      const ap = this.near(a.pos);
      g.position.set(ap.x, a.y, ap.z);
      (g.userData.arrow as THREE.Object3D).visible = !a.stone;
      (g.userData.stone as THREE.Object3D).visible = !!a.stone;
      // Point along the flight path: nose up while rising, down while falling.
      g.rotation.set(-Math.atan2(a.vy, ARROW_SPEED), Math.atan2(a.dir.x, a.dir.z), 0, 'YXZ');
    });

    // Third-person camera.
    const target = new THREE.Vector3(me.pos.x, w.groundAt(me.pos) + 1.4, me.pos.z);
    // Below a low pitch the camera stops sinking and tilts up instead, so you can look
    // (and aim) up into the trees without the camera ending up in the ground.
    const posPitch = Math.max(CAMERA_LOW_PITCH, this.cameraPitch);
    const lookUp = posPitch - this.cameraPitch;
    const offset = new THREE.Vector3(
      -Math.sin(this.cameraYaw) * Math.cos(posPitch),
      Math.sin(posPitch),
      -Math.cos(this.cameraYaw) * Math.cos(posPitch),
    ).multiplyScalar(this.cameraDistance * (1 - 0.35 * Math.min(1, lookUp)));
    // Pull the camera in when a tree crown or boulder is between it and the player.
    const L = offset.length();
    const dir = offset.clone().normalize();
    let t = 1;
    for (const { c, r } of this.occluders) {
      // Tree crowns and boulders are stored once: use the copy nearest the player.
      const ox = wrapDelta(c.x - target.x);
      const oz = wrapDelta(c.z - target.z);
      if (Math.abs(ox) > L + r || Math.abs(oz) > L + r) continue;
      const oc = new THREE.Vector3(-ox, target.y - c.y, -oz);
      const b = oc.dot(dir);
      const cc = oc.lengthSq() - r * r;
      if (cc < 0) continue; // the player is inside it
      const disc = b * b - cc;
      if (disc < 0) continue;
      const hit = -b - Math.sqrt(disc);
      if (hit > 0 && hit < L * t) t = Math.max(0.25, (hit - 0.3) / L);
    }
    this.camera.position.copy(target).add(offset.multiplyScalar(t));
    // Never below the hills.
    const camGround = w.terrainAt(this.camera.position.x, this.camera.position.z) + 0.6;
    if (this.camera.position.y < camGround) this.camera.position.y = camGround;
    this.camera.lookAt(target);
    if (lookUp > 0) this.camera.rotateX(lookUp);
    this.placeCrosshair();

    // Shadows follow the player.
    this.sun.position.set(target.x + 30, target.y + 50, target.z + 20);
    this.sun.target.position.copy(target);

    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }

  /** Where the bow or catapult is aimed: from the shoulder, along the camera's heading, up by the camera's tilt. */
  aimRay(): { from: THREE.Vector3; dir: THREE.Vector3 } {
    const me = this.viewer;
    const el = aimElevation(this.cameraPitch);
    const from = new THREE.Vector3(me.pos.x, this.sim.world.groundAt(me.pos) + ARROW_LAUNCH_HEIGHT, me.pos.z);
    const dir = new THREE.Vector3(Math.sin(this.cameraYaw) * Math.cos(el), Math.sin(el), Math.cos(this.cameraYaw) * Math.cos(el));
    return { from, dir };
  }

  private placeCrosshair() {
    const me = this.viewer;
    const show = !me.ghost && (me.item === 'bow' || me.item === 'catapult');
    this.crosshair.style.display = show ? 'block' : 'none';
    if (!show) return;
    const { from, dir } = this.aimRay();
    const p = from.addScaledVector(dir, 22).project(this.camera);
    this.crosshair.style.left = `${((p.x + 1) / 2) * window.innerWidth}px`;
    this.crosshair.style.top = `${((1 - p.y) / 2) * window.innerHeight}px`;
  }

  private pigeonView(pg: Pigeon): PigeonView {
    let pv = this.pigeonViews.get(pg.id);
    if (pv) return pv;
    const { root, wings } = buildPigeon();
    // Drawn a bit larger than life, so a pigeon in a tree is a fair target on screen.
    root.scale.setScalar(0.001);
    this.scene.add(root);
    pv = { root, wings, shown: 0 };
    this.pigeonViews.set(pg.id, pv);
    return pv;
  }

  private drawPigeon(pg: Pigeon, time: number, dt: number) {
    const sim = this.sim;
    const me = this.viewer;
    const v = this.pigeonView(pg);
    const w = sim.world;
    let pos = pg.pos;
    let y = pg.y;
    let visible = pg.state === 'hit' ? dist(me.pos, pg.pos) < 60 : sim.canSeePigeon(me, pg);
    if (pg.state === 'flying') {
      const at = pigeonAt(pg, sim.time);
      pos = at.pos;
      y = at.y;
      v.root.rotation.set(0, heading(sub(pg.to.pos, pg.from.pos)), 0);
      const flap = Math.sin(time * 28 + pg.id) * 0.9;
      v.wings[0].rotation.z = flap;
      v.wings[1].rotation.z = -flap;
    } else if (pg.state === 'hit') {
      // Tumble down to the ground.
      const t = sim.time - pg.hitAt;
      const ground = w.groundAt(pg.pos) + 0.1;
      y = Math.max(ground, pg.y - 4.9 * t * t);
      v.root.rotation.set(Math.min(Math.PI, t * 6), pg.id, t * 4);
      v.wings[0].rotation.z = 0.8;
      v.wings[1].rotation.z = -0.8;
      if (t > 6) visible = false;
    } else if (pg.state === 'perched') {
      // Sitting: wings folded, a little head bob now and then.
      v.root.rotation.set(Math.sin(time * 3 + pg.id) > 0.9 ? 0.25 : 0, pg.id * 2.4, 0);
      v.wings[0].rotation.z = 0.15;
      v.wings[1].rotation.z = -0.15;
    } else visible = false;
    v.shown += ((visible ? 1 : 0) - v.shown) * Math.min(1, dt * 6);
    v.root.visible = v.shown > 0.01;
    const at = this.near(pos);
    v.root.position.set(at.x, y, at.z);
    v.root.scale.setScalar(Math.max(0.001, v.shown) * 1.5);
  }

  private makeArrow(): THREE.Group {
    const g = new THREE.Group();
    const inner = new THREE.Group();
    inner.rotation.x = Math.PI / 2; // cylinders point along y; arrows fly along +z
    const shaft = new THREE.Mesh(ARROW_GEO.shaft, ARROW_GEO.shaftMat);
    const tip = new THREE.Mesh(ARROW_GEO.tip, ARROW_GEO.tipMat);
    tip.position.y = 0.45;
    inner.add(shaft, tip);
    const stone = new THREE.Mesh(STONE_GEO, STONE_MAT);
    g.add(inner, stone);
    g.userData.arrow = inner;
    g.userData.stone = stone;
    this.scene.add(g);
    return g;
  }

  /** Arms and gear for swinging, drawing and blocking. */
  private poseGear(p: Player, pv: PlayerView, dt: number) {
    const sim = this.sim;
    pv.horns.visible = !p.ghost && p.quest?.kind === 'devil';
    pv.halo.visible = !p.ghost && p.quest?.kind === 'angel';
    pv.sword.visible = p.item === 'sword';
    pv.bow.visible = p.item === 'bow';
    pv.catapult.visible = p.item === 'catapult';
    pv.shield.visible = p.item === 'shield';
    const a = p.action;
    const swinging = a?.kind === 'swing';
    if (swinging) pv.swingStep = a.step ?? 0;
    if (pv.wasSwinging && !swinging) this.startSlash(pv);
    pv.wasSwinging = swinging;
    pv.follow = Math.max(0, pv.follow - dt);
    const step = pv.swingStep;
    if (swinging) {
      // Wind up: the telegraph a shield bearer watches for. Each combo step comes from another side.
      const windup = Math.max(0.05, a.end - a.start);
      const k = Math.min(1, (sim.time - a.start) / windup);
      if (step === 0) {
        pv.armR.rotation.x = -1.1 - 0.5 * k;
        pv.armR.rotation.z = -0.35 - 1.0 * k; // out to the right
        pv.body.rotation.y = -0.7 * k;
      } else if (step === 1) {
        pv.armR.rotation.x = -1.5;
        pv.armR.rotation.z = -0.35 + 0.9 * k; // across to the left
        pv.body.rotation.y = 0.7 * k;
      } else {
        pv.armR.rotation.x = -1.4 - 1.7 * k; // high overhead
        pv.armR.rotation.z = -0.2;
        pv.body.rotation.y = 0;
        pv.body.rotation.x = -0.15 * k;
      }
    } else if (pv.follow > 0) {
      // Follow through, quickly sweeping across.
      const k = 1 - pv.follow / 0.25;
      if (step === 0) {
        pv.armR.rotation.x = -1.5;
        pv.armR.rotation.z = -1.35 + 1.9 * Math.min(1, k * 2);
        pv.body.rotation.y = -0.7 + 1.4 * Math.min(1, k * 2);
      } else if (step === 1) {
        pv.armR.rotation.x = -1.5;
        pv.armR.rotation.z = 0.55 - 1.9 * Math.min(1, k * 2);
        pv.body.rotation.y = 0.7 - 1.4 * Math.min(1, k * 2);
      } else {
        pv.armR.rotation.x = -3.1 + 2.6 * Math.min(1, k * 2);
        pv.body.rotation.x = 0.35;
      }
      const m = pv.trail.material as THREE.MeshBasicMaterial;
      m.opacity = 0.7 * (pv.follow / 0.25);
    } else {
      pv.body.rotation.y = 0;
      pv.armR.rotation.z = -0.35;
      pv.trail.visible = false;
    }
    if (a?.kind === 'draw') {
      // Bow arm out front; the other hand pulls the string back, slowly.
      const k = Math.min(1, (sim.time - a.start) / (p.item === 'catapult' ? CATAPULT_DRAW : BOW_DRAW));
      const ease = 1 - (1 - k) * (1 - k);
      pv.armR.rotation.x = -1.55;
      pv.armR.rotation.z = -0.1;
      pv.armL.rotation.x = -1.55 + 0.5 * ease;
      pv.armL.position.z = -0.25 * ease;
      pv.body.rotation.y = -0.25 * ease;
      pv.nocked.visible = p.item === 'bow';
      pv.nocked.position.set(-0.22, 0.8, 0.45 - 0.35 * ease);
      // Full draw: a little tremble.
      if (k >= 1) pv.nocked.position.y += Math.sin(sim.time * 40) * 0.006;
    } else {
      pv.nocked.visible = false;
      pv.armL.position.z = 0;
    }
    if ((p.item === 'bow' || p.item === 'catapult') && !a) {
      pv.armR.rotation.x = Math.min(pv.armR.rotation.x, -0.4);
    }
    if (a?.kind === 'block') {
      pv.armL.rotation.x = -1.45;
      pv.armL.rotation.z = -0.5;
    } else {
      pv.armL.rotation.z = 0.35;
    }
  }

  private burst(at: { x: number; z: number }, y: number, colors: number[], n: number, speed: number, gravity: number) {
    for (let i = 0; i < n; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: colors[i % colors.length], transparent: true, depthWrite: false });
      const mesh = new THREE.Mesh(PARTICLE_GEO, mat);
      const p = this.near(at);
      mesh.position.set(p.x, y, p.z);
      const a = Math.random() * Math.PI * 2;
      const up = gravity > 0 ? 0.6 + Math.random() : 0.3 + Math.random() * 0.4;
      const vel = new THREE.Vector3(Math.cos(a) * speed * Math.random(), up * speed, Math.sin(a) * speed * Math.random());
      const max = 0.9 + Math.random() * 0.6;
      this.scene.add(mesh);
      this.particles.push({ mesh, vel, life: max, max, gravity });
    }
  }

  /** The blade sweeps across: show its gleam along the arc it covers. */
  private startSlash(pv: PlayerView) {
    pv.follow = 0.25;
    const t = pv.trail;
    t.visible = true;
    if (pv.swingStep === 2) {
      t.geometry = SLASH_GEO.overhead;
      t.rotation.set(0, -Math.PI / 2, 0);
      t.position.set(0, 0.6, 0);
    } else {
      t.geometry = SLASH_GEO.flat;
      t.rotation.set(-Math.PI / 2, 0, 0);
      t.position.set(0, 1.0, 0);
    }
  }

  /** Puts the player's clothes on the model when they changed. */
  private dress(pv: PlayerView, outfit: Outfit) {
    const key = SLOTS.map((s) => outfit[s] ?? '').join('|');
    if (key === pv.outfitKey) return;
    pv.outfitKey = key;
    for (const o of pv.outfit) o.removeFromParent();
    pv.outfit = [];
    pv.flappers = [];
    let hatTop = 0;
    for (const slot of SLOTS) {
      const id = outfit[slot];
      if (!id) continue;
      const parts = buildCosmetic(id);
      const attach = (to: THREE.Object3D, o: THREE.Object3D | undefined) => {
        if (!o) return;
        to.add(o);
        pv.outfit.push(o);
      };
      attach(pv.head, parts.head);
      attach(pv.body, parts.body);
      attach(pv.legL, parts.legL);
      attach(pv.legR, parts.legR);
      if (parts.top) hatTop = parts.top;
      if (parts.flappers) pv.flappers.push(...parts.flappers);
    }
    // A hat hides the sprout, and a halo floats over the hat.
    pv.sprout.visible = !outfit.hat;
    pv.halo.position.y = Math.max(0.62, hatTop + 0.12);
    for (const o of pv.outfit) {
      o.traverse((m) => {
        if (!(m instanceof THREE.Mesh)) return;
        m.castShadow = pv.shadows && !pv.ghost;
        if (pv.ghost) {
          m.userData.mat = m.material;
          m.material = GHOST_MAT;
        }
      });
    }
  }

  /** A market stall with a striped awning, a counter and an item on show. */
  private shopView(id: number): ShopView {
    let sv = this.shopViews.get(id);
    if (sv) return sv;
    const group = new THREE.Group();
    const wood = lambert(0x8a5a2e);
    const dark = lambert(0x5a3a22);
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      group.add(o);
      return o;
    };
    add(new THREE.BoxGeometry(2.6, 0.12, 1.8), dark, 0, 0.06, 0);
    add(new THREE.BoxGeometry(2.2, 0.95, 0.7), wood, 0, 0.6, 0.45);
    add(new THREE.BoxGeometry(2.35, 0.08, 0.82), lambert(0xd9a55a), 0, 1.1, 0.45);
    for (const x of [-1.15, 1.15]) for (const z of [-0.75, 0.75]) add(new THREE.CylinderGeometry(0.06, 0.07, 2.6, 6), dark, x, 1.3, z);
    // The awning: violet and cream stripes, sloping down to the front.
    const stripes = 8;
    for (let i = 0; i < stripes; i++) {
      const stripe = add(new THREE.BoxGeometry(2.7 / stripes, 0.05, 2.0), lambert(i % 2 ? 0xfff3df : SHOP_COLOR), -1.35 + (2.7 / stripes) * (i + 0.5), 2.7, 0.1);
      stripe.rotation.x = 0.22;
    }
    // Scalloped edge along the front.
    for (let i = 0; i < stripes; i++) {
      const flap = add(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 12, 1, false, 0, Math.PI), lambert(i % 2 ? 0xfff3df : SHOP_COLOR), -1.35 + (2.7 / stripes) * (i + 0.5), 2.48, 1.12);
      flap.rotation.x = Math.PI / 2;
      flap.rotation.y = Math.PI;
    }
    // Folded clothes and a hat stand on the counter.
    const piles = [0xe85d4a, 0x3f8fd8, 0xffd23f, 0x5fd0c0];
    piles.forEach((c, i) => add(new THREE.BoxGeometry(0.32, 0.08, 0.26), lambert(c), -0.85 + i * 0.25, 1.18 + (i % 2) * 0.08, 0.4));
    add(new THREE.CylinderGeometry(0.03, 0.05, 0.5, 6), dark, 0.75, 1.39, 0.4);
    // A spinning gold coin over the stall: the sign.
    const sign = new THREE.Group();
    sign.position.y = 3.35;
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.07, 24), new THREE.MeshLambertMaterial({ color: 0xffcc33, emissive: 0x664400 }));
    coin.rotation.x = Math.PI / 2;
    const mark = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 6, 18), new THREE.MeshLambertMaterial({ color: 0xffe680, emissive: 0x664400 }));
    mark.position.z = 0.04;
    sign.add(coin, mark);
    group.add(sign);
    const display = new THREE.Group();
    display.position.set(0, 1.95, 0.15);
    group.add(display);
    const beacon = makeBeacon(SHOP_COLOR, 0.5);
    group.add(beacon);
    group.visible = false;
    this.scene.add(group);
    sv = { group, sign, display, beacon, showing: 0, shownAt: 0 };
    this.shopViews.set(id, sv);
    return sv;
  }

  private setGhost(pv: PlayerView, ghost: boolean) {
    pv.ghost = ghost;
    pv.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (ghost) {
        o.userData.mat = o.material;
        o.material = GHOST_MAT;
        o.castShadow = false;
      } else if (o.userData.mat) {
        o.material = o.userData.mat;
        o.castShadow = true;
      }
    });
  }
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function lambert(color: number, flat = false) {
  return new THREE.MeshLambertMaterial({ color, flatShading: flat });
}

function compose(x: number, y: number, z: number, q: THREE.Quaternion, sx: number, sy: number, sz: number) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, matrices: THREE.Matrix4[], shadows: boolean) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, matrices.length));
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.count = matrices.length;
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

function makeSparkleTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.7)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(32, 2);
  g.lineTo(32, 62);
  g.moveTo(2, 32);
  g.lineTo(62, 32);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
