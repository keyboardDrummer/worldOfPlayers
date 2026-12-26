import type { MonumentLook } from './monuments';
import * as THREE from 'three';
import { EMOTE_TEXT, EMOTES } from '../sim/emotes';
import { inViewCone, Mover, ViewConePass } from './viewCone';
import {
  cutCanyons,
  falls,
  hasCanyons,
  Waterfalls,
} from './canyon';
import {
  DesertPlants,
  greenAt,
  oases,
  pillars,
  plantOf,
  shrub,
} from './desert';
import {
  keepKind,
  Lava,
  ribbon,
  streamParts,
} from './lava';
import {
  blendColor,
  blendLook,
  desertShare,
  dotTexture,
  lavaShare,
  lookFor,
  lookOf,
  ZoneAir,
  ZoneLook,
} from './zoneLooks';
import { KiteViews } from './kites';
import { stormPos } from '../sim/storm';
import { StormViews } from './storm';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  angleDiff,
  dist,
  heading,
  nearCopy,
  Rng,
  sub,
  Vec2,
  within,
  wrapDX,
  wrapDZ,
  wrapX,
} from '../sim/math';
import {
  Arrow,
  ARROW_LAUNCH_HEIGHT,
  ARROW_SPEED,
  BALL_RESERVE,
  BallField,
  BLOOM_RADIUS,
  bloomPos,
  DroppedWeapon,
  Flower,
  ghostOnly,
  PACK_RANGE,
  Pigeon,
  pigeonAt,
  Player,
  Sim,
  STILL_SECONDS,
  SURVIVAL_GATHER_SECONDS,
  SURVIVAL_RANGE,
  SWORD_ARC,
  SWORD_FINISHER_ARC,
  SWORD_FINISHER_RANGE,
  SWORD_RANGE,
  Totem,
  TotemKind,
} from '../sim/sim';
import { PLAYER_RADIUS } from '../sim/constants';
import {
  Arena,
  Bridge,
  STREAM_HALF_WIDTH,
  World,
} from '../sim/world';
import { Outfit, Slot, SLOTS } from '../sim/cosmetics';
import { buildCosmetic } from './cosmetics';
import {
  buildWeapon,
  offHand,
  onLeftArm,
  weaponDisplay,
} from './weapons';
import {
  buildBuilding,
  buildLifeless,
  MODELS,
  PREVIEW,
  shackPreview,
} from '../buildings/models';
import { escapeHtml } from '../buildings/format';
import { roadGeometry, roadMesh } from './roads';
import { RoadPlan } from '../roadPlan';
import { loadPicture, Picture, Sharpness } from '../quality';
import { mergeStatic } from './merge';
import { GpuTimer } from './gpuTimer';
import {
  extraRoom,
  seenByGhosts,
  Shack,
  shackBody,
  shackHeight,
  shackHp,
  ShackKind,
  shackSpec,
} from '../sim/shacks';
import { bootLift, buildBoot } from './boots';
import { Boot } from '../sim/boots';
import { buildMushroom, ROTTEN_MAT } from './mushrooms';
import type { Mushroom } from '../sim/mushrooms';
import { buildCrown } from './crown';
import { CrownSpot } from '../sim/crown';
import { buildDeer, DeerModel } from './deer';
import {
  alive,
  DEER_GONE_SECONDS,
  DEER_SIGHT,
  DEER_SPEED,
  deerWatches,
  DODGE_HOP,
  DODGE_LAND,
} from '../sim/herding';
import { contractFull } from '../sim/contracts';
import { Bike, BIKE_SEAT_GAP } from '../sim/bike';
import {
  BikeModel,
  buildBike,
  SEAT_LIFT,
  WHEEL_R,
} from './bike';
import {
  HULL_UP,
  onDeck,
  PLACES,
  Zeppelin,
  ZEPPELIN_HEIGHT,
  ZEPPELIN_HP,
} from '../sim/zeppelin';
import { buildZeppelin, ZeppelinModel } from './zeppelin';
import { staminaMax } from '../sim/skills';
import {
  BASH_RANGE,
  BLOCK_ARC,
  isWeapon,
  shotStats,
  Weapon,
  weaponClass,
  WEAPONS,
  weaponSpec,
} from '../sim/weapons';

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
  /** Every weapon, on the arm that holds it; only the one in hand shows. */
  gear: Map<Weapon, THREE.Object3D>;
  slingshot: THREE.Object3D;
  /** Little stars that circle over the head of someone stunned. */
  stars: THREE.Group;
  /** Devil horns and a tail, or an angel's halo and wings, worn during a quest. */
  horns: THREE.Object3D;
  tail: THREE.Object3D;
  halo: THREE.Object3D;
  wings: THREE.Object3D[];
  /** The worn cosmetics by slot: a hat comes off for horns, and whatever is on the back for wings. */
  worn: Partial<Record<Slot, THREE.Object3D[]>>;
  /** The halo's height over the head (over a hat, if one is worn); it bobs around it. */
  haloY: number;
  /** A red headband with a trailing ribbon, worn during a duel or a revenge. */
  band: THREE.Object3D;
  /** A little flame over a survivor's head, and the tall beam of light while survivors light up for everyone. */
  flame: THREE.Object3D;
  beacon: THREE.Object3D;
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
  /** The emoji above the name tag, and when the one shown now ends (0: none). */
  emote: HTMLDivElement;
  emoteUntil: number;
  /** How far into the sneaking creep (0..1) and lying flat (0..1) the drawn pose is. */
  creep: number;
  /** The two shoes: a crouched pose is lifted so they stay on the ground. */
  shoes: THREE.Mesh[];
  /** How tired sprint boots have made them, 0 to 1 (eased): red cheeks and flying drops of sweat. */
  tired: number;
  flush: THREE.Mesh[];
  sweat: THREE.Mesh[];
  /** Drawn see-through, while sneaking. */
  seeThrough: boolean;
  /** This player's see-through copies of its materials (each remembers the solid one in userData.solid). */
  seeMats: Map<THREE.Material, THREE.Material>;
  /** How opaque the see-through copies are now. */
  seeOpacity: number;
  prone: number;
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

/** A zeppelin as drawn; `fall` counts the seconds since it came down. */
interface ZeppelinView extends ZeppelinModel {
  pos: { x: number; z: number };
  y: number;
  yaw: number;
  smoke: number;
  fall: number;
}
/** A zeppelin shows from further than anything else: it is there to be seen. */
const ZEPPELIN_SIGHT = 200;

/** A bike as drawn: where, and its heading eased toward the simulated one. */
interface BikeView extends BikeModel {
  pos: Vec2;
  yaw: number;
  /** How far the wheels and the pedals have turned. */
  roll: number;
}

interface ShackView {
  group: THREE.Group;
  /** The shack as last seen, and the state its model shows. */
  shack: Shack;
  hp: number;
  /** Which model it has: a shack looks worse after every hit, a monument only now and then. */
  state: number;
  /** When it was last hit (it shakes), last puffed smoke, and when it came down (a heap of rubble for a while). */
  hitAt: number;
  smokeAt: number;
  fellAt: number | null;
}
/** A fallen shack collapses in this time, and its rubble lies there this long. */
const COLLAPSE_SECONDS = 0.45;
const RUBBLE_SECONDS = 10;
const WOOD_CHIPS = [0x8a5a2e, 0xb07a40, 0x4a3020];
/** The sign of a contract is drawn from this close (meters). */
const CONTRACT_SIGN_RANGE = 50;

/** The markets' colour: a ghostly violet. */
export const SHOP_COLOR = shackSpec('fun').color;

/** Which sport a game totem stands for. */
type Sport = 'pigeons' | 'keepup';

interface GameMarker {
  group: THREE.Group;
  ring: THREE.Mesh;
  /** A glowing band around the pedestal in the game's state colour. */
  band: THREE.Mesh;
  /** What sits on top (the bouquet or the pigeon): it moves a little, so it looks alive. */
  sway: THREE.Object3D;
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
  kind: TotemKind;
  /** A revival totem's charges: one small orb each, circling the pillar. */
  orbs: THREE.Group;
  orbCount: number;
  /** The ring on the ground at a survival totem that calls, or a devil totem you are close to: who stands inside it when it starts is in. */
  zone?: THREE.Mesh;
}

const CHARGE_ORB = new THREE.SphereGeometry(0.11, 8, 6);

/** How high a player's head sits, and the name tag above it. */
const HEAD_Y = 1.28;
const LABEL_Y = 2.05;
const DEVIL_TAIL_CURVE = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 0, 0),
  new THREE.Vector3(0, -0.08, -0.22),
  new THREE.Vector3(0, 0.05, -0.45),
  new THREE.Vector3(0, 0.3, -0.58),
]);
const QUEST_LOOK = {
  // Big enough to read from afar: they stick out well above the head and glow a little.
  horn: new THREE.ConeGeometry(0.11, 0.46, 10),
  hornMat: new THREE.MeshLambertMaterial({ color: 0xe0161c, emissive: 0x8a0a0a }),
  tail: new THREE.TubeGeometry(DEVIL_TAIL_CURVE, 16, 0.035, 6),
  tailTip: new THREE.ConeGeometry(0.11, 0.2, 4),
  devilEyeMat: new THREE.MeshBasicMaterial({ color: 0xff2a1a }),
  halo: new THREE.TorusGeometry(0.3, 0.05, 10, 32),
  haloMat: new THREE.MeshBasicMaterial({ color: 0xffd54a }),
  feather: new THREE.SphereGeometry(0.5, 12, 8),
  wingMat: new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x6a6450 }),
  band: new THREE.TorusGeometry(0.385, 0.05, 8, 32),
  ribbon: new THREE.BoxGeometry(0.06, 0.32, 0.02),
  bandMat: new THREE.MeshLambertMaterial({ color: 0xe8243c, emissive: 0x4a0610 }),
  flame: new THREE.ConeGeometry(0.12, 0.34, 8),
  flameMat: new THREE.MeshBasicMaterial({ color: 0xff8a1f }),
  beacon: new THREE.CylinderGeometry(0.22, 0.22, 40, 10, 1, true),
  beaconMat: new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }),
};

const TOTEM_LOOK: Record<TotemKind, { stone: number; glow: number; label: string }> = {
  devil: { stone: 0x7a2a2a, glow: 0xff3b30, label: 'Devil totem' },
  angel: { stone: 0xf2efe6, glow: 0xffd54a, label: 'Angel totem' },
  revive: { stone: 0x7fa6b8, glow: 0x5ff0ff, label: 'Revival totem' },
  survival: { stone: 0x5a4a3a, glow: 0xff8a1f, label: 'Survival totem' },
  judge: { stone: 0x262633, glow: 0xe6ecff, label: 'Judge totem' },
  law: { stone: 0x2b4a86, glow: 0x6fa8ff, label: 'Law totem' },
};

/** How much of a sneaking player shows. */
const SNEAK_OPACITY = 0.45;
/** A hidden sneaker you are looking at fades in up to this, until you have spotted them. */
const GLIMPSE_OPACITY = 0.3;
/** The stars over a stunned head. */
const STAR_GEO = new THREE.OctahedronGeometry(0.07, 0);
const STAR_MAT = new THREE.MeshBasicMaterial({ color: 0xffe14d });

/** Drops of sweat around a tired head, and how often each flies off. */
const SWEAT_DROPS = 6;
const SWEAT_PERIOD = 1.1;
const FOOT_MATRIX = new THREE.Matrix4();
const GHOST_MAT = new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.6, depthWrite: false });
const PARTICLE_GEO = new THREE.BoxGeometry(0.09, 0.09, 0.02);
const FOUND_RING_GEO = new THREE.RingGeometry(0.85, 1, 48);
/**
 * A strike's gleam: a flat wedge around the player covering exactly where it kills, out to the
 * weapon's reach and across its arc (laid flat, the ring's -90° points forward, +z). One per shape.
 */
const slashGeos = new Map<string, THREE.RingGeometry>();
function slashGeo(range: number, arc: number): THREE.RingGeometry {
  const key = `${range}|${arc}`;
  let g = slashGeos.get(key);
  if (!g) {
    g = new THREE.RingGeometry(0.45, range, Math.max(8, Math.round(arc * 20)), 1, -Math.PI / 2 - arc, 2 * arc);
    slashGeos.set(key, g);
  }
  return g;
}
/** Where a blade strike kills: its reach and half-angle, as the sim counts them (sword combo step 2 is the finisher). */
function strikeZone(item: string | null, step: number): { range: number; arc: number } {
  const strike = weaponSpec(item)?.strike;
  if (strike) return strike;
  return step === 2 ? { range: SWORD_FINISHER_RANGE, arc: SWORD_FINISHER_ARC } : { range: SWORD_RANGE, arc: SWORD_ARC };
}
const SLASH_MAT = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.6,
  side: THREE.DoubleSide,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
/** The colours of a pigeon shoot's marker: free, running, resting. */
/** The colour of the crowns, on the map and in debug mode. */
export const CROWN_COLOR = 0xffc21a;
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
  // Grey, with a green and purple sheen on the neck, and an orange beak.
  grey: new THREE.MeshLambertMaterial({ color: 0x9aa3b0 }),
  dark: new THREE.MeshLambertMaterial({ color: 0x6a7280 }),
  neck: new THREE.MeshLambertMaterial({ color: 0x5e8f7d, emissive: 0x2a2a55, emissiveIntensity: 0.4 }),
  beakMat: new THREE.MeshLambertMaterial({ color: 0xe0a25a }),
};

interface PigeonView {
  root: THREE.Group;
  wings: THREE.Object3D[];
  shown: number;
  /** Debug mode: a marker over it that shows through the leaves. */
  mark?: THREE.Mesh;
}

/** Debug mode: the pigeon markers, by what the pigeon is doing. */
const PIGEON_MARK_GEO = new THREE.OctahedronGeometry(0.35);
const PIGEON_MARK_COLORS = { perched: 0xffe14d, flying: 0xff9f40, sky: 0x7fd4ff, hit: 0xff4d4d, fled: 0xffffff };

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
  sweat: new THREE.SphereGeometry(0.034, 8, 6),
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
const FLUSH_MAT = new THREE.MeshBasicMaterial({ color: 0xf0484a, transparent: true, opacity: 0.9, depthWrite: false });
const SWEAT_MAT = new THREE.MeshLambertMaterial({ color: 0x7fd4ff, emissive: 0x2a6f9c });
const CHEEK_MAT = new THREE.MeshBasicMaterial({ color: 0xff8fa3, transparent: true, opacity: 0.55, depthWrite: false });
const LEAF_MAT = new THREE.MeshLambertMaterial({ color: 0x5fbf4a });

interface FlowerView {
  root: THREE.Group;
  sparkle: THREE.Sprite | null;
  shown: number; // 0..1 fade
  trampled: boolean;
}

/** What all flowers share: the stem with the heart as one mesh, and the five petals as one shape, in each flower's own colour. */
function buildFlowerParts() {
  const stalk = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.4, 5), lambert(0x3c8a2e));
  stem.position.y = 0.2;
  const center = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), lambert(0xffe066));
  center.position.y = 0.44;
  stalk.add(stem, center);
  const petals = [0, 1, 2, 3, 4].map((i) => {
    const a = (i / 5) * Math.PI * 2;
    return new THREE.SphereGeometry(0.09, 8, 6).scale(1, 0.5, 1).translate(Math.sin(a) * 0.11, 0.42, Math.cos(a) * 0.11);
  });
  return { stalk: mergeStatic(stalk).children[0] as THREE.Mesh, petals: mergeGeometries(petals) };
}

