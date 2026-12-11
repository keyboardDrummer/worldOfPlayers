import { v } from './sim/math';
import { PlayerInput } from './sim/sim';
import { WorldView } from './render/view';

/** Keyboard and mouse to PlayerInput, relative to the camera. */
export class HumanInput {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  enabled = false;
  /** A shop click waiting to be sent with the next input: buy an item, or put one on or off. */
  private shopAction: { buy?: string; wear?: string } = {};
  /** C toggles sneaking; sprinting ends it. */
  sneaking = false;

  constructor(readonly view: WorldView) {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled || e.target instanceof HTMLInputElement) return;
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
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
      // With the mouse locked, a left click attacks or raises the shield.
      if (document.pointerLockElement === canvas) {
        if (e.button === 0) {
          this.pressed.add('Mouse0');
          this.keys.add('Mouse0');
        }
      } else dragging = true;
    });
    window.addEventListener('mouseup', (e) => {
      dragging = false;
      if (e.button === 0) this.keys.delete('Mouse0');
    });
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas && !dragging) return;
      view.cameraYaw -= e.movementX * 0.0025;
      // Past level the camera tilts up (negative pitch), to look and aim up into the trees.
      view.cameraPitch = Math.max(-0.95, Math.min(1.3, view.cameraPitch + e.movementY * 0.002));
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        view.cameraDistance = Math.max(4, Math.min(20, view.cameraDistance + e.deltaY * 0.01));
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

  isDown(code: string) {
    return this.keys.has(code);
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
    const shop = this.shopAction;
    this.shopAction = {};
    const sprint = k('ShiftLeft') || k('ShiftRight');
    if (this.consume('KeyC')) this.sneaking = !this.sneaking;
    if (sprint && (fwd || side)) this.sneaking = false;
    return {
      ...shop,
      move: v(mx, mz),
      sprint,
      sneak: this.sneaking,
      interact: k('KeyE') || k('Space'),
      sense: this.consume('KeyQ'),
      use: this.consume('KeyF') || this.consume('Mouse0'),
      hold: k('KeyF') || k('Mouse0'),
      // Attacks and blocks go where the camera looks.
      aim: yaw,
    };
  }
}
