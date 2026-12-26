import { v } from './sim/math';
import { PlayerInput, VehicleKind } from './sim/sim';
import { SeekKind } from './sim/skills';
import { WorldView } from './render/view';
import { Weapon } from './sim/weapons';
import { Boot } from './sim/boots';
import { shackSpec } from './buildings';
import { BuildOrder, ShackKind } from './sim/shacks';
import { Donation, MonumentDesign } from './sim/monuments';
import { ContractOrder } from './sim/contracts';

/** Turning the shack you are about to place: radians per wheel unit, and per press of Z. */
const TURN_WHEEL = 0.0035;
const TURN_KEY = Math.PI / 4;

/** Keyboard and mouse to PlayerInput, relative to the camera. */
export class HumanInput {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  /** A totem finding spell chosen on the HUD, sent with the next input. */
  private seek: SeekKind | undefined;
  private friendTags: string[] | undefined;
  /** A ritual chosen on the HUD (with the friend tags for a friends-only duel), sent with the next input. */
  private ritual: { kind: NonNullable<PlayerInput['ritual']>; friends?: string[] } | undefined;
  enabled = false;
  /** A shop click waiting to be sent with the next input: buy an item, or put one on or off. */
  private shopAction: { buy?: string; wear?: string; arm?: Weapon; setPrice?: number; boots?: Boot; build?: BuildOrder; donate?: Donation; payUpkeep?: Donation; buyVehicle?: VehicleKind; contract?: ContractOrder; takeContract?: number } = {};
  /**
   * Placing a shack: which one, how far it is turned from facing you, and whether it can stand there
   * (kept up to date by the game loop). F or a click builds it; the wheel and Z turn it. After a waypoint you go on
   * with the next one.
   */
  placing: { kind: ShackKind; turn: number; problem: string | null; /** For a waypoint: where its roads go, and for a teleporter the one it is linked to. */ links?: number[]; gate?: number; monument?: MonumentDesign; /** For a town square: the name of the town. */ town?: string } | null = null;
  /** The building being placed was just ordered. */
  onBuilt: () => void = () => {};
  /** C toggles sneaking; sprinting ends it. */
  sneaking = false;