/** Draws the simulation with three.js. Owns no game state. */
export class WorldView {
  readonly renderer: THREE.WebGLRenderer;
  readonly gpu: GpuTimer;
  private readonly sharpness: Sharpness;
  readonly labels: CSS2DRenderer;
  /** Behind you, draws only the fixed world, like a ghost: you cannot see who or what moves there. */
  private readonly viewCone: ViewConePass;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 600);
  cameraYaw = Math.PI;
  cameraPitch = 0.42;
  cameraDistance = 9;

  private players = new Map<number, PlayerView>();
  private flowers = new Map<number, FlowerView>();
  /** The deer: how far each has faded in, its stride, and how far its head is down. */
  private deerBeams: THREE.Mesh[] = [];
  private mushroomBeams: THREE.Mesh[] = [];
  private crownBeams: THREE.Mesh[] = [];
  private deerViews = new Map<number, DeerModel & { shown: number; stride: number; graze: number }>();
  /** Mushrooms, with a glow above that draws the eye from afar. */
  private mushrooms = new Map<number, { root: THREE.Group; glow: THREE.Sprite; shown: number; rotten: boolean }>();
  private sun!: THREE.DirectionalLight;
  private look!: ZoneLook;
  /** Petals, leaves or snow in the air, depending on the zone; in a mixed world one for each look, shown by its share where you are. */
  private airs: { look: ZoneLook; air: ZoneAir }[] = [];
  /** The light from sky and ground. */
  private hemi!: THREE.HemisphereLight;
  /** In a mixed world: the x the sky, fog and light were last blended for. */
  private lookX = NaN;
  private lava: Lava | null = null;
  private waterfalls: Waterfalls | null = null;
  private fieldMarkers: GameMarker[] = [];
  /** The balls piled on each keep-up post: one goes each time the post hands one out. */
  private fieldPiles: THREE.Object3D[][] = [];
  private ballViews: BallView[] = [];
  private totemViews = new Map<number, TotemView>();
  private arrowViews: THREE.Group[] = [];
  private pigeonViews = new Map<number, PigeonView>();
  private shootMarkers: GameMarker[] = [];
  /** The hidden crowns: the crown itself, and a glow around it on the ground. */
  private crownViews: { crown: THREE.Group; glow: THREE.Sprite }[] = [];
  /** Weapons on the ground, by id. */
  private dropViews = new Map<number, THREE.Object3D>();
  private shackViews = new Map<number, ShackView>();
  private bikeViews = new Map<number, BikeView>();
  private zeppelinViews = new Map<number, ZeppelinView>();
  /** The crosshair, shown while holding a bow or the slingshot. */
  private crosshair: HTMLDivElement;
  private particles: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number; max: number; gravity: number }[] = [];
  private rings: { mesh: THREE.Mesh; life: number; max: number }[] = [];
  private seenEventSeq = 0;
  private storms!: StormViews;
  private kites!: KiteViews;
  /** 0 in the sun, 1 under a storm cloud: the light dims. */
  private gloom = 0;
  private senseBeam!: THREE.Mesh;
  /** Debug mode: shows what players should not know: the middle and the edge of each bloom, where all deer, mushrooms and crowns are, and every pigeon. */
  debug = false;
  private bloomViews: { beam: THREE.Mesh; edge: THREE.Mesh }[] = [];
  private sparkleTexture = makeSparkleTexture();
  private flowerParts = buildFlowerParts();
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
    // No antialiasing here: the picture gets it in the view cone's own buffers, and the screen only shows the result.
    this.renderer = new THREE.WebGLRenderer({ antialias: false });
    this.sharpness = new Sharpness(Math.min(window.devicePixelRatio, 2), window.innerWidth * window.innerHeight, loadPicture());
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);
    this.viewCone = new ViewConePass(this.renderer);
    this.gpu = new GpuTimer(this.renderer.getContext() as WebGL2RenderingContext);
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

  /** How sharp to draw from now on. */
  setPicture(p: Picture) {
    this.sharpness.choose(p);
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.sharpness.setMax(Math.min(window.devicePixelRatio, 2));
    this.renderer.setPixelRatio(this.sharpness.ratio);
    this.gpu.reset();
    this.renderer.setSize(w, h);
    this.viewCone.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---- static world --------------------------------------------------------

  private buildStatic(w: World) {
    const s = this.scene;
    // update() brings everything's place up to date once a frame, not once for each time the scene is drawn.
    s.matrixWorldAutoUpdate = false;
    const look = (this.look = w.mixed ? blendLook(w, w.spawnPoint.x) : lookOf(w.zone));
    this.viewCone.setVeil(look.veil);
    s.background = new THREE.Color(look.sky);
    s.fog = new THREE.Fog(look.sky, look.fogNear, look.fogFar);

    this.hemi = new THREE.HemisphereLight(look.skyLight, look.groundLight, look.skyPower);
    s.add(this.hemi);
    this.sun = new THREE.DirectionalLight(look.sun, look.sunPower);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -40;
    sc.right = sc.top = 40;
    sc.far = 200;
    this.sun.shadow.bias = -0.0005;
    s.add(this.sun, this.sun.target);
    this.storms = new StormViews(s);
    this.kites = new KiteViews(s);

    // The landscape is built once and drawn as a 3 x 3 grid of copies: the map wraps
    // around, so past every edge you see the other side of the map continue seamlessly.
    const land = this.landscape;
    const looksHere = w.mixed ? w.strips.map((z) => lookOf(z)) : [look];
    // The ground of a desert is green around its groves.
    const green = looksHere.some((l) => l.desert) ? oases(w) : null;
    land.add(this.buildTerrain(w, green));
    // (In a mixed world the streams are lava only in the zones that have it.)
    const looks = looksHere;
    const hot = looks.find((l) => l.lava);
    if (hot) land.add((this.lava = new Lava(w, hot.fogNear, hot.fogFar, dotTexture())).group);
    if (w.strips.some((z) => (z.streams ?? 'water') === 'water')) land.add(this.buildWater(w));
    for (const l of new Set(looks)) for (const m of this.buildBridges(w.mixed ? w.bridges.filter((b) => lookOf(w.zoneAt(b.center)) === l) : w.bridges, l)) land.add(m);
    const snowLook = looks.find((l) => l.snow);

    const rng = new Rng(42);
    const rot = () => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng.range(0, 6), 0));
    // In a mixed world each thing takes the colours of its zone (near a border, of one of the two, by chance).
    // Its own random numbers, so a world of one zone looks as it always did.
    const zoneRng = new Rng(45);
    const lookAt = (x: number) => lookFor(w, x, zoneRng);
    const tinted = (pick: (l: ZoneLook) => number) => (w.mixed ? 0xffffff : pick(look));
    const trunkColors: number[] = [];
    const blossomColors: number[] = [];
    const leafColors: number[] = [];
    /** Things all of one shape (in a desert another, if given) and, in each zone, of one colour; with snow on them where there is snow. */
    const scatter = (geo: THREE.BufferGeometry, all: THREE.Matrix4[], things: { pos: Vec2 }[], pick: (l: ZoneLook, i: number) => number, inDesert = geo) => {
      const bare = [geo, inDesert].map((shape) => ({ shape, at: [] as THREE.Matrix4[], colors: [] as number[] }));
      const snowed: THREE.Matrix4[] = [];
      all.forEach((m, i) => {
        const l = w.mixed ? lookAt(things[i].pos.x) : look;
        if (l.snow) snowed.push(m);
        else {
          const to = bare[l.desert ? 1 : 0];
          to.at.push(m);
          to.colors.push(pick(l, i));
        }
      });
      for (const { shape, at, colors } of bare) if (at.length) land.add(instanced(shape, lambert(0xffffff, true), at, true, undefined, colors));
      if (snowLook) land.add(instanced(snowCapped(geo, pick(snowLook, 0)), snowy(), snowed, true, snowLook.snow));
    };

    // Trees: blossom trees in the open, dark green ones in groves.
    const trunks: THREE.Matrix4[] = [];
    const blossomCrowns: THREE.Matrix4[] = [];
    const leafCrowns: THREE.Matrix4[] = [];
    const snowCrowns: THREE.Matrix4[] = [];
    const desert = looks.find((l) => l.desert)?.desert;
    const plants = desert && new DesertPlants(desert);
    for (const t of w.trees) {
      const y = w.terrainAt(t.pos.x, t.pos.z) - 0.1;
      const l = w.mixed ? lookAt(t.pos.x) : look;
      if (plants && l.desert) {
        this.occluders.push(...plants.add(plantOf(w, t), t, y));
        continue;
      }
      const trunkH = t.height * 0.45;
      const k = t.trunkRadius / 0.3;
      trunks.push(compose(t.pos.x, y + trunkH / 2, t.pos.z, new THREE.Quaternion(), k, trunkH, k));
      const r = t.blossom ? t.height * 0.42 : t.height * 0.38;
      const cy = y + trunkH + r * 0.7;
      const snowed = !t.blossom && !!l.snow;
      (t.blossom ? blossomCrowns : snowed ? snowCrowns : leafCrowns).push(compose(t.pos.x, cy, t.pos.z, rot(), r, r * 0.85, r));
      if (w.mixed) trunkColors.push(l.trunk);
      if (w.mixed && !snowed) {
        const palette = t.blossom ? l.blossom : l.leaves;
        const list = t.blossom ? blossomColors : leafColors;
        list.push(palette[(list.length * 7 + (list.length >> 2)) % palette.length]);
      }
      this.occluders.push({ c: new THREE.Vector3(t.pos.x, cy, t.pos.z), r: r * 0.95 });
    }
    if (trunks.length) land.add(instanced(new THREE.CylinderGeometry(0.22, 0.32, 1, 7), lambert(tinted((l) => l.trunk)), trunks, true, undefined, w.mixed ? trunkColors : undefined));
    const crownGeo = new THREE.IcosahedronGeometry(1, 1);
    if (blossomCrowns.length) land.add(instanced(crownGeo, lambert(0xffffff, true), blossomCrowns, true, look.blossom, w.mixed ? blossomColors : undefined));
    if (leafCrowns.length) land.add(instanced(crownGeo, lambert(0xffffff, true), leafCrowns, true, look.leaves, w.mixed ? leafColors : undefined));
    if (snowLook) land.add(instanced(snowCapped(crownGeo, snowLook.leaves[0]), snowy(), snowCrowns, true, snowLook.snow));

    // Boulders.
    const boulders = w.boulders.map((b) => {
      const y = w.terrainAt(b.pos.x, b.pos.z);
      this.occluders.push({ c: new THREE.Vector3(b.pos.x, y + b.height * 0.4, b.pos.z), r: b.radius * 0.9 });
      return compose(b.pos.x, y + b.height * 0.25, b.pos.z, rot(), b.radius, b.height, b.radius);
    });
    scatter(new THREE.DodecahedronGeometry(1, 0), boulders, w.boulders, (l) => l.boulder);
    if (plants) {
      land.add(...plants.meshes());
      const big = w.boulders.filter((b) => lookOf(w.zoneAt(b.pos)).desert);
      const stacks = pillars(big, (b) => w.terrainAt(b.pos.x, b.pos.z), desert!.pillar);
      if (stacks.length) land.add(...stacks);
    }

    // Bushes, where flowers hide.
    const bushes = w.bushes.map((b) =>
      compose(b.pos.x, w.terrainAt(b.pos.x, b.pos.z) + b.radius * 0.5, b.pos.z, rot(), b.radius, b.radius * 0.75, b.radius),
    );
    scatter(crownGeo, bushes, w.bushes, (l, i) => (l.bushes ? l.bushes[(i * 7 + (i >> 2)) % l.bushes.length] : l.bush), shrub());

    // Grass tufts: in a mixed world, each strip as many per square meter as its zone has on a map of 320 x 320 m.
    const tufts: THREE.Matrix4[] = [];
    const greenRng = new Rng(47);
    const tuftColors: number[] = [];
    looks.forEach((l, k) => {
      const count = w.mixed ? Math.round((l.tufts * w.stripWidth * w.sizeZ) / (320 * 320)) : l.tufts;
      for (let i = 0; i < count; i++) {
        let x = rng.range(-w.halfX, w.halfX);
        const z = rng.range(-w.halfZ, w.halfZ);
        if (w.mixed) x = wrapX(k * w.stripWidth + x * (w.stripWidth / w.sizeX));
        if (w.isWater({ x, z })) continue;
        // On bare sand hardly any grass grows.
        if (green && l.desert && greenRng.next() > 0.06 + greenAt(w, green, x, z)) continue;
        const h = rng.range(0.15, 0.35);
        tufts.push(compose(x, w.terrainAt(x, z) + h / 2, z, rot(), 1, h, 1));
        if (w.mixed) tuftColors.push(lookAt(x).tuft);
      }
    });
    land.add(instanced(new THREE.ConeGeometry(0.07, 1, 4), lambert(tinted((l) => l.tuft)), tufts, false, undefined, w.mixed ? tuftColors : undefined));
    const icy = looks.find((l) => l.crystals !== undefined);
    if (icy) this.buildCrystals(w, land, icy.crystals!);
    looks.forEach((l, k) => {
      if (l.clouds) this.buildClouds(w, land, l.clouds, w.mixed ? k : undefined);
    });
    // Petals, leaves or snow: one for each look that has them.
    for (const l of new Set(looks)) {
      if (!l.air) continue;
      const air = new ZoneAir(l.air, dotTexture());
      this.airs.push({ look: l, air });
      s.add(air.points);
    }

    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const copy = i === 0 && j === 0 ? land : land.clone();
        copy.position.set(i * w.sizeX, 0, j * w.sizeZ);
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

  /** In a mixed world: the sky, fog and light of the zones where you are, shading from one into the next as you walk. */
  private blendLookAt(w: World, x: number) {
    for (const { look, air } of this.airs) {
      const share = w.mixAt(x).reduce((sum, m) => sum + (lookOf(w.strips[m.strip]) === look ? m.weight : 0), 0);
      air.points.visible = share > 0.02;
      (air.points.material as THREE.PointsMaterial).opacity = 0.9 * share;
    }
    if (Math.abs(x - this.lookX) < 0.5) return;
    this.lookX = x;
    const look = (this.look = blendLook(w, x));
    this.viewCone.setVeil(look.veil);
    (this.scene.background as THREE.Color).set(look.sky);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(look.sky);
    fog.near = look.fogNear;
    fog.far = look.fogFar;
    this.hemi.color.set(look.skyLight);
    this.hemi.groundColor.set(look.groundLight);
    this.hemi.intensity = look.skyPower;
    this.sun.color.set(look.sun);
  }

  /** Ice crystals leaning out around the bigger boulders (which are solid anyway). */
  private buildCrystals(w: World, land: THREE.Group, color: number) {
    const rng = new Rng(43);
    const crystals: THREE.Matrix4[] = [];
    for (const b of w.boulders) {
      if (b.radius < 1.1) continue;
      if (w.mixed && lookOf(w.zoneAt(b.pos)).crystals === undefined) continue;
      const y = w.terrainAt(b.pos.x, b.pos.z);
      const turn = rng.range(0, Math.PI * 2);
      for (let k = 0; k < 5; k++) {
        const a = turn + (k * Math.PI * 2) / 5 + rng.range(-0.4, 0.4);
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(0.15, 0.5), a, 0, 'YXZ'));
        const h = rng.range(1.4, 3.6);
        const r = h * rng.range(0.1, 0.15);
        crystals.push(compose(b.pos.x + Math.sin(a) * b.radius * 0.7, y + h * 0.4, b.pos.z + Math.cos(a) * b.radius * 0.7, q, r, h, r));
      }
    }
    // A six-sided column that ends in a point.
    const shape = [[0.75, -0.5], [1, 0.15], [0, 0.5]].map(([x, h]) => new THREE.Vector2(x, h));
    const mat = new THREE.MeshPhongMaterial({ color, emissive: color, emissiveIntensity: 0.3, specular: 0xffffff, shininess: 60, flatShading: true });
    land.add(instanced(new THREE.LatheGeometry(shape, 6), mat, crystals, true));
  }

  /** Puffy clouds high over the land. */
  private buildClouds(w: World, land: THREE.Group, n: number, strip?: number) {
    const rng = new Rng(44 + (strip ?? 0));
    const puffs: THREE.Matrix4[] = [];
    // Over a strip of a mixed world: as many over it as over that zone's own map, for the area.
    if (strip !== undefined) n = Math.round((n * w.stripWidth * w.sizeZ) / (260 * 260));
    for (let i = 0; i < n; i++) {
      let x = rng.range(-w.halfX, w.halfX);
      if (strip !== undefined) x = wrapX(strip * w.stripWidth + x * ((w.stripWidth - 20) / w.sizeX));
      const z = rng.range(-w.halfZ, w.halfZ);
      const y = rng.range(48, 66);
      for (let k = 0; k < 4; k++) {
        const r = rng.range(4, 8);
        puffs.push(compose(x + (k - 1.5) * 6, y + rng.range(-1, 1), z + rng.range(-3, 3), new THREE.Quaternion(), r, r * 0.45, r * 0.8));
      }
    }
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
    const mesh = instanced(new THREE.IcosahedronGeometry(1, 2), mat, puffs, false);
    mesh.receiveShadow = false;
    land.add(mesh);
  }

  private buildTerrain(w: World, green: Float32Array | null): THREE.Object3D {
    const geo = new THREE.PlaneGeometry(w.sizeX, w.sizeZ, w.sizeX, w.sizeZ); // one vertex per meter
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const grass = new THREE.Color(this.look.grass);
    const lush = new THREE.Color(this.look.lush);
    const dry = new THREE.Color(this.look.dry);
    const rock = new THREE.Color(this.look.rock);
    const mud = new THREE.Color(this.look.mud);
    const bed = new THREE.Color(this.look.bed);
    // Lava, where there is any; near the border of a zone that has it, less.
    const lavaGlow = (w.mixed ? w.strips.map((z) => lookOf(z)) : [this.look]).find((l) => l.lava)?.lava?.glow;
    const glow = new THREE.Color(lavaGlow ?? 0);
    const ember = new THREE.Color();
    const c = new THREE.Color();
    const desert = (w.mixed ? w.strips.map((z) => lookOf(z)) : [this.look]).find((l) => l.desert)?.desert;
    const oasis = new THREE.Color(desert?.oasis ?? 0);
    const layers = (desert?.layers ?? []).map((l) => new THREE.Color(l));
    // In a mixed world the ground's colours shade from zone to zone, by x (one set for each meter across).
    const columns = new Map<number, THREE.Color[]>();
    const columnAt = (x: number) => {
      const key = Math.round(x);
      let cols = columns.get(key);
      if (!cols) {
        cols = [(l: ZoneLook) => l.grass, (l: ZoneLook) => l.lush, (l: ZoneLook) => l.dry, (l: ZoneLook) => l.rock, (l: ZoneLook) => l.mud, (l: ZoneLook) => l.bed].map((pick) =>
          blendColor(w, key, pick),
        );
        columns.set(key, cols);
      }
      return cols;
    };
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = w.terrainAt(x, z);
      pos.setY(i, y);
      if (w.mixed) [grass, lush, dry, rock, mud, bed].forEach((col, k) => col.copy(columnAt(x)[k]));
      const slope =
        Math.abs(w.terrainAt(x + 1, z) - w.terrainAt(x - 1, z)) + Math.abs(w.terrainAt(x, z + 1) - w.terrainAt(x, z - 1));
      const sd = w.streamDistAt({ x, z });
      c.copy(grass).lerp(y > 4 ? dry : lush, Math.min(1, Math.abs(y - 1) / 10));
      const sand = desert ? desertShare(w, x) : 0;
      // Hills in a desert show the layers they are made of; what grows in a grove covers them.
      if (sand) {
        if (y > 2.5) c.lerp(layers[Math.floor(y / 0.9) % layers.length], 0.5 * sand * Math.min(1, (y - 2.5) / 2));
        if (green) c.lerp(oasis, 0.85 * sand * greenAt(w, green, x, z));
      }
      if (slope > 1.1) c.lerp(rock, Math.min(1, (slope - 1.1) * 1.2));
      const lava = lavaGlow === undefined ? 0 : lavaShare(w, x);
      // (The edge of a canyon is bare rock, in a narrower band than the mud along water.)
      const canyon = w.streamKindAt(x) === 'canyon';
      if (canyon) c.lerp(rock, 0.85 * Math.exp(-Math.max(0, sd - STREAM_HALF_WIDTH) / 1.2));
      else if (sd < STREAM_HALF_WIDTH + 2.5 * (1 - lava)) c.lerp(sd < STREAM_HALF_WIDTH ? bed : mud, sd < STREAM_HALF_WIDTH ? 1 : 0.7);
      // Lava burns the snow off its banks, and lights them up.
      if (lava && sd > STREAM_HALF_WIDTH) c.lerp(mud, lava * Math.exp((STREAM_HALF_WIDTH - sd) / 1.6)).add(ember.copy(glow).multiplyScalar(0.5 * lava * Math.exp((STREAM_HALF_WIDTH - sd) / 1.3)));
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.receiveShadow = true;
    return hasCanyons(w) ? new THREE.Group().add(mesh, cutCanyons(w, geo)) : mesh;
  }

  private buildWater(w: World): THREE.Group {
    const group = new THREE.Group();
    const mat = new THREE.MeshPhongMaterial({
      color: w.mixed ? 0xffffff : this.look.water,
      vertexColors: w.mixed,
      transparent: true,
      opacity: 0.82,
      shininess: 90,
      specular: this.look.waterShine,
      side: THREE.DoubleSide,
    });
    for (const s of w.streams) {
      for (const part of streamParts(w, s, 'water')) {
        const geo = ribbon(part.points, part.height);
        if (w.mixed) {
          const colors = part.points.flatMap((p) => {
            const col = blendColor(w, p.x, (l) => l.water);
            return [col.r, col.g, col.b, col.r, col.g, col.b];
          });
          geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        }
        group.add(new THREE.Mesh(keepKind(w, geo, 'water'), mat));
      }
    }
    const fall = falls(w, 'water', 5, 1);
    if (fall) {
      const wet = w.strips.find((z) => (z.streams ?? 'water') === 'water')!;
      this.waterfalls = new Waterfalls(fall, lookOf(wet).water);
      group.add(this.waterfalls.mesh);
    }
    return group;
  }

  /**
   * All bridges, as one mesh of decks and one of rails and posts: as separate planks and posts, times the
   * nine copies of the land, they were hundreds of draw calls each frame.
   */
  private buildBridges(bridges: Bridge[], look: ZoneLook): THREE.Mesh[] {
    if (!bridges.length) return [];
    const decks: THREE.BufferGeometry[] = [];
    const rails: THREE.BufferGeometry[] = [];
    for (const b of bridges) {
      const place = compose(
        b.center.x, (b.yA + b.yB) / 2, b.center.z,
        new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.atan2(b.yB - b.yA, b.length), heading(b.dir), 0, 'YXZ')),
        1, 1, 1,
      );
      const box = (to: THREE.BufferGeometry[], w: number, h: number, l: number, x: number, y: number, z: number) =>
        to.push(new THREE.BoxGeometry(w, h, l).translate(x, y, z).applyMatrix4(place));
      box(decks, b.width, 0.25, b.length, 0, 0, 0);
      for (const side of [-1, 1]) {
        const x = (side * b.width) / 2;
        box(rails, 0.12, 0.12, b.length, x, 0.85, 0);
        for (let t = -b.length / 2 + 0.3; t <= b.length / 2; t += 2) box(rails, 0.15, 1.6, 0.15, x, 0.1, t);
      }
    }
    const deck = new THREE.Mesh(mergeGeometries(decks), lambert(look.bridge?.deck ?? 0x8a6a42));
    deck.castShadow = true;
    deck.receiveShadow = true;
    return [deck, new THREE.Mesh(mergeGeometries(rails), lambert(look.bridge?.rail ?? 0x6b4f30))];
  }

  /**
   * The totem in the middle of a game's area, where you start (or join) the game: a
   * stone pedestal with what the game is about on top, so it is recognisable from
   * afar. The pigeon shoot has a big pigeon on a perch with a catapult leaning against it.
   * (A keep-up post gets its pile of balls from buildFieldMarker.)
   */
  private buildMarker(sport: Sport): GameMarker {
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
    if (sport === 'pigeons') {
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
      group.add(mergeStatic(shadow(catapult)));
    }
    shadow(sway);
    mergeStatic(sway);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.2, 2.6, 48),
      new THREE.MeshBasicMaterial({ color: 0x55cc55, transparent: true, opacity: 0.7, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    // No floating label or light beam: the totem and its ring mark the spot, for whoever finds it.
    group.add(pedestal, band, sway, ring);
    this.scene.add(group);
    return { group, ring, band, sway, boundary: null, arenaId: -1 };
  }

  /**
   * A keep-up post: the game totem's pedestal, with its reserve of beach balls piled on top
   * in a rim (7, then 4, then 1). The pile shrinks as the post hands balls out.
   */
  private buildFieldMarker(): GameMarker {
    const m = this.buildMarker('keepup');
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
    return mergeStatic(g);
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

  /** A soft glowing ring on the ground marks the edge of a game's area (no fence). */
  private placeMarker(m: GameMarker, a: Arena) {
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

  /** Debug mode: a thin beam on every deer, orange, or red while it is cornered. */
  private updateDeerDebug() {
    const deer = this.debug ? this.sim.deer.filter(alive) : [];
    this.placeBeams(this.deerBeams, deer, (d) => (d.state === 'cornered' ? 0xff2020 : 0xff8c1a));
  }

  /** Debug mode: a thin purple beam on every mushroom that can still be picked. */
  private updateMushroomDebug() {
    const growing = this.debug ? this.sim.mushrooms.filter((m) => m.state === 'growing') : [];
    this.placeBeams(this.mushroomBeams, growing, () => 0xb050ff);
  }

  /** Debug mode: a thin beam on every crown, gold while it lies there, pink while someone wears it. */
  private updateCrownDebug() {
    const crowns = this.debug ? this.sim.crowns.filter((c) => this.sim.hasCrown(c)) : [];
    this.placeBeams(this.crownBeams, crowns, (c) => (c.wearer === null ? CROWN_COLOR : 0xff3fa4));
    // Down to the ground, and through whatever its wearer hides in.
    for (const beam of this.crownBeams) {
      beam.position.y -= 1.5;
      const mat = beam.material as THREE.MeshBasicMaterial;
      mat.depthTest = false;
      mat.opacity = 0.8;
    }
  }

  /** Puts a thin beam on each of these, and hides the beams left over. */
  private placeBeams<T extends { pos: Vec2 }>(beams: THREE.Mesh[], on: T[], color: (t: T) => number) {
    while (beams.length < on.length) {
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 40, 6, 1, true),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, fog: false }),
      );
      this.scene.add(beam);
      beams.push(beam);
    }
    beams.forEach((beam, i) => {
      const t = on[i];
      beam.visible = !!t;
      if (!t) return;
      const at = this.near(t.pos);
      beam.position.set(at.x, this.sim.world.groundAt(t.pos) + 21.5, at.z);
      (beam.material as THREE.MeshBasicMaterial).color.setHex(color(t));
    });
  }

  /** Debug mode: a beam in the middle of each bloom and a low glowing wall along its edge, following the ground. */
  private updateBloomDebug() {
    const { sim } = this;
    const n = 96;
    while (this.debug && this.bloomViews.length < sim.blooms.length) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xff5fa2, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 40, 12, 1, true), mat);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * 6), 3));
      geo.setIndex(Array.from({ length: n }, (_, i) => [0, 1, 2, 1, 3, 2].map((k) => i * 2 + k)).flat());
      const edge = new THREE.Mesh(geo, mat);
      edge.frustumCulled = false; // its shape changes all the time
      this.scene.add(beam, edge);
      this.bloomViews.push({ beam, edge });
    }
    this.bloomViews.forEach(({ beam, edge }, i) => {
      const b = sim.blooms[i];
      beam.visible = edge.visible = this.debug && !!b;
      if (!beam.visible) return;
      const c = this.near(bloomPos(b, sim.time));
      beam.position.set(c.x, sim.world.groundAt(c) + 20, c.z);
      const pos = edge.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k <= n; k++) {
        const a = (k / n) * Math.PI * 2;
        const x = c.x + Math.sin(a) * BLOOM_RADIUS;
        const z = c.z + Math.cos(a) * BLOOM_RADIUS;
        const y = sim.world.groundAt({ x, z });
        pos.setXYZ(k * 2, x, y, z);
        pos.setXYZ(k * 2 + 1, x, y + 0.5, z);
      }
      pos.needsUpdate = true;
    });
  }

  /** One orb per charge left, circling the revival totem's pillar. */
  private updateChargeOrbs(tv: TotemView, charges: number, time: number) {
    const n = Math.min(charges, 12);
    if (n !== tv.orbCount) {
      tv.orbs.clear();
      for (let i = 0; i < n; i++) tv.orbs.add(new THREE.Mesh(CHARGE_ORB, tv.orbs.userData.mat as THREE.Material));
      tv.orbCount = n;
    }
    tv.orbs.children.forEach((o, i) => {
      const a = time * 0.9 + (i / n) * Math.PI * 2;
      o.position.set(Math.cos(a) * 0.85, 1.4 + Math.sin(time * 2 + i) * 0.08, Math.sin(a) * 0.85);
    });
  }

  /** Devil, angel, revival, judge and law totems: carved pillars. No light beam: they are there to be found. */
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
    } else if (t.kind === 'survival') {
      // A flame on top, and four torches around the pillar: stand together here.
      const fire = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 10), glowMat);
      fire.position.y = 0.45;
      spin.add(fire);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.3, 6), lambert(0x5a3a1e));
        stick.position.set(Math.cos(a) * 1.1, 0.65, Math.sin(a) * 1.1);
        const torch = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 8), glowMat);
        torch.position.set(Math.cos(a) * 1.1, 1.45, Math.sin(a) * 1.1);
        group.add(stick, torch);
      }
    } else if (t.kind === 'law') {
      // A constable: a tall dark helmet with a silver badge, a belt, and a blue lamp turning above.
      const cloth = lambert(0x16233f);
      const silver = lambert(0xdfe6ee);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.08, 18), cloth);
      brim.position.y = 2.6;
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), cloth);
      helmet.scale.y = 1.4;
      helmet.position.y = 2.6;
      const crest = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 5), silver);
      crest.rotation.x = Math.PI / 2 - 0.25;
      crest.position.set(0, 2.88, 0.47);
      const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 5), silver);
      badge.rotation.x = Math.PI / 2;
      badge.position.set(0.2, 1.65, 0.45);
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.53, 0.55, 0.14, 7), cloth);
      belt.position.y = 1;
      group.add(brim, helmet, crest, badge, belt);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.32, 10), glowMat);
      lamp.position.y = 1.15;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.06), glowMat);
      beam.position.y = 1.15;
      spin.add(lamp, beam);
    } else if (t.kind === 'judge') {
      // A judge, for ghosts only: a black robe, a white curled wig, a gavel, and the scales of justice turning above.
      const wigMat = lambert(0xf4f1e8);
      for (let i = 0; i < 3; i++) {
        for (const side of [-1, 1]) {
          const curl = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), wigMat);
          curl.position.set(0.44 * side, 2.5 - i * 0.24, -0.05);
          group.add(curl);
        }
      }
      const wigTop = new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), wigMat);
      wigTop.position.y = 2.42;
      group.add(wigTop);
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.04), lambert(0xffffff));
      collar.position.set(0, 1.75, 0.5);
      group.add(collar);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.7, 6), lambert(0x5a3a1e));
      handle.position.set(0.55, 1.2, 0.25);
      handle.rotation.z = 0.5;
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.36, 10), lambert(0x6a4424));
      head.position.set(0.72, 1.5, 0.25);
      head.rotation.z = 0.5 + Math.PI / 2;
      group.add(handle, head);
      const scales = new THREE.Group();
      scales.position.y = 0.55;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), glowMat);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.04), glowMat);
      beam.position.y = 0.25;
      scales.add(post, beam);
      for (const side of [-1, 1]) {
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 4), glowMat);
        cord.position.set(0.42 * side, 0.1, 0);
        const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.08, 0.05, 12), glowMat);
        pan.position.set(0.42 * side, -0.07, 0);
        scales.add(cord, pan);
      }
      spin.add(scales);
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
    const orbs = new THREE.Group();
    orbs.userData.mat = glowMat;
    group.add(orbs);
    mergeStatic(spin);
    mergeStatic(group, [spin, orbs]);
    // No label: the shape and colour tell the totems apart.
    this.scene.add(group);
    tv = { group, spin, kind: t.kind, orbs, orbCount: 0 };
    if (t.kind === 'survival' || t.kind === 'devil') {
      // The ring shows who is close enough to join while a gathering runs.
      const zone = new THREE.Mesh(
        new THREE.RingGeometry(SURVIVAL_RANGE - 0.25, SURVIVAL_RANGE, 64),
        new THREE.MeshBasicMaterial({ color: look.glow, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }),
      );
      zone.rotation.x = -Math.PI / 2;
      zone.position.y = 0.08;
      zone.visible = false;
      group.add(zone);
      tv.zone = zone;
    }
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
    const shoes: THREE.Mesh[] = [];
    const leg = (side: number) => {
      const g = new THREE.Group();
      g.position.set(0.12 * side, 0.36, 0);
      g.add(mesh(CHAR_GEO.limb, pants, 0, -0.16, 0));
      const shoe = mesh(CHAR_GEO.shoe, shoeMat, 0, -0.3, 0.04);
      shoe.scale.set(1, 0.7, 1.35);
      g.add(shoe);
      shoes.push(shoe);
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
    head.position.y = HEAD_Y;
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
    const flush: THREE.Mesh[] = [];
    const sweat: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const eye = mesh(CHAR_GEO.eye, EYE_MAT, 0.13 * side, 0.0, 0.37, false);
      eye.scale.set(0.85, 1.2, 0.6);
      eyes.push(eye);
      head.add(eye);
      head.add(mesh(CHAR_GEO.shine, SHINE_MAT, 0.13 * side + 0.02, 0.03, 0.405, false));
      const cheek = mesh(CHAR_GEO.cheek, CHEEK_MAT, 0.23 * side, -0.1, 0.32, false);
      cheek.lookAt(cheek.position.clone().multiplyScalar(2));
      head.add(cheek);
      // Red with effort: grows over the cheek as sprint boots tire them out.
      const red = mesh(CHAR_GEO.cheek, FLUSH_MAT, 0.233 * side, -0.1, 0.326, false);
      red.lookAt(red.position.clone().multiplyScalar(2));
      red.visible = false;
      red.renderOrder = 1; // over the pink cheek, not mixed with it
      flush.push(red);
      head.add(red);
    }
    for (let i = 0; i < SWEAT_DROPS; i++) {
      const drop = mesh(CHAR_GEO.sweat, SWEAT_MAT, 0, 0, 0, false);
      drop.visible = false;
      sweat.push(drop);
      head.add(drop);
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
    // Quest looks: red horns, red eyes and a pointed tail for the devil's hunters; a golden
    // halo and white wings for the angel's. Bold, so they can be told apart from afar.
    const horns = new THREE.Group();
    for (const side of [-1, 1]) {
      const horn = mesh(QUEST_LOOK.horn, QUEST_LOOK.hornMat, 0.26 * side, 0.42, 0.06, false);
      horn.rotation.z = -0.5 * side;
      horn.rotation.x = -0.15;
      horns.add(horn);
    }
    const tail = new THREE.Group();
    tail.position.set(0, 0.42, -0.2);
    tail.add(mesh(QUEST_LOOK.tail, QUEST_LOOK.hornMat, 0, 0, 0, false));
    const tip = mesh(QUEST_LOOK.tailTip, QUEST_LOOK.hornMat, 0, 0.36, -0.6, false);
    tip.scale.set(1, 1, 0.35);
    tip.rotation.x = -0.5;
    tail.add(tip);
    tail.visible = false;
    body.add(tail);
    const halo = mesh(QUEST_LOOK.halo, QUEST_LOOK.haloMat, 0, 0.62, 0, false);
    halo.rotation.x = Math.PI / 2;
    // Each wing: three white feathers fanned out from a pivot between the shoulder blades.
    const wings: THREE.Object3D[] = [];
    for (const side of [-1, 1]) {
      const wing = new THREE.Group();
      wing.position.set(0.08 * side, 0.86, -0.2);
      for (let i = 0; i < 3; i++) {
        // Long feathers that reach well past the shoulders, tilted up, so they show from the front too.
        const f = mesh(QUEST_LOOK.feather, QUEST_LOOK.wingMat, (0.42 - i * 0.06) * side, 0.2 - i * 0.12, -0.06, false);
        f.scale.set(0.95 - i * 0.18, 0.22, 0.07);
        f.rotation.z = (0.6 - i * 0.32) * side;
        wing.add(f);
      }
      wing.visible = false;
      body.add(wing);
      wings.push(wing);
    }
    // A duelist ties on a red headband, its two ribbons hanging at the back.
    const duelBand = new THREE.Group();
    const ring = mesh(QUEST_LOOK.band, QUEST_LOOK.bandMat, 0, 0.14, 0, false);
    ring.rotation.x = Math.PI / 2;
    duelBand.add(ring);
    for (const side of [-1, 1]) {
      const ribbon = mesh(QUEST_LOOK.ribbon, QUEST_LOOK.bandMat, 0.06 * side, 0.0, -0.42, false);
      ribbon.rotation.z = 0.25 * side;
      ribbon.rotation.x = -0.3;
      duelBand.add(ribbon);
    }
    // A survivor carries a small flame over its head.
    const flame = mesh(QUEST_LOOK.flame, QUEST_LOOK.flameMat, 0, 0.78, 0, false);
    horns.visible = halo.visible = duelBand.visible = flame.visible = false;
    head.add(horns, halo, duelBand, flame);

    // Gear: what the player carries (the shield on the left arm, the rest in the right hand), or the slingshot.
    const gear = new Map<Weapon, THREE.Object3D>();
    for (const w of WEAPONS) {
      const o = buildWeapon(w.id);
      o.visible = false;
      (onLeftArm(w.id) ? armL : armR).add(o);
      gear.set(w.id, o);
    }
    // The slingshot everyone has: a forked stick with a rubber band.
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
    armR.add(catapult);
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
    const trail = new THREE.Mesh(slashGeo(SWORD_RANGE, SWORD_ARC), SLASH_MAT.clone());
    trail.rotation.x = -Math.PI / 2;
    trail.position.y = 0.9;
    trail.visible = false;
    root.add(trail);
    catapult.visible = false;
    // Stunned: three little stars circle over the head.
    const stars = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const star = new THREE.Mesh(STAR_GEO, STAR_MAT);
      const a = (i / 3) * Math.PI * 2;
      star.position.set(Math.sin(a) * 0.32, 0, Math.cos(a) * 0.32);
      stars.add(star);
    }
    stars.position.y = 0.55;
    stars.visible = false;
    head.add(stars);

    body.add(legL, legR, torso, armL, armR, head);
    root.add(body);

    const label = document.createElement('div');
    label.className = 'player-label' + (p.isHuman ? ' me' : '');
    const pickBar = document.createElement('div');
    pickBar.className = 'pick-bar';
    pickBar.innerHTML = '<div></div>';
    const wrap = document.createElement('div');
    wrap.className = 'label-wrap';
    const emote = document.createElement('div');
    emote.className = 'emote';
    wrap.append(emote, label, pickBar);
    const obj = new CSS2DObject(wrap);
    obj.position.y = LABEL_Y;
    root.add(obj);
    const beacon = new THREE.Mesh(QUEST_LOOK.beacon, QUEST_LOOK.beaconMat);
    beacon.position.y = 20;
    beacon.visible = false;
    root.add(beacon);
    this.scene.add(root);
    pv = { root, body, head, armL, armR, legL, legR, label, pickBar, bob: 0, blink: 2 + rng.next() * 3, eyes, gear, slingshot: catapult, stars, horns, halo, band: duelBand, flame, beacon, ghost: false, follow: 0, wasSwinging: false, swingStep: 0, trail, nocked, labelObj: obj, labelHtml: '', emote, emoteUntil: 0, shadows: true, yaw: p.facing, speed: 0, creep: 0, prone: 0, shoes, tired: 0, flush, sweat, seeThrough: false, seeMats: new Map(), seeOpacity: -1, sprout, outfitKey: '', outfit: [], flappers: [], tail, wings, worn: {}, haloY: 0.62 };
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

  /** The hidden crowns: on the ground with a glow, or on the head of whoever wears it, for those who see them. */
  private drawCrowns(time: number) {
    const { sim } = this;
    const w = sim.world;
    while (this.crownViews.length < sim.crowns.length) {
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.sparkleTexture, color: 0xffd23f, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      const crown = buildCrown();
      this.scene.add(crown, glow);
      this.crownViews.push({ crown, glow });
    }
    this.crownViews.forEach(({ crown, glow }, i) => {
      const c: CrownSpot | undefined = sim.crowns[i];
      const here = !!c && sim.hasCrown(c);
      crown.visible = glow.visible = false;
      if (!here) return;
      if (c.wearer === null) {
        const at = this.near(c.pos);
        const ground = w.groundAt(c.pos);
        crown.visible = glow.visible = true;
        crown.position.set(at.x, ground + 0.35 + 0.08 * Math.sin(time * 2), at.z);
        crown.rotation.set(0, time, 0);
        crown.scale.setScalar(1.6);
        glow.position.set(at.x, ground + 0.7, at.z);
        glow.scale.setScalar(2.2 + 0.3 * Math.sin(time * 4));
        return;
      }
      // (Only for those who see the wearer: a crown floating about would give them away.)
      const p = sim.player(c.wearer);
      const pv = p && this.players.get(p.id);
      if (!p || !pv?.root.visible || !sim.canSeePlayer(this.viewer, p)) {
        // Debug mode: it does show where someone hides with it.
        crown.visible = this.debug;
        const at = this.near(c.pos);
        crown.position.set(at.x, w.groundAt(c.pos) + 1.4, at.z);
        crown.rotation.set(0, time, 0);
        crown.scale.setScalar(1.6);
        return;
      }
      crown.visible = true;
      crown.scale.setScalar(1.15);
      pv.head.updateWorldMatrix(true, false);
      crown.position.set(0, Math.max(0.3, pv.haloY - 0.3), 0).applyMatrix4(pv.head.matrixWorld);
      pv.head.getWorldQuaternion(crown.quaternion);
      if (p.crown && sim.time < p.crown.glintUntil) {
        glow.visible = true;
        glow.position.copy(crown.position);
        glow.scale.setScalar(3.5 + Math.sin(time * 20));
      }
    });
  }

  /** Mushrooms the viewer can see grow into view; a picked one shrinks away, a rotten one goes brown and slumps. */
  private updateMushrooms(me: Player, dt: number, time: number) {
    const sim = this.sim;
    const live = new Set<number>();
    for (const m of sim.mushrooms) {
      live.add(m.id);
      const mv = this.mushroomView(m);
      const mp = this.near(m.pos);
      const ground = sim.world.terrainAt(m.pos.x, m.pos.z);
      mv.root.position.set(mp.x, ground, mp.z);
      mv.glow.position.set(mp.x, ground + 1.2 + 0.1 * Math.sin(time * 2 + m.id), mp.z);
      const seen = m.state === 'rotten' ? !me.ghost && dist(me.pos, m.pos) < 25 : (this.debug && m.state === 'growing') || sim.canSeeMushroom(me, m);
      mv.shown += ((seen ? 1 : 0) - mv.shown) * Math.min(1, dt * (m.state === 'picked' ? 10 : 4));
      if (m.state === 'rotten' && !mv.rotten) {
        mv.rotten = true;
        mv.root.traverse((o) => {
          if (o instanceof THREE.Mesh) o.material = ROTTEN_MAT;
        });
        mv.root.scale.y = 0.45;
        mv.root.rotation.z = 0.35;
      }
      if (!mv.rotten) mv.root.scale.setScalar(Math.max(0.001, mv.shown * 1.25));
      else mv.root.scale.set(1.25, 0.55, 1.25);
      mv.root.visible = mv.shown > 0.01;
      const glow = m.state === 'growing' ? mv.shown * (0.9 + 0.25 * Math.sin(time * 4 + m.id)) : 0;
      mv.glow.scale.setScalar(Math.max(0.001, glow * 2.2));
    }
    for (const [id, mv] of this.mushrooms) {
      if (live.has(id)) continue;
      this.scene.remove(mv.root, mv.glow);
      this.mushrooms.delete(id);
    }
  }

  /** Deer graze with their heads down, hop, leap away in long bounds, and dart about in quick hops when cornered. A dead one falls on its side, and fades from the land. */
  private updateDeer(me: Player, dt: number, time: number) {
    const sim = this.sim;
    const live = new Set<number>();
    for (const d of sim.deer) {
      live.add(d.id);
      let dv = this.deerViews.get(d.id);
      if (!dv) {
        dv = { ...buildDeer(d.id % 5 === 1), shown: 0, stride: d.id, graze: 0 };
        dv.root.rotation.y = d.facing;
        this.scene.add(dv.root);
        this.deerViews.set(d.id, dv);
      }
      const dead = d.state === 'dead';
      const seen = (this.debug || sim.canSeeDeer(me, d)) && !(dead && sim.time - d.until > DEER_GONE_SECONDS - 0.4);
      dv.shown += ((seen ? 1 : 0) - dv.shown) * Math.min(1, dt * 6);
      dv.root.visible = dv.shown > 0.01;
      dv.root.scale.setScalar(Math.max(0.001, dv.shown));
      const at = this.near(d.pos);
      const speed = Math.hypot(d.vel.x, d.vel.z);
      // A bound every 4 m at full speed, and small hops while grazing. The hop aside is a single one.
      dv.stride += (speed > DEER_SPEED / 2 ? speed / 4 : 2) * Math.PI * dt;
      const airborne = d.state === 'dodge' ? Math.max(0, Math.sin((Math.PI * (sim.time - (d.until - DODGE_HOP - DODGE_LAND))) / DODGE_HOP)) * (speed > 0 ? 1 : 0) : speed > 0 ? Math.abs(Math.sin(dv.stride)) : 0;
      const height = d.state === 'flee' ? 0.8 : d.state === 'cornered' ? 0.35 : d.state === 'dodge' ? 0.5 : 0.25;
      dv.root.position.set(at.x, sim.world.groundAt(d.pos) + airborne * height, at.z);
      let turn = d.facing - dv.root.rotation.y;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      dv.root.rotation.y += turn * Math.min(1, dt * 12);
      if (dead) dv.root.rotation.z += (Math.PI / 2 - dv.root.rotation.z) * Math.min(1, dt * 9);
      dv.body.rotation.x = d.state === 'flee' ? -0.2 * Math.cos(dv.stride) * Math.sign(Math.sin(dv.stride)) : 0;
      dv.body.position.x = d.state === 'cornered' ? 0.02 * Math.sin(time * 45 + d.id) : 0;
      // Front legs reach forward and hind legs back in the air.
      const reach = airborne * (d.state === 'flee' ? 1 : 0.5);
      dv.legs.forEach((leg, i) => (leg.rotation.x = (i < 2 ? -1 : 1) * reach));
      // While you sneak up on it, its head tells whether it looks your way: up, or down in the grass.
      const stalked = me.sneaking && !me.ghost && dist(me.pos, d.pos) <= DEER_SIGHT;
      const down = d.state === 'graze' && (stalked ? !deerWatches(d, me) : Math.sin(time * 0.5 + d.id * 1.7) > -0.4) ? 1 : 0;
      dv.graze += (down - dv.graze) * Math.min(1, dt * 4);
      dv.neck.rotation.x = 0.45 + dv.graze * (1.75 + 0.06 * Math.sin(time * 7 + d.id));
    }
    for (const [id, dv] of this.deerViews) {
      if (live.has(id)) continue;
      this.scene.remove(dv.root);
      this.deerViews.delete(id);
    }
  }

  private mushroomView(m: Mushroom) {
    let mv = this.mushrooms.get(m.id);
    if (mv) return mv;
    const root = buildMushroom();
    root.rotation.y = m.id * 2.4;
    root.scale.setScalar(0.001);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.sparkleTexture, color: 0xff5040, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    glow.scale.setScalar(0.001);
    this.scene.add(root, glow);
    mv = { root, glow, shown: 0, rotten: false };
    this.mushrooms.set(m.id, mv);
    return mv;
  }

  private flowerView(f: Flower): FlowerView {
    let fv = this.flowers.get(f.id);
    if (fv) return fv;
    const ground = this.sim.world.terrainAt(f.pos.x, f.pos.z);
    const root = new THREE.Group();
    const parts = this.flowerParts;
    const petalMat = new THREE.MeshLambertMaterial({ color: f.color, emissive: f.color, emissiveIntensity: 0.25 });
    root.add(new THREE.Mesh(parts.stalk.geometry, parts.stalk.material), new THREE.Mesh(parts.petals, petalMat));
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
    const jx = me.pos.x - this.focus.x - wrapDX(me.pos.x - this.focus.x);
    const jz = me.pos.z - this.focus.z - wrapDZ(me.pos.z - this.focus.z);
    if (jx || jz) for (const q of this.particles) q.mesh.position.add(new THREE.Vector3(jx, 0, jz));
    this.focus = { ...me.pos };

    this.drawBikes(dt, time);
    this.drawZeppelins(dt, time);
    for (const p of sim.players) {
      const pv = this.playerView(p);
      // With big crowds, skip what is far away: no model beyond 120 m, no name tag beyond 45 m, no shadow beyond 30 m.
      const dView = dist(p.pos, me.pos);
      // A hidden sneaker you have been looking at, but not long enough to spot, fades in bit by bit.
      const seen = sim.canSeePlayer(me, p);
      const since = me.watching[p.id];
      const glimpse = seen ? 1 : since !== undefined ? Math.min(1, (sim.time - since) / sim.spotSeconds(p)) : 0;
      pv.root.visible = dView < 120 && glimpse > 0;
      if (!pv.root.visible) {
        pv.labelObj.visible = false;
        continue;
      }
      pv.labelObj.visible = (p === me || dView < 45) && seen;
      const shadows = dView < 30;
      if (shadows !== pv.shadows) {
        pv.shadows = shadows;
        pv.body.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material !== GHOST_MAT && o !== pv.trail) o.castShadow = shadows && !pv.seeThrough;
        });
      }
      // On a bike: 0 standing next to it, 1 in the saddle or on the back. The bike as drawn carries its riders.
      const ride = p.ride;
      const bike = ride ? this.bikeViews.get(ride.vehicle) : undefined;
      const mounting = ride && ride.phase !== 'riding' ? Math.max(0, Math.min(1, (sim.time - ride.start) / Math.max(0.01, ride.end - ride.start))) : null;
      const ship = ride ? this.zeppelinViews.get(ride.vehicle) : undefined;
      const seated = !ride || !(bike || ship) ? 0 : mounting === null ? 1 : ride.phase === 'on' ? mounting : 1 - mounting;
      const driver = ride?.seat === 'driver';
      let pos = p.pos;
      if (bike && ride!.phase !== 'on')
        pos = driver ? bike.pos : { x: bike.pos.x - Math.sin(bike.yaw) * BIKE_SEAT_GAP, z: bike.pos.z - Math.cos(bike.yaw) * BIKE_SEAT_GAP };
      let y = w.groundAt(pos) + (p.jumpY ?? 0);
      if (ship) {
        // Up (or down) the ladder first, then to their place on the deck.
        const foot = ride!.phase === 'on' ? p.pos : ship.pos;
        const deck = onDeck({ pos: ship.pos, heading: ship.yaw }, PLACES[ride!.place ?? 0]);
        const aboard = Math.max(0, (seated - 0.85) / 0.15);
        pos = { x: foot.x + wrapDX(deck.x - foot.x) * aboard, z: foot.z + wrapDZ(deck.z - foot.z) * aboard };
        y = w.groundAt(pos) + (ship.y - w.groundAt(pos)) * Math.min(1, seated / 0.85);
      }
      const at = this.near(pos);
      pv.root.position.set(at.x, y, at.z);
      // Turn and change pace smoothly: AI steering adjusts many times a second, and
      // drawing every small change made heads and bodies stutter.
      pv.yaw += angleDiff(p.facing, pv.yaw) * Math.min(1, dt * (p.action ? 25 : 12));
      if (bike && driver && ride!.phase !== 'on') pv.yaw = bike.yaw;
      if (ship && (driver || mounting !== null)) pv.yaw = ship.yaw;
      pv.root.rotation.y = pv.yaw;
      pv.speed += ((ride ? 0 : Math.hypot(p.vel.x, p.vel.z)) - pv.speed) * Math.min(1, dt * 5);
      const speed = pv.speed;
      pv.bob += dt * (speed * 2.6 + 0.8);
      const picking = p.pickTarget !== null;
      const moving = Math.min(1, speed / 3);
      let swing = Math.sin(pv.bob * 1.6) * (p.sprinting ? 1.0 : 0.7) * moving;
      const idle = Math.sin(time * 2.2 + p.id) * 0.03;
      // Sneaking has two poses, eased in and out: a low creep on the move, and
      // lying flat on the ground once keeping still.
      const sneak = p.sneaking && !picking && !p.ghost && !p.action;
      const lying = sneak && !p.steal && p.stillFor >= STILL_SECONDS;
      const ease = Math.min(1, dt * 7);
      pv.creep += ((sneak && !lying ? 1 : 0) - pv.creep) * ease;
      pv.prone += ((lying ? 1 : 0) - pv.prone) * ease;
      const sum = pv.creep + pv.prone;
      const c = sum > 1 ? pv.creep / sum : pv.creep;
      const pr = sum > 1 ? pv.prone / sum : pv.prone;
      const n = 1 - c - pr;
      const mix = (normal: number, creep: number, prone: number) => normal * n + creep * c + prone * pr;
      // The creep: hunched far forward and low, legs wide, slow high steps, arms out
      // in front, the head up and turning to peek left and right.
      const step = Math.sin(pv.bob * 1.6);
      const creepLeg = 0.55 * step * Math.min(1, speed / 1.5);
      const peek = Math.sin(time * 1.7 + p.id) * 0.45;
      // Lying flat on the belly, propped on the arms, head up to look ahead; breathing.
      const breathe = Math.sin(time * 1.8 + p.id) * 0.015;
      pv.body.position.y = mix(
        picking ? -0.25 : Math.abs(Math.sin(pv.bob * 1.6)) * 0.1 * moving + idle * 0.5,
        -0.14 + Math.abs(step) * 0.04,
        0.12 + breathe,
      );
      pv.body.position.z = mix(0, -0.3, -0.65);
      pv.body.rotation.x = mix(picking ? 0.45 : p.sprinting ? 0.22 : 0, 0.8 + Math.sin(pv.bob * 0.8) * 0.04, 1.36);
      pv.body.rotation.z = mix(0, Math.sin(pv.bob * 0.8) * 0.1, 0);
      pv.legL.rotation.x = mix(picking ? -0.9 : swing, -0.8 + creepLeg, 0.05);
      pv.legR.rotation.x = mix(picking ? -0.9 : -swing, -0.8 - creepLeg, 0.05);
      pv.legL.rotation.z = mix(0, 0.3, 0.14);
      pv.legR.rotation.z = mix(0, -0.3, -0.14);
      if (n > 0 && !picking && !p.ghost) {
        if (p.boots === 'skates') {
          // Skating: long, slow pushes out to the side and back, leaning further forward as the speed builds.
          const stroke = Math.sin(time * 4.2 + p.id);
          const push = (s: number) => Math.max(0, s) * moving;
          pv.body.position.y = mix(idle * 0.5, pv.body.position.y, pv.body.position.y);
          pv.body.rotation.x += n * moving * (0.1 + 0.22 * (p.glide ?? 0));
          pv.body.rotation.z += n * moving * stroke * 0.09;
          pv.legL.rotation.x += n * (push(stroke) * 0.5 - swing - 0.1 * moving);
          pv.legR.rotation.x += n * (push(-stroke) * 0.5 + swing - 0.1 * moving);
          pv.legL.rotation.z += n * push(stroke) * 0.5;
          pv.legR.rotation.z -= n * push(-stroke) * 0.5;
          swing = -stroke * 0.75 * moving;
        } else if (sim.isWinded(p)) {
          // Out of breath after a sprint: bent over and panting.
          pv.body.rotation.x += n * (0.2 + Math.sin(time * 7 + p.id) * 0.035);
        }
      }
      const reach = Math.sin(pv.bob * 1.6 + 0.6) * 0.2 * Math.min(1, speed / 1.5);
      pv.armL.rotation.x = mix(picking ? -1.2 + Math.sin(time * 14) * 0.2 : -swing * 0.9, -1.45 - reach, -2.6);
      pv.armR.rotation.x = mix(picking ? -1.2 - Math.sin(time * 14) * 0.2 : swing * 0.9, -1.45 + reach, -2.6);
      // Picking a pocket: one hand reaches out and fumbles.
      if (p.steal) pv.armR.rotation.x = -2.2 + Math.sin(time * 9) * 0.15;
      if (p.kite !== null) pv.armR.rotation.x = pv.armL.rotation.x = -2.5 + Math.sin(time * 3 + p.id) * 0.12;
      pv.head.rotation.y = mix(0, peek, peek * 0.3);
      // Dress first: the quest looks then take off a hat or what is on the back.
      this.dress(pv, p.outfit, p.boots ?? 'runner');
      this.poseGear(p, pv, dt);
      for (const f of pv.flappers) f.obj.rotation.y = f.side * (0.35 + Math.sin(time * (p.ghost ? 3 : 2 + speed)) * 0.3);
      // A sneaking player is drawn see-through. Put the solid look back before a ghost
      // takes over the materials, so the ghost keeps the solid ones to return to.
      const seeThrough = (p.sneaking || sim.isVeiled(p)) && !p.ghost;
      if (!seeThrough && pv.seeThrough) this.setSeeThrough(pv, false);
      if (p.ghost !== pv.ghost) this.setGhost(pv, p.ghost);
      if (seeThrough) this.setSeeThrough(pv, true, seen ? SNEAK_OPACITY : GLIMPSE_OPACITY * glimpse);
      if (p.ghost) {
        // Ghosts float.
        pv.body.position.y = 0.35 + Math.sin(time * 2.5 + p.id) * 0.12;
        pv.legL.rotation.x = pv.legR.rotation.x = 0.3;
      } else {
        // The legs hang from the body, so crouching low and leaning forward (sneaking,
        // picking a flower) pushed the feet into the ground: lift the body until they rest on it.
        if (!bike) pv.body.position.y += this.footLift(pv, bootLift(p.boots));
      }
      if (bike) this.poseRider(pv, bike, driver, seated);
      if (ship) this.poseAboard(pv, driver, mounting !== null, seated);
      pv.head.rotation.z = Math.sin(pv.bob * 0.8) * 0.06 * moving + idle;
      pv.head.rotation.x = mix(picking ? 0.3 : 0, -0.55, -1.15);
      this.poseTired(pv, p, time, dt);
      // Blink now and then.
      pv.blink -= dt;
      const closed = pv.blink < 0.12;
      if (pv.blink < 0) pv.blink = 2 + Math.random() * 4;
      for (const e of pv.eyes) e.scale.y = closed ? 0.15 : 1.2;
      const html =
        `<span class="dot" style="background:${hex(p.color)}"></span>${escapeHtml(p.name)}` +
        ` <span class="coins">◉ ${p.coins + (p === me && p.robbed && !p.robbed.noticed ? p.robbed.coins : 0)}</span>` +
        (p.village ? ` <span class="side">${escapeHtml(p.village)}</span>` : '') +
        (p !== me && sim.samePack(me, p) ? ' <span class="side pack">your pack</span>' : '');
      if (pv.labelHtml !== html) pv.label.innerHTML = pv.labelHtml = html;
      const until = p.emote?.until ?? 0;
      if (pv.emoteUntil !== until) {
        pv.emoteUntil = until;
        const says = p.emote && EMOTE_TEXT[p.emote.kind];
        pv.emote.innerHTML = p.emote ? EMOTES[p.emote.kind] + (says ? `<span>${says}</span>` : '') : '';
        // Taken out and put back, so the pop starts anew.
        pv.emote.classList.remove('up');
        void pv.emote.offsetWidth;
        pv.emote.classList.toggle('up', !!p.emote);
      }
      // The same bar shows a ritual under way, in red: everyone can see who stands still for one.
      const ritual = !!p.ritual;
      pv.pickBar.style.display = picking || ritual || p.steal || mounting !== null ? 'block' : 'none';
      pv.pickBar.classList.toggle('ritual', ritual);
      const done = mounting !== null ? mounting : ritual ? sim.ritualProgress(p) : p.steal ? sim.stealProgress(p) : sim.pickFraction(p);
      (pv.pickBar.firstChild as HTMLDivElement).style.width = `${Math.min(100, done * 100)}%`;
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
        fv.root.visible = true;
        fv.root.scale.setScalar(1);
      } else {
        fv.root.visible = fv.shown > 0.01;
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

    this.drawCrowns(time);
    this.updateMushrooms(me, dt, time);
    this.updateDeer(me, dt, time);
    this.updateBloomDebug();
    this.updateDeerDebug();
    this.updateMushroomDebug();
    this.updateCrownDebug();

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

    // Keep-up fields: the post, and the balls with their shadows. Nothing marks where they come down (read the flight),
    // nor the edge of the field: a ball may be caught anywhere, so a line there would only look like out of bounds.
    while (this.fieldMarkers.length < sim.fields.length) this.fieldMarkers.push(this.buildFieldMarker());
    const balls = sim.fields.flatMap((f: BallField) => f.balls);
    while (this.ballViews.length < balls.length) this.ballViews.push(this.makeBallView());
    sim.fields.forEach((f: BallField, i) => {
      const m = this.fieldMarkers[i];
      // Drawn at the copy nearest to the camera, since the map wraps around.
      const fc = this.near(f.arena.center);
      m.group.position.set(fc.x, w.terrainAt(fc.x, fc.z), fc.z);
      const color = f.balls.length ? KEEPUP_COLORS.rally : f.reserve > 0 ? KEEPUP_COLORS.free : KEEPUP_COLORS.rest;
      for (const o of [m.ring, m.band]) (o.material as THREE.MeshBasicMaterial).color.setHex(color);
      (m.ring.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.3 * Math.sin(time * 3);
      // What is left of the reserve, the top of the pile going first.
      this.fieldPiles[i].forEach((ball, k) => (ball.visible = k < f.reserve));
      m.sway.rotation.z = Math.sin(time * 1.6 + i) * 0.04;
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

    // Pigeon shoots have no totem: only a faint ring on the ground where a flock is now.
    while (this.shootMarkers.length < sim.ranges.length) this.shootMarkers.push(this.buildMarker('pigeons'));
    this.shootMarkers.forEach((m, i) => {
      const r = sim.ranges[i];
      m.group.visible = false;
      if (m.boundary) m.boundary.visible = !!r?.game && !r.game.leaving;
      if (!r) return;
      this.placeMarker(m, r.arena);
      const c = this.near(r.arena.center);
      m.group.position.set(c.x, w.terrainAt(c.x, c.z), c.z);
      m.boundary!.position.set(c.x, 0, c.z);
      const color = r.game ? SHOOT_COLORS.running : sim.time < r.freeAt ? SHOOT_COLORS.resting : SHOOT_COLORS.free;
      for (const o of [m.ring, m.band, m.boundary!]) (o.material as THREE.MeshBasicMaterial).color.setHex(color);
      (m.ring.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.3 * Math.sin(time * 3);
      (m.boundary!.material as THREE.MeshBasicMaterial).opacity = 0.18 + 0.06 * Math.sin(time * 2);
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
      if (v.mark) this.scene.remove(v.mark);
      this.pigeonViews.delete(id);
    }

    // Shacks: only the living can see them, but for the markets.
    this.drawRoads(me);
    this.drawShacks(me, time);
    this.drawContracts(me);

    // Totems: there while ready; gone (respawning elsewhere) otherwise.
    const liveTotems = new Set<number>();
    for (const t of sim.totems) {
      liveTotems.add(t.id);
      const tv = this.totemView(t);
      // Revival and judge totems belong to the ghost world: only ghosts see them.
      const ready = t.readyAt <= sim.time && (!ghostOnly(t.kind) || me.ghost);
      tv.group.visible = ready;
      if (!ready) continue;
      const tp = this.near(t.pos);
      tv.group.position.set(tp.x, w.terrainAt(t.pos.x, t.pos.z), tp.z);
      tv.spin.rotation.y = time * 1.5;
      tv.spin.position.y = 2.35 + Math.sin(time * 2 + t.id) * 0.1;
      if (t.kind === 'revive') this.updateChargeOrbs(tv, t.charges ?? 1, time);
      if (tv.zone && t.kind === 'devil') {
        // The more wait there, the faster.
        const waiting = sim.packWaiting(t).length;
        tv.zone.visible = waiting > 0 || within(me.pos, t.pos, 3 * PACK_RANGE);
        tv.spin.rotation.y = time * (1.5 + Math.min(waiting, 4));
      } else if (tv.zone) {
        tv.zone.visible = t.gatherUntil !== undefined;
        // Faster and faster as the start comes near.
        if (tv.zone.visible) tv.spin.rotation.y = time * (1.5 + 6 * (1 - Math.max(0, t.gatherUntil! - sim.time) / SURVIVAL_GATHER_SECONDS));
      }
    }
    for (const [id, tv] of this.totemViews) {
      if (liveTotems.has(id)) continue;
      tv.group.traverse((o) => {
        if (o instanceof CSS2DObject) o.element.remove();
      });
      this.scene.remove(tv.group);
      this.totemViews.delete(id);
    }

    // Bursts: gold confetti for a revenge sworn, a rising puff of spirit for a kill.
    for (const e of sim.events) {
      if (e.seq <= this.seenEventSeq) continue;
      this.seenEventSeq = e.seq;
      if (!e.at || dist(e.at, me.pos) > (e.type === 'lightning' || e.type === 'zeppelinDown' ? 150 : 60)) continue;
      const y = w.groundAt(e.at);
      if (e.type === 'revenge') this.burst(e.at, y + 1.6, [0xff3b30, 0xff8a65, 0x2a0a0a], 40, 5, 6);
      else if (e.type === 'lightning') {
        this.storms.strike(this.near(e.at), y);
        this.burst(e.at, y + 0.3, [0xfff27a, 0xffffff, 0x9fd4ff], 30, 6, 10, 1.2);
      } else if (e.type === 'kill') this.burst(e.at, y + 0.9, [0xdff6ff, 0xffffff], 24, 2.2, -1.5);
      else if (e.type === 'disarm') this.burst(e.at, y + 1.2, [0xffd54a, 0xfff2b0, 0xdfe5ec], 30, 5, 9);
      else if (e.type === 'glint') this.burst(e.at, y + 1.4, [0xffd23f, 0xfff2b0, 0xffffff], 40, 4, 1.5, 1.3);
      else if (e.type === 'crown') this.burst(e.at, y + 1.2, [0xffd23f, 0xfff2b0], 24, 3, 3);
      else if (e.type === 'block') this.burst(e.at, y + 1.1, [0xfff2b0], 10, 4, 6);
      else if (e.type === 'bikeEnd') this.burst(e.at, y + 0.5, [0x1f9e8f, 0xc9d1d9, 0x2b2b33], 34, 4, 9, 1.6);
      else if (e.type === 'zeppelinHit') this.burst(e.at, e.y ?? y, [0xfff3df, 0xe6b23c, 0x4a3020], 16, 4, 7, 1.8);
      else if (e.type === 'zeppelinDown') {
        this.burst(e.at, e.y ?? y, [0xff8a1f, 0xffd54a, 0xff3b30, 0xfff3df], 110, 9, 6, 4);
        this.burst(e.at, e.y ?? y, [0x4a4a52, 0x9a9088], 50, 5, -0.6, 6);
      }
      else if (e.type === 'build') this.burst(e.at, y + 0.8, [0xd8c39a, 0xb07a40, 0xffffff], 40, 3.5, 4, 1.5);
      else if (e.type === 'donate' || e.type === 'upkeep') this.burst(e.at, y + 1.5, [0xffcc33, 0xffe680], 24, 3, 6, 1.2);
      else if (e.type === 'teleport') this.burst(e.at, y + 1, [0x3fd0ff, 0xb8f0ff, 0xffffff], 40, 4, -2, 1.2);
      else if (e.type === 'shackHit') this.burst(e.at, y + 1.3, this.chipsAt(e.at), 26, 5, 10, 1.8);
      else if (e.type === 'shackDown' || e.type === 'upkeepOut') {
        this.burst(e.at, y + 1.2, this.chipsAt(e.at, true), 80, 7, 11, 2.4);
        this.burst(e.at, y + 0.5, [0x9a9088, 0xb8afa6], 40, 3, -0.4, 3);
      }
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

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const k = 1 - r.life / r.max;
      r.mesh.scale.setScalar(0.8 + k * 7);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
    }

    // Storm clouds, and the light dims under one.
    this.storms.update(sim.storms, sim.time, dt, (p) => this.near(p), (p) => w.groundAt(p), (p) => w.surfaceAt(p));
    this.kites.update(
      sim.storms.flatMap((s) => {
        const c = stormPos(s, sim.time);
        const { moves } = sim.pull(s);
        return sim.fliers(s).map((p) => {
          const hand = this.near(p.pos);
          // The copy of the storm on this side of the flier.
          const storm = { x: hand.x + wrapDX(c.x - p.pos.x), z: hand.z + wrapDZ(c.z - p.pos.z) };
          return { id: p.id, color: p.color, hand, handY: w.groundAt(p.pos), storm, groundY: w.groundAt(c), pulls: moves };
        });
      }),
      time, dt,
    );
    this.storms.glass(sim.glass, sim.time, time, (p) => this.near(p), (p) => w.groundAt(p));
    this.gloom += ((sim.stormOver(me.pos) ? 1 : 0) - this.gloom) * Math.min(1, dt * 0.8);
    this.sun.intensity = this.look.sunPower * (1 - 0.6 * this.gloom);

    // Weapons on the ground.
    for (const d of sim.dropped) {
      let g = this.dropViews.get(d.id);
      if (!g) this.dropViews.set(d.id, (g = this.makeDrop(d)));
      const dp = this.near(d.pos);
      g.position.set(dp.x, w.groundAt(d.pos), dp.z);
      // It blinks in its last seconds.
      g.visible = d.until - sim.time > 8 || Math.sin(time * 10) > -0.3;
      const glint = g.userData.glint as THREE.Sprite;
      glint.scale.setScalar(0.5 + 0.2 * Math.sin(time * 4 + d.id));
    }
    for (const [id, g] of this.dropViews) {
      if (sim.dropped.some((d) => d.id === id)) continue;
      this.scene.remove(g);
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      (g.userData.glint as THREE.Sprite).material.dispose();
      this.dropViews.delete(id);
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
      g.rotation.set(-Math.atan2(a.vy, a.speed ?? ARROW_SPEED), Math.atan2(a.dir.x, a.dir.z), 0, 'YXZ');
    });

    // Third-person camera.
    const target = new THREE.Vector3(me.pos.x, w.groundAt(me.pos) + 1.4, me.pos.z);
    // On a zeppelin's ladder or deck: where you are drawn.
    const mine = this.players.get(me.id);
    if (mine && me.ride && this.zeppelinViews.has(me.ride.vehicle)) target.copy(mine.root.position).y += 1.4;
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
      const ox = wrapDX(c.x - target.x);
      const oz = wrapDZ(c.z - target.z);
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

    // Name tags do not show through tree crowns and boulders, so they cannot give away who is hiding behind one,
    // nor from the blind spot behind you.
    const tag = new THREE.Vector3();
    for (const p of sim.players) {
      if (p === me) continue;
      const pv = this.players.get(p.id);
      if (!pv?.labelObj.visible) continue;
      pv.labelObj.getWorldPosition(tag);
      if (!inViewCone(target, this.cameraYaw, tag.x, tag.z) || this.blocked(this.camera.position, tag)) pv.labelObj.visible = false;
    }

    // Shadows follow the player.
    if (w.mixed) this.blendLookAt(w, target.x);
    const [sx, sy, sz] = this.look.sunAt;
    this.sun.position.set(target.x + sx, target.y + sy, target.z + sz);
    for (const { air } of this.airs) air.update(dt, time, target);
    this.lava?.update(time);
    this.waterfalls?.update(time);
    this.sun.target.position.copy(target);

    this.scene.updateMatrixWorld();
    if (this.sharpness.update(this.gpu.ms, this.gpu.samples)) this.resize();
    this.gpu.begin();
    this.viewCone.render(this.scene, this.camera, target, this.cameraYaw, this.movers());
    this.gpu.end();
    this.labels.render(this.scene, this.camera);
  }

  /** Everything that moves (players, pigeons, arrows, balls, effects): not drawn in the blind spot behind you. */
  private movers(): Mover[] {
    const out: Mover[] = [];
    const add = (reach: number, ...objects: THREE.Object3D[]) => {
      for (const object of objects) out.push({ object, reach });
    };
    // Your own character always shows, also the part of it over the blind spot.
    // Nor can you miss who shares your bike or zeppelin, right behind you.
    const mine = this.viewer.ride?.vehicle;
    for (const [id, pv] of this.players) {
      if (id !== this.viewer.id && (mine === undefined || this.sim.player(id)?.ride?.vehicle !== mine)) {
        // The beacon over their head, when it is there, is high.
        out.push({ object: pv.root, reach: 2, height: pv.beacon.visible ? 45 : 5 });
      }
    }
    for (const [id, bv] of this.bikeViews) if (id !== mine) add(2.5, bv.root);
    for (const [id, zv] of this.zeppelinViews) if (id !== mine) add(ZEPPELIN_HEIGHT + 1, zv.root);
    for (const pv of this.pigeonViews.values()) add(1, pv.root);
    for (const dv of this.deerViews.values()) add(1.5, dv.root);
    add(1, ...this.arrowViews, ...this.dropViews.values());
    for (const b of this.ballViews) add(1, b.ball, b.shadow);
    for (const p of this.particles) add(0.2, p.mesh);
    for (const r of this.rings) add(Math.max(1, r.mesh.scale.x, r.mesh.scale.y), r.mesh);
    out.push(...this.storms.movers());
    return out;
  }

  /** A weapon lying flat on the ground, with a glint above it so it is noticed in the grass. */
  private makeDrop(d: DroppedWeapon): THREE.Object3D {
    const g = new THREE.Group();
    const lying = new THREE.Group();
    lying.add(weaponDisplay(d.weapon));
    // Models stand along y, broad side across x or z: tip the broad side down.
    const size = new THREE.Box3().setFromObject(lying).getSize(new THREE.Vector3());
    if (size.x <= size.z) lying.rotation.z = Math.PI / 2;
    else lying.rotation.x = Math.PI / 2;
    const turned = new THREE.Group();
    turned.add(lying);
    turned.rotation.y = d.id * 2.4;
    const box = new THREE.Box3().setFromObject(turned);
    turned.position.y = 0.04 - box.min.y;
    const glint = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.sparkleTexture, color: 0xffe9a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    glint.position.y = 0.45;
    g.add(turned, glint);
    g.userData.glint = glint;
    this.scene.add(g);
    return g;
  }

  /** Whether a tree crown or boulder stands between two points, using the copy of each nearest the first point. */
  private blocked(from: THREE.Vector3, to: THREE.Vector3): boolean {
    const d = to.clone().sub(from);
    const len = d.length();
    if (len < 1e-3) return false;
    d.divideScalar(len);
    for (const { c, r } of this.occluders) {
      const ox = wrapDX(c.x - from.x);
      const oz = wrapDZ(c.z - from.z);
      if (Math.abs(ox) > len + r || Math.abs(oz) > len + r) continue;
      // Closest point of the segment to the sphere's centre.
      const oy = c.y - from.y;
      const along = Math.max(0, Math.min(len, ox * d.x + oy * d.y + oz * d.z));
      const ex = ox - d.x * along;
      const ey = oy - d.y * along;
      const ez = oz - d.z * along;
      if (ex * ex + ey * ey + ez * ez < r * r) {
        // The camera itself inside a crown says nothing about what lies beyond it.
        if (ox * ox + oy * oy + oz * oz < r * r) continue;
        return true;
      }
    }
    return false;
  }

  /** Where the bow or slingshot is aimed: from the shoulder, along the camera's heading, up by the camera's tilt. */
  aimRay(): { from: THREE.Vector3; dir: THREE.Vector3 } {
    const me = this.viewer;
    const el = aimElevation(this.cameraPitch);
    const from = new THREE.Vector3(me.pos.x, this.sim.footing(me) + ARROW_LAUNCH_HEIGHT, me.pos.z);
    const dir = new THREE.Vector3(Math.sin(this.cameraYaw) * Math.cos(el), Math.sin(el), Math.cos(this.cameraYaw) * Math.cos(el));
    return { from, dir };
  }

  private placeCrosshair() {
    const me = this.viewer;
    const show = !me.ghost && weaponClass(me.item) === 'bow' && this.sim.handsFree(me);
    this.crosshair.style.display = show ? 'block' : 'none';
    if (!show) return;
    // Reloading after a shot: the crosshair dims and a ring fills up until the next shot is ready.
    const left = me.action ? 0 : me.readyAt - this.sim.time;
    // The wait after a shot (as the sim counts it): the cooldown less the draw already spent.
    const shot = shotStats(me.item);
    const wait = Math.max(me.item === 'slingshot' ? 0.2 : 0.3, shot.cooldown - shot.draw);
    const reloading = left > 0;
    this.crosshair.classList.toggle('reloading', reloading);
    if (reloading) this.crosshair.style.setProperty('--reload', String(Math.max(0, Math.min(1, 1 - left / wait))));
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
    if (pg.state === 'flying' || pg.state === 'sky') {
      const at = pigeonAt(pg, sim.time);
      pos = at.pos;
      y = at.y;
      // Facing the way it flies (circling in the sky).
      const next = pigeonAt(pg, sim.time + 0.1);
      v.root.rotation.set(0, heading(sub(next.pos, at.pos)), 0);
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
    // Debug mode: every pigeon still around is drawn, Sight or not, with a marker over it.
    const debugged = this.debug && pg.state !== 'fled' && (pg.state !== 'hit' || sim.time - pg.hitAt < 3);
    if (debugged) visible = true;
    v.shown += ((visible ? 1 : 0) - v.shown) * Math.min(1, dt * 6);
    v.root.visible = v.shown > 0.01;
    const at = this.near(pos);
    v.root.position.set(at.x, y, at.z);
    v.root.scale.setScalar(Math.max(0.001, v.shown) * 1.5);
    if (debugged && !v.mark) {
      v.mark = new THREE.Mesh(PIGEON_MARK_GEO, new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.85 }));
      v.mark.renderOrder = 10;
      this.scene.add(v.mark);
    }
    if (v.mark) {
      v.mark.visible = debugged;
      if (debugged) {
        (v.mark.material as THREE.MeshBasicMaterial).color.setHex(PIGEON_MARK_COLORS[pg.state]);
        v.mark.position.set(at.x, y + 1.1, at.z);
        v.mark.rotation.y = time * 2;
      }
    }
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

  /** The bikes: where their drivers are drawn, so the two never come apart. */
  private drawBikes(dt: number, time: number) {
    const sim = this.sim;
    const live = new Set<number>();
    for (const b of sim.bikes) {
      live.add(b.id);
      const bv = this.bikeView(b);
      const driver = sim.rider(b, 'driver');
      const to = driver && driver.ride!.phase !== 'on' ? driver.pos : b.pos;
      bv.pos = { ...to };
      bv.yaw += angleDiff(b.heading, bv.yaw) * Math.min(1, dt * 14);
      bv.root.visible = dist(to, this.viewer.pos) < 120;
      if (!bv.root.visible) continue;
      const at = this.near(to);
      const f = { x: Math.sin(bv.yaw) * 0.5, z: Math.cos(bv.yaw) * 0.5 };
      const front = sim.world.groundAt({ x: to.x + f.x, z: to.z + f.z });
      const back = sim.world.groundAt({ x: to.x - f.x, z: to.z - f.z });
      bv.root.position.set(at.x, (front + back) / 2, at.z);
      // Parked, it leans on its stand; about to fall apart, it rattles.
      const rattle = b.until - sim.time < 10 ? Math.sin(time * 45) * 0.04 : 0;
      bv.root.rotation.set(-Math.atan2(front - back, 1), bv.yaw, (driver ? 0 : 0.16) + rattle, 'YXZ');
      bv.roll += b.speed * dt;
      for (const w of bv.wheels) w.rotation.x = bv.roll / WHEEL_R;
      bv.crank.rotation.x = bv.roll * 0.9;
    }
    for (const [id, bv] of this.bikeViews) {
      if (live.has(id)) continue;
      this.scene.remove(bv.root);
      this.bikeViews.delete(id);
    }
  }

  private bikeView(b: Bike): BikeView {
    let bv = this.bikeViews.get(b.id);
    if (bv) return bv;
    bv = { ...buildBike(), pos: { ...b.pos }, yaw: b.heading, roll: 0 };
    this.scene.add(bv.root);
    this.bikeViews.set(b.id, bv);
    return bv;
  }

  private drawZeppelins(dt: number, time: number) {
    const sim = this.sim;
    const mine = this.viewer.ride?.vehicle;
    const live = new Set<number>();
    for (const z of sim.zeppelins) {
      live.add(z.id);
      const zv = this.zeppelinView(z);
      zv.pos = { ...z.pos };
      zv.y = z.y + Math.sin(time * 0.7 + z.id) * 0.08;
      zv.yaw += angleDiff(z.heading, zv.yaw) * Math.min(1, dt * 8);
      zv.root.visible = dist(z.pos, this.viewer.pos) < ZEPPELIN_SIGHT;
      if (!zv.root.visible) continue;
      const at = this.near(z.pos);
      zv.root.position.set(at.x, zv.y, at.z);
      zv.root.rotation.set(0, zv.yaw, Math.sin(time * 0.5 + z.id) * 0.012, 'YXZ');
      zv.ladder.scale.y = Math.max(0.1, zv.y - sim.world.groundAt(z.pos) - 0.1) / ZEPPELIN_HEIGHT;
      for (const p of zv.propellers) p.rotation.z += dt * (2 + z.speed * 5);
      zv.fade(z.id === mine);
      // Every few hits another tear; nearly down, it smokes.
      const harm = 1 - z.hp / ZEPPELIN_HP;
      zv.tears.forEach((t, i) => (t.visible = z.id !== mine && harm * zv.tears.length > i));
      zv.smoke -= dt;
      if (harm > 0.65 && zv.smoke <= 0) {
        zv.smoke = 0.35;
        this.burst(z.pos, z.y + HULL_UP + 1.5, [0x4a4a52, 0x77727a], 3, 1.2, -1.5, 4);
      }
    }
    for (const [id, zv] of this.zeppelinViews) {
      if (live.has(id)) continue;
      // Down it goes: nose first into the ground.
      zv.fall += dt;
      const ground = sim.world.groundAt(zv.pos);
      const at = this.near(zv.pos);
      zv.fade(false);
      zv.ladder.visible = false;
      zv.root.position.set(at.x, Math.max(ground - 1.5, zv.y - 3 * zv.fall * zv.fall), at.z);
      zv.root.rotation.set(Math.min(0.5, zv.fall * 0.2), zv.yaw, Math.min(0.35, zv.fall * 0.15), 'YXZ');
      zv.root.scale.setScalar(Math.max(0.05, Math.min(1, (4 - zv.fall) / 1.2)));
      if (zv.fall < 4) continue;
      this.scene.remove(zv.root);
      zv.dispose();
      this.zeppelinViews.delete(id);
    }
  }

  private zeppelinView(z: Zeppelin): ZeppelinView {
    let zv = this.zeppelinViews.get(z.id);
    if (zv) return zv;
    zv = { ...buildZeppelin(z.color, z.ownerName), pos: { ...z.pos }, y: z.y, yaw: z.heading, smoke: 0, fall: 0 };
    this.scene.add(zv.root);
    this.zeppelinViews.set(z.id, zv);
    return zv;
  }

  /** Someone on a zeppelin's ladder (k: how far up), hand over hand; or on deck, the pilot with both hands on the wheel. */
  private poseAboard(pv: PlayerView, driver: boolean, climbing: boolean, k: number) {
    if (climbing) {
      const s = Math.sin(k * 34);
      pv.armL.rotation.x = -2.3 + s * 0.5;
      pv.armR.rotation.x = -2.3 - s * 0.5;
      pv.legL.rotation.x = -0.5 - s * 0.45;
      pv.legR.rotation.x = -0.5 + s * 0.45;
    } else if (driver) pv.armL.rotation.x = pv.armR.rotation.x = -1.25;
    else return;
    // The hands are full.
    for (const o of pv.gear.values()) o.visible = false;
  }

  /** Sits a rider on the bike, k from standing (0) to seated (1). The driver pedals and holds the handlebars. */
  private poseRider(pv: PlayerView, bike: BikeView, driver: boolean, k: number) {
    const mix = (from: number, to: number) => from + (to - from) * k;
    const turn = driver ? Math.sin(bike.roll * 0.9) * 0.4 : 0;
    pv.body.position.y = mix(pv.body.position.y, SEAT_LIFT);
    pv.body.position.z = mix(pv.body.position.z, driver ? -0.02 : 0);
    if (driver) pv.body.rotation.x = mix(pv.body.rotation.x, 0.16);
    pv.legL.rotation.x = mix(pv.legL.rotation.x, (driver ? -0.75 : -1.1) + turn);
    pv.legR.rotation.x = mix(pv.legR.rotation.x, (driver ? -0.75 : -1.1) - turn);
    // The passenger's legs hang to either side of the wheel.
    pv.legL.rotation.z = mix(pv.legL.rotation.z, driver ? 0.1 : 0.4);
    pv.legR.rotation.z = mix(pv.legR.rotation.z, driver ? -0.1 : -0.4);
    if (!driver) return;
    pv.armL.rotation.x = mix(pv.armL.rotation.x, -1.3);
    pv.armR.rotation.x = mix(pv.armR.rotation.x, -1.3);
    pv.armL.rotation.z = mix(pv.armL.rotation.z, -0.1);
    pv.armR.rotation.z = mix(pv.armR.rotation.z, 0.1);
    // Both hands are on the handlebars: the weapon is put away.
    if (k > 0.5) for (const o of pv.gear.values()) o.visible = false;
  }

  /** Arms and gear for swinging, drawing and blocking. */
  private poseGear(p: Player, pv: PlayerView, dt: number) {
    const sim = this.sim;
    const devil = !p.ghost && p.quest?.kind === 'devil';
    const angel = !p.ghost && p.quest?.kind === 'angel';
    pv.horns.visible = pv.tail.visible = devil;
    pv.halo.visible = angel;
    for (const w of pv.wings) w.visible = angel;
    for (const o of pv.worn.hat ?? []) o.visible = !devil;
    for (const o of pv.worn.back ?? []) o.visible = !angel;
    if (!p.ghost) for (const e of pv.eyes) e.material = devil ? QUEST_LOOK.devilEyeMat : EYE_MAT;
    pv.label.classList.toggle('devil', devil);
    pv.label.classList.toggle('angel', angel);
    // The name tag floats over the halo, not in front of it.
    pv.labelObj.position.y = angel ? Math.max(LABEL_Y, HEAD_Y + pv.haloY + 0.4) : LABEL_Y;
    if (devil) pv.tail.rotation.y = Math.sin(sim.time * 3 + p.id) * 0.5;
    if (angel) {
      pv.halo.position.y = pv.haloY + Math.sin(sim.time * 2 + p.id) * 0.03;
      const flap = 0.2 + Math.sin(sim.time * 4 + p.id) * 0.25;
      pv.wings[0].rotation.y = flap;
      pv.wings[1].rotation.y = -flap;
    }
    pv.band.visible = !p.ghost && (!!p.duel || p.quest?.kind === 'revenge');
    pv.flame.visible = !p.ghost && p.quest?.kind === 'survival';
    if (pv.flame.visible) pv.flame.scale.y = 1 + Math.sin(sim.time * 9 + p.id) * 0.18;
    pv.beacon.visible = sim.isRevealed(p);
    for (const [id, o] of pv.gear) o.visible = p.item === id || (isWeapon(p.item) && offHand(p.item) === id);
    // A crossbow shows its bolt only once it is loaded again.
    const bolt = pv.gear.get('crossbow')?.getObjectByName('bolt');
    if (bolt) bolt.visible = p.action !== null || p.readyAt <= sim.time;
    pv.slingshot.visible = p.item === 'slingshot';
    pv.stars.visible = sim.isStunned(p);
    if (pv.stars.visible) {
      pv.stars.rotation.y = sim.time * 7;
      for (const s of pv.stars.children) s.rotation.y = -sim.time * 9;
    }
    const a = p.action;
    const swinging = a?.kind === 'swing';
    // A spear thrusts (step 3), the great axe sweeps wide (step 4), the sword slashes (combo steps 0 to 2).
    if (swinging) pv.swingStep = p.item === 'spear' ? 3 : p.item === 'axe' ? 4 : (a.step ?? 0);
    if (pv.wasSwinging && !swinging) this.startSlash(pv, p);
    pv.wasSwinging = swinging;
    pv.follow = Math.max(0, pv.follow - dt);
    const step = pv.swingStep;
    if (swinging) {
      // Wind up: the telegraph to dodge. Each combo step comes from another side.
      const windup = Math.max(0.05, a.end - a.start);
      const k = Math.min(1, (sim.time - a.start) / windup);
      // Where it will kill shows faintly, growing brighter until the strike.
      const zone = strikeZone(p.item, a.step ?? 0);
      pv.trail.geometry = slashGeo(zone.range, zone.arc);
      pv.trail.visible = true;
      (pv.trail.material as THREE.MeshBasicMaterial).opacity = 0.06 + 0.16 * k;
      if (step === 0) {
        pv.armR.rotation.x = -1.1 - 0.5 * k;
        pv.armR.rotation.z = -0.35 - 1.0 * k; // out to the right
        pv.body.rotation.y = -0.7 * k;
      } else if (step === 1) {
        pv.armR.rotation.x = -1.5;
        pv.armR.rotation.z = -0.35 + 0.9 * k; // across to the left
        pv.body.rotation.y = 0.7 * k;
      } else if (step === 4) {
        // Heave the axe far back to the right, the whole body turned away.
        pv.armR.rotation.x = -1.2 - 0.3 * k;
        pv.armR.rotation.z = -0.35 - 1.4 * k;
        pv.body.rotation.y = -1.2 * k;
      } else if (step === 3) {
        // Draw the spear back, level, to thrust.
        pv.armR.rotation.x = -1.2 - 0.3 * k;
        pv.armR.rotation.z = -0.2;
        pv.armR.position.z = -0.25 * k;
        pv.body.rotation.y = -0.45 * k;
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
      } else if (step === 4) {
        // One big sweep from far right to far left.
        const s = Math.min(1, k * 1.6);
        pv.armR.rotation.x = -1.5;
        pv.armR.rotation.z = -1.75 + 2.7 * s;
        pv.body.rotation.y = -1.2 + 2.4 * s;
      } else if (step === 3) {
        pv.armR.rotation.x = -1.55;
        pv.armR.position.z = -0.25 + 0.55 * Math.min(1, k * 3);
        pv.body.rotation.y = -0.45 + 0.6 * Math.min(1, k * 3);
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
    if (!swinging && pv.follow <= 0) pv.armR.position.z = 0;
    if (a?.kind === 'block' && p.item === 'shield' && pv.follow <= 0) {
      // A raised shield takes the weapon of anyone it is pushed into: show how far that reaches.
      pv.trail.geometry = slashGeo(BASH_RANGE + 2 * PLAYER_RADIUS, BLOCK_ARC);
      pv.trail.visible = true;
      (pv.trail.material as THREE.MeshBasicMaterial).opacity = 0.12;
    }
    if (a?.kind === 'draw') {
      // Bow arm out front; the other hand pulls the string back, slowly.
      const k = Math.min(1, (sim.time - a.start) / shotStats(p.item).draw);
      const ease = 1 - (1 - k) * (1 - k);
      pv.armR.rotation.x = -1.55;
      pv.armR.rotation.z = -0.1;
      pv.armL.rotation.x = -1.55 + 0.5 * ease;
      pv.armL.position.z = -0.25 * ease;
      pv.body.rotation.y = -0.25 * ease;
      pv.nocked.visible = p.item === 'bow' || p.item === 'longbow';
      pv.nocked.position.set(-0.22, 0.8, 0.45 - 0.35 * ease);
      // Full draw: a little tremble.
      if (k >= 1) pv.nocked.position.y += Math.sin(sim.time * 40) * 0.006;
    } else {
      pv.nocked.visible = false;
      pv.armL.position.z = 0;
    }
    if (weaponClass(p.item) === 'bow' && !a) {
      pv.armR.rotation.x = Math.min(pv.armR.rotation.x, -0.4);
    }
    if (a?.kind === 'block') {
      // Shield up in front of the chest.
      pv.armL.rotation.x = -1.45;
      pv.armL.rotation.z = -0.5;
    } else {
      pv.armL.rotation.z = 0.35;
    }
  }

  /** You found a totem: a fountain of sparkles in its colours. */
  celebrateTotem(t: Totem) {
    const y = this.sim.world.terrainAt(t.pos.x, t.pos.z);
    const glow = TOTEM_LOOK[t.kind].glow;
    this.burst(t.pos, y + 2.6, [glow, 0xffffff, 0xfff2b0], 70, 5, 2.5, 1.8);
    this.burst(t.pos, y + 1.2, [glow, 0xffffff], 30, 2.5, -0.8, 1.4);
    // A ring of light that spreads out over the ground and fades.
    const ring = new THREE.Mesh(
      FOUND_RING_GEO,
      new THREE.MeshBasicMaterial({ color: glow, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    );
    const p = this.near(t.pos);
    ring.position.set(p.x, y + 0.3, p.z);
    ring.rotation.x = -Math.PI / 2;
    this.scene.add(ring);
    this.rings.push({ mesh: ring, life: 1.6, max: 1.6 });
  }

  private burst(at: { x: number; z: number }, y: number, colors: number[], n: number, speed: number, gravity: number, size = 1) {
    for (let i = 0; i < n; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: colors[i % colors.length], transparent: true, depthWrite: false });
      const mesh = new THREE.Mesh(PARTICLE_GEO, mat);
      mesh.scale.setScalar(size);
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

  /** The blade strikes: its gleam flashes over exactly the ground it covers (reach and arc), then fades. */
  private startSlash(pv: PlayerView, p: Player) {
    const t = pv.trail;
    // No strike came (disarmed or killed mid-swing): nothing to show.
    if (p.ghost || weaponClass(p.item) !== 'blade') {
      t.visible = false;
      return;
    }
    pv.follow = 0.25;
    const zone = strikeZone(p.item, pv.swingStep > 2 ? 0 : pv.swingStep);
    t.geometry = slashGeo(zone.range, zone.arc);
    t.visible = true;
  }

  /** Puts the player's clothes and boots on the model when they changed. */
  private dress(pv: PlayerView, outfit: Outfit, boots: Boot) {
    const key = [boots, ...SLOTS.map((s) => outfit[s] ?? '')].join('|');
    if (key === pv.outfitKey) return;
    pv.outfitKey = key;
    for (const o of pv.outfit) o.removeFromParent();
    pv.outfit = [];
    pv.flappers = [];
    pv.worn = {};
    let hatTop = 0;
    for (const slot of SLOTS) {
      const id = outfit[slot];
      if (!id) continue;
      const parts = buildCosmetic(id);
      const attach = (to: THREE.Object3D, o: THREE.Object3D | undefined) => {
        if (!o) return;
        to.add(o);
        pv.outfit.push(o);
        (pv.worn[slot] ??= []).push(o);
      };
      attach(pv.head, parts.head);
      attach(pv.body, parts.body);
      attach(pv.legL, parts.legL);
      attach(pv.legR, parts.legR);
      if (parts.top) hatTop = parts.top;
      if (parts.flappers) pv.flappers.push(...parts.flappers);
    }
    for (const [leg, side] of [[pv.legL, 1], [pv.legR, -1]] as const) {
      const boot = buildBoot(boots, side, !!outfit.feet);
      leg.add(boot);
      pv.outfit.push(boot);
    }
    // A hat hides the sprout, and a halo floats over the hat.
    pv.sprout.visible = !outfit.hat;
    pv.haloY = pv.halo.position.y = Math.max(0.62, hatTop + 0.12);
    for (const o of pv.outfit) {
      o.traverse((m) => {
        if (!(m instanceof THREE.Mesh)) return;
        m.castShadow = pv.shadows && !pv.ghost && !pv.seeThrough;
        if (pv.ghost) {
          m.userData.mat = m.material;
          m.material = GHOST_MAT;
        }
      });
    }
  }

  /** The signs of contracts: over the building or player they hang on, with the terms. */
  private readonly contractSigns = new Map<number, { obj: CSS2DObject; html: string }>();

  private drawContracts(me: Player) {
    const { sim } = this;
    for (const [id, s] of this.contractSigns) {
      if (sim.contracts.some((o) => o.id === id)) continue;
      this.scene.remove(s.obj);
      s.obj.element.remove();
      this.contractSigns.delete(id);
    }
    /** How many signs hang on a thing already: they stack. */
    const stacked = new Map<string, number>();
    for (const o of sim.contracts) {
      let s = this.contractSigns.get(o.id);
      if (!s) {
        const el = document.createElement('div');
        el.className = 'contract-sign';
        s = { obj: new CSS2DObject(el), html: '' };
        this.contractSigns.set(o.id, s);
        this.scene.add(s.obj);
      }
      const mine = !me.ghost && (o.by === me.id || (o.kind === 'protect' && o.takers.includes(me.id)));
      const at = mine ? sim.contractAt(o) : sim.openContract(me, o)?.at;
      s.obj.visible = !!at && dist(at, me.pos) < CONTRACT_SIGN_RANGE;
      if (!at || !s.obj.visible) continue;
      const on = o.shack !== undefined ? `s${o.shack}` : `p${o.kind === 'kill' ? o.by : o.target}`;
      const n = stacked.get(on) ?? 0;
      stacked.set(on, n + 1);
      const p = this.near(at);
      const building = o.shack !== undefined ? sim.shacks.find((x) => x.id === o.shack) : undefined;
      s.obj.position.set(p.x, sim.world.groundAt(at) + (building ? Math.max(3.9, shackHeight(building) + 1) : LABEL_Y + 0.7) + n * 0.75, p.z);
      const terms = o.kind === 'kill' ? `Kill ${escapeHtml(o.what)} · ◉ ${o.pay}` : `Protect · ◉ ${o.pay}/min${o.stake ? ` · −${o.stake} if it fails` : ''}`;
      const html = `📜 ${terms}${o.limit > 1 ? ` · ${o.takers.length}/${o.limit}` : ''}`;
      if (html !== s.html) s.obj.element.innerHTML = s.html = html;
      s.obj.element.className = `contract-sign ${o.kind}${contractFull(o) ? ' taken' : ''}`;
    }
  }

  /** Draws the shacks in the state they are in, and the rubble of those that came down. */
  private drawShacks(me: Player, time: number) {
    const w = this.sim.world;
    const live = new Set<number>();
    for (const shack of this.sim.shacks) {
      live.add(shack.id);
      let hv = this.shackViews.get(shack.id);
      const state = MODELS[shack.kind].state?.(shack) ?? shack.hp;
      if (hv && shack.hp !== hv.hp) {
        if (shack.hp < hv.hp) hv.hitAt = time;
        hv.hp = shack.hp;
      }
      if (!hv || hv.state !== state) {
        // New, or hit: the model of the state it is in now.
        const group = buildBuilding(shack);
        if (hv) this.dropShack(hv);
        this.scene.add(group);
        hv = { group, shack, hp: shack.hp, state, hitAt: hv?.hitAt ?? -Infinity, smokeAt: 0, fellAt: null };
        this.shackViews.set(shack.id, hv);
      }
      hv.shack = shack;
    }
    for (const [id, hv] of this.shackViews) {
      const { shack, group } = hv;
      if (!live.has(id)) {
        if (hv.fellAt === null) {
          // It falls apart into a heap of what it was made of.
          hv.fellAt = time;
          const rubble = buildLifeless(shack, 1);
          this.dropShack(hv);
          this.scene.add((hv.group = rubble));
        }
        if (time - hv.fellAt > RUBBLE_SECONDS) {
          this.dropShack(hv);
          this.shackViews.delete(id);
          continue;
        }
      }
      const g = hv.group;
      const seen = !me.ghost || seenByGhosts(shack.kind);
      g.visible = seen;
      if (!seen) continue;
      const hp = this.near(shack.pos);
      const ground = w.terrainAt(shack.pos.x, shack.pos.z);
      g.position.set(hp.x, ground, hp.z);
      g.rotation.y = shack.turn;
      if (hv.fellAt !== null) {
        const k = Math.min(1, (time - hv.fellAt) / COLLAPSE_SECONDS);
        // Flattened, then sinking away at the end.
        const sink = Math.max(0, time - hv.fellAt - (RUBBLE_SECONDS - 2)) / 2;
        g.scale.set(1 + 0.25 * k * k, 1 - 0.86 * k * k, 1 + 0.25 * k * k);
        g.position.y = ground - 0.5 * sink;
        continue;
      }
      // A blow shakes it.
      const shake = Math.max(0, 1 - (time - hv.hitAt) / 0.4);
      g.rotation.z = (shake * 0.07 * Math.sin(time * 55)) / (1 + extraRoom(shack) * 3);
      const sign = group.getObjectByName('sign');
      if (sign) sign.rotation.y = time * 1.2;
      MODELS[shack.kind].animate?.(group, shack, time, this.sim);
      // About to fall, it smokes.
      if (shack.hp <= Math.max(1, shackHp(shack) * 0.1) && time - hv.smokeAt > 0.35 && dist(shack.pos, me.pos) < 60) {
        hv.smokeAt = time;
        this.burst(shackBody(shack).pos, ground + 2, [0x3a3532, 0x57504b, 0x6f6862], 2, 1.1, -0.9, 2.2);
      }
    }
  }

  private dropShack(hv: ShackView) {
    this.scene.remove(hv.group);
    MODELS[hv.shack.kind].dispose?.(hv.group);
    hv.group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
  }

  /** What flies off the building that stands (or just fell) here when it is hit: wood, or what else it is made of. */
  private chipsAt(at: Vec2, roof = false): number[] {
    for (const { shack } of this.shackViews.values()) {
      if (dist(shack.pos, at) >= 0.1) continue;
      const { chips, color } = shackSpec(shack.kind);
      if (chips) return chips(shack);
      if (roof) return [...WOOD_CHIPS, color];
    }
    return WOOD_CHIPS;
  }

  /** The roads and the paving of waypoints, by road and waypoint; `at` is where each starts. */
  private readonly roadViews = new Map<string, { mesh: THREE.Mesh; at: Vec2 }>();
  private roadsDrawn = -1;

  /** Draws the roads: like the waypoints, ghosts do not see them. */
  private drawRoads(me: Player) {
    const { roads } = this.sim;
    if (roads.version !== this.roadsDrawn) {
      this.roadsDrawn = roads.version;
      const live = new Set<string>();
      const show = (id: string, at: Vec2, make: () => THREE.Mesh) => {
        live.add(id);
        if (this.roadViews.has(id)) return;
        const mesh = make();
        this.roadViews.set(id, { mesh, at });
        this.scene.add(mesh);
      };
      for (const r of roads.roads) show(`road ${r.id}`, r.points[0], () => roadMesh(this.sim.world, r.points));
      for (const s of this.sim.shacks) {
        const { ground } = MODELS[s.kind];
        if (ground) show(`waypoint ${s.id}`, s.pos, () => ground(this.sim.world, s.pos));
      }
      for (const [id, r] of this.roadViews) {
        if (live.has(id)) continue;
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        this.roadViews.delete(id);
      }
    }
    for (const r of this.roadViews.values()) {
      r.mesh.visible = !me.ghost;
      const p = this.near(r.at);
      r.mesh.position.set(p.x, 0, p.z);
    }
  }

  private planDrawn = 0;
  private readonly plannedRoads: { obj: THREE.Object3D; at: Vec2 }[] = [];

  /** Shows the roads the waypoint you are placing would get, and the digit and price at each waypoint around. */
  previewRoads(plan: RoadPlan) {
    if (plan.version !== this.planDrawn) {
      this.planDrawn = plan.version;
      for (const { obj } of this.plannedRoads) {
        this.scene.remove(obj);
        if (obj instanceof CSS2DObject) obj.element.remove();
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      }
      this.plannedRoads.length = 0;
      const w = this.sim.world;
      const show = (obj: THREE.Object3D, at: Vec2) => {
        this.scene.add(obj);
        this.plannedRoads.push({ obj, at });
      };
      for (const r of plan.roads) {
        if (r.wanted) show(new THREE.Mesh(roadGeometry(w, r.points), r.problem ? PREVIEW.no : PREVIEW.ok), r.points[0]);
        const el = document.createElement('div');
        el.className = `road-sign${r.wanted ? ' wanted' : ''}${r.problem ? ' no' : ''}`;
        el.innerHTML = `<kbd>${r.key}</kbd> ${r.problem ?? `◉ ${r.cost}`}`;
        const label = new CSS2DObject(el);
        label.position.y = w.groundAt(r.to.pos) + 1.6;
        show(label, r.to.pos);
      }
    }
    for (const { obj, at } of this.plannedRoads) {
      const p = this.near(at);
      obj.position.x = p.x;
      obj.position.z = p.z;
    }
  }

  private preview: { key: string; view: ReturnType<typeof shackPreview> } | null = null;

  /** Shows where you are about to build a shack (null: you are not building). */
  previewShack(at: { kind: ShackKind; pos: Vec2; turn: number; ok: boolean; monument?: MonumentLook } | null) {
    const key = at ? JSON.stringify([at.kind, at.monument]) : '';
    if (this.preview && this.preview.key !== key) {
      this.scene.remove(this.preview.view.group);
      this.preview.view.group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
      this.preview = null;
    }
    if (!at) return;
    if (!this.preview) {
      this.preview = { key, view: shackPreview(at.kind, at.monument) };
      this.scene.add(this.preview.view.group);
    }
    const { group, paint } = this.preview.view;
    paint(at.ok);
    const p = this.near(at.pos);
    group.position.set(p.x, this.sim.world.terrainAt(at.pos.x, at.pos.z), p.z);
    group.rotation.y = at.turn;
  }

  /**
   * Sprint boots show what they cost: the emptier the bar, the redder the cheeks and the more
   * sweat, during the sprint and until the bar is full again. Others can see who is spent.
   */
  private poseTired(pv: PlayerView, p: Player, time: number, dt: number) {
    const target = p.boots === 'sprint' && !p.ghost ? 1 - Math.min(1, p.stamina / staminaMax(p.skills)) : 0;
    pv.tired += (target - pv.tired) * Math.min(1, dt * 4);
    const k = pv.tired;
    for (const m of pv.flush) {
      m.visible = k > 0.05;
      m.scale.setScalar(0.4 + 0.9 * k);
    }
    pv.sweat.forEach((m, i) => {
      // Each drop starts at the brow, flies outward and falls; more of them the more tired.
      const at = (time / SWEAT_PERIOD + i / SWEAT_DROPS) % 1;
      m.visible = k > 0.2 && i < Math.ceil(k * SWEAT_DROPS);
      const a = (i % 2 ? 1 : -1) * (0.5 + (i >> 1) * 0.55);
      const r = 0.4 + at * 0.28;
      m.position.set(Math.sin(a) * r, 0.2 + at * 0.35 - at * at * 0.75, Math.cos(a) * r);
      const size = Math.min(1, at * 6, (1 - at) * 4);
      m.scale.set(size, size * 1.5, size);
    });
  }

  /** How far the body must go up for the lowest shoe to rest on the ground, or on this much wheel. */
  private footLift(pv: PlayerView, wheels: number): number {
    pv.body.updateMatrix();
    let lowest = Infinity;
    for (const shoe of pv.shoes) {
      const leg = shoe.parent!;
      leg.updateMatrix();
      shoe.updateMatrix();
      const m = FOOT_MATRIX.multiplyMatrices(pv.body.matrix, leg.matrix).multiply(shoe.matrix).elements;
      // The shoe is a scaled sphere: its lowest point is the centre less its reach along y.
      const reach = CHAR_GEO.shoe.parameters.radius * Math.hypot(m[1], m[5], m[9]);
      lowest = Math.min(lowest, m[13] - reach);
    }
    return Math.max(0, wheels - lowest);
  }

  /** Swap the character's materials for see-through copies, or back. */
  private setSeeThrough(pv: PlayerView, on: boolean, opacity = SNEAK_OPACITY) {
    // A see-through sneaker casts no shadow: a solid one would give them away, also while
    // they are still fading in for someone looking their way.
    const changed = pv.seeThrough !== on;
    pv.seeThrough = on;
    pv.body.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o === pv.trail || Array.isArray(o.material)) return;
      if (changed && o.material !== GHOST_MAT) o.castShadow = on ? false : pv.shadows;
      const solid = o.material.userData.solid as THREE.Material | undefined;
      if (on && !solid && o.material !== GHOST_MAT) {
        let c = pv.seeMats.get(o.material);
        if (!c) {
          const clone = o.material.clone();
          clone.transparent = true;
          clone.userData.solid = o.material;
          pv.seeMats.set(o.material, clone);
          pv.seeOpacity = -1;
          c = clone;
        }
        o.material = c;
      } else if (!on && solid) o.material = solid;
    });
    if (on && Math.abs(opacity - pv.seeOpacity) > 0.005) {
      pv.seeOpacity = opacity;
      for (const [m, c] of pv.seeMats) c.opacity = m.opacity * opacity;
    }
  }

  private setGhost(pv: PlayerView, ghost: boolean) {
    pv.ghost = ghost;
    // Dying mid-swing must not leave a slash fading out. The trail keeps its own
    // material: its opacity is animated, and on the shared ghost material that
    // faded every ghost in the world to nothing.
    pv.follow = 0;
    pv.trail.visible = false;
    pv.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o === pv.trail) return;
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

function lambert(color: number, flat = false) {
  return new THREE.MeshLambertMaterial({ color, flatShading: flat });
}

/** For what snow lies on: its colours are in the geometry (see snowCapped). */
const snowy = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

/** A copy of a shape with each face that looks up white, for the snow on it, and the others in this colour. */
function snowCapped(shape: THREE.BufferGeometry, under: number): THREE.BufferGeometry {
  const geo = shape.index ? shape.toNonIndexed() : shape.clone();
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    const up = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    c.set(up > 0.2 ? 0xffffff : under);
    for (let k = 0; k < 3; k++) c.toArray(colors, (i + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function compose(x: number, y: number, z: number, q: THREE.Quaternion, sx: number, sy: number, sz: number) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, matrices: THREE.Matrix4[], shadows: boolean, colors?: number[], each?: number[]) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, matrices.length));
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  // Each its own colour; or each in one of the colours, mixed as by chance but the same for everyone.
  if (each) matrices.forEach((_, i) => mesh.setColorAt(i, new THREE.Color(each[i])));
  else if (colors) matrices.forEach((_, i) => mesh.setColorAt(i, new THREE.Color(colors[(i * 7 + (i >> 2)) % colors.length])));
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