  constructor(readonly view: WorldView) {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled || e.target instanceof HTMLInputElement) return;
      // While placing a shack, X calls that off: it does not also get on a bike.
      if (!this.keys.has(e.code) && !(e.code === 'KeyX' && this.placing)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    const canvas = view.canvas;
    canvas.addEventListener('click', () => {
      if (!this.enabled || document.pointerLockElement === canvas) return;
      // Pointer lock can be refused (for example in a sandboxed frame); dragging still works then.
      try {
        const r = canvas.requestPointerLock?.() as unknown;
        if (r instanceof Promise) r.catch(() => {});
      } catch {
        /* drag to look instead */
      }
    });
    let dragging = false;
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      // With the mouse locked, a left click attacks or raises the shield; holding the right button always raises the shield.
      if (document.pointerLockElement === canvas) {
        if (e.button === 0) {
          this.pressed.add('Mouse0');
          this.keys.add('Mouse0');
        } else if (e.button === 2) this.keys.add('Mouse2');
      } else dragging = true;
    });
    window.addEventListener('mouseup', (e) => {
      dragging = false;
      if (e.button === 0) this.keys.delete('Mouse0');
      if (e.button === 2) this.keys.delete('Mouse2');
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas && !dragging) return;
      view.cameraYaw -= e.movementX * 0.0025;
      // Past level the camera tilts up (negative pitch), to look and aim up into the trees.
      view.cameraPitch = Math.max(-0.95, Math.min(1.3, view.cameraPitch + e.movementY * 0.002));
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.placing) this.placing.turn += e.deltaY * TURN_WHEEL;
        else view.cameraDistance = Math.max(4, Math.min(20, view.cameraDistance + e.deltaY * 0.01));
        e.preventDefault();
      },
      { passive: false },
    );
  }

  buy(id: string) {
    this.shopAction.buy = id;
  }

  wear(id: string) {
    this.shopAction.wear = id;
  }

  /** Put coins in a waypoint, for its upkeep. (Two clicks before the next input add up.) */
  payUpkeep(d: Donation) {
    const had = this.shopAction.payUpkeep;
    this.shopAction.payUpkeep = had?.to === d.to ? { to: d.to, amount: had.amount + d.amount } : d;
  }

  /** Buy a weapon at a shack. */
  arm(id: Weapon) {
    this.shopAction.arm = id;
  }

  /** Set the prices of the shop of yours you stand at. */
  setPrice(level: number) {
    this.shopAction.setPrice = level;
  }

  /** Buy (or put on) boots at a cobbler. */
  shoe(id: Boot) {
    this.shopAction.boots = id;
  }

  /** Buy a bike or a zeppelin at a vehicle shop. */
  buyVehicle(kind: VehicleKind) {
    this.shopAction.buyVehicle = kind;
  }

  /** Make a contract for other players. */
  makeContract(o: ContractOrder) {
    this.shopAction.contract = o;
  }

  /** Take another contract. */
  takeContract(id: number) {
    this.shopAction.takeContract = id;
  }

  /** Put coins in a monument's donation box. */
  donate(d: Donation) {
    this.shopAction.donate = d;
  }

  /** Start placing a shack (or the monument of this design, or the square of a town of this name), its front toward you. */
  place(kind: ShackKind, { monument, town }: { monument?: MonumentDesign; town?: string } = {}) {
    this.placing = { kind, turn: 0, problem: null, ...(monument ? { monument } : {}), ...(town ? { town } : {}) };
  }

  turnShack(dir = 1) {
    if (this.placing) this.placing.turn += dir * TURN_KEY;
  }

  /** Which way the front of the shack being placed faces. */
  placingTurn() {
    return this.view.cameraYaw + Math.PI + (this.placing?.turn ?? 0);
  }

  isDown(code: string) {
    return this.keys.has(code);
  }

  queueSeek(kind: SeekKind) {
    this.seek = kind;
  }

  /** Sense these friends (by friend tag) on the next tick. */
  queueFriendSense(tags: string[]) {
    this.friendTags = tags;
  }

  queueRitual(kind: NonNullable<PlayerInput['ritual']>, friends?: string[]) {
    this.ritual = { kind, ...(friends ? { friends } : {}) };
  }

  /** Consumes a key press (edge-triggered). */
  consume(code: string) {
    const had = this.pressed.has(code);
    this.pressed.delete(code);
    return had;
  }

  read(dt: number): PlayerInput {
    const k = (c: string) => this.keys.has(c);
    // Arrow keys turn the camera for players without a mouse.
    if (k('ArrowLeft')) this.view.cameraYaw += dt * 2;
    if (k('ArrowRight')) this.view.cameraYaw -= dt * 2;
    // R and V tilt the view up and down, also for aiming without a mouse.
    if (k('KeyR')) this.view.cameraPitch = Math.max(-0.95, this.view.cameraPitch - dt * 1.2);
    if (k('KeyV')) this.view.cameraPitch = Math.min(1.3, this.view.cameraPitch + dt * 1.2);
    const fwd = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    const side = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0);
    const yaw = this.view.cameraYaw;
    // Camera looks along (sin yaw, cos yaw); right is (-cos yaw, sin yaw).
    let mx = Math.sin(yaw) * fwd - Math.cos(yaw) * side;
    let mz = Math.cos(yaw) * fwd + Math.sin(yaw) * side;
    const l = Math.hypot(mx, mz);
    if (l > 1) {
      mx /= l;
      mz /= l;
    }
    // While placing a shack, F or a click builds it instead of attacking.
    let use = this.consume('KeyF');
    use = this.consume('Mouse0') || use;
    const placing = this.placing;
    if (placing) {
      if (use && !placing.problem) {
        const again = shackSpec(placing.kind).keepPlacing;
        this.shopAction.build = { kind: placing.kind, turn: this.placingTurn(), links: placing.links, gate: placing.gate, ...(placing.monument ? { monument: placing.monument } : {}), ...(placing.town ? { town: placing.town } : {}) };
        this.placing = null;
        if (again) this.place(placing.kind);
        this.onBuilt();
      }
      use = false;
    }
    const shop = this.shopAction;
    this.shopAction = {};
    const seek = this.seek;
    this.seek = undefined;
    const senseFriends = this.friendTags;
    this.friendTags = undefined;
    const ritual = this.ritual;
    this.ritual = undefined;
    const sprint = k('ShiftLeft') || k('ShiftRight');
    if (this.consume('KeyC')) this.sneaking = !this.sneaking;
    if (sprint && (fwd || side)) this.sneaking = false;
    return {
      ...shop,
      move: v(mx, mz),
      sprint,
      sneak: this.sneaking,
      interact: k('KeyE'),
      jump: this.consume('Space'),
      ...(this.consume('KeyX') ? { mount: true } : {}),
      ...(this.consume('KeyY') ? { kite: true } : {}),
      sense: this.consume('KeyQ'),
      ...(seek ? { seek } : {}),
      ...(senseFriends ? { senseFriends } : {}),
      ...(ritual ? { ritual: ritual.kind, ...(ritual.friends ? { duelFriends: ritual.friends } : {}) } : {}),
      use,
      hold: !placing && (k('KeyF') || k('Mouse0')),
      ...(!placing && k('Mouse2') ? { block: true } : {}),
      // Attacks and the shield go where the camera looks, and you always face that way too,
      // so S walks you backwards (to keep an eye on whoever passed you the ball).
      aim: yaw,
      face: yaw,
    };
  }
}
