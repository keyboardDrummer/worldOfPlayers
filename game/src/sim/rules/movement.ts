/** Moving players: walking, sprinting, jumping, bumping into things. */
import { hasShield } from '../weapons';
import { CROWN_SNEAK, CROWN_SPEED } from '../crown';
import {
  bootSpec,
  PLAIN_REGEN,
  QUIET_COST,
  QUIET_REGEN,
  RUNNER_REGEN,
  SKATE_RAMP,
  SKATE_START,
  SKATE_STOP_LOSS,
  SKATE_TOP,
  SKATE_TURN_LOSS,
  sprintBootRegen,
  staminaShare,
  WINDED_SPEED,
} from '../boots';
import { PLAYER_RADIUS } from '../constants';
import { EMOTE_SECONDS } from '../emotes';
import {
  add,
  angleDiff,
  clampLen,
  dist,
  heading,
  len,
  norm,
  scale,
  sub,
  v,
  Vec2,
  within,
} from '../math';
import { shackBody } from '../shacks';
import type { Sim } from '../sim';
import {
  senseMax,
  senseRegen,
  sprintSpeed,
  STAMINA_REGEN,
  staminaMax,
  WALK_SPEED,
} from '../skills';
import { DRY_GRIP, WET_GRIP } from '../storm';
import { SHIELD_SPEED } from '../weapons';
import { Obstacle } from '../world';
import { OnSim } from './onSim';
import { SNEAK_SPEED } from './sneaking';
import { ghostOnly } from './totems';
import { emptyInput, Player, PlayerInput } from './types';

/** Ghosts float quickly, so the walk to a revival totem does not take ages. */
export const GHOST_SPEED = 1.5;
/** Walking or sprinting backwards (against your facing) goes at this share of the speed. */
export const BACKWARD_SPEED = 0.95;
/**
 * Jumping (Space): about a meter high and 0.7 s in the air. It has nothing to do with stamina.
 * A higher jump also reaches a ball before someone else does.
 */
export const JUMP_SPEED = 5.5;
export const JUMP_GRAVITY = 16;
/** Pressing jump this long before you land still counts: you jump again on landing (seconds). */
export const JUMP_EARLY = 0.2;
/** The highest a jump gets you, in meters. */
export const JUMP_HEIGHT = (JUMP_SPEED * JUMP_SPEED) / (2 * JUMP_GRAVITY);
/** How long a jump keeps you in the air, in seconds. */
export const JUMP_AIR_TIME = (2 * JUMP_SPEED) / JUMP_GRAVITY;
/** Moves a jumping player on by dt: up, then back down under gravity until they land. */
export function stepFall(p: { jumpY: number; jumpVy: number; ghost: boolean }, dt: number) {
  if (!(p.jumpY > 0) && !(p.jumpVy > 0)) return;
  p.jumpY += p.jumpVy * dt - 0.5 * JUMP_GRAVITY * dt * dt;
  p.jumpVy -= JUMP_GRAVITY * dt;
  if (p.jumpY <= 0 || p.ghost) {
    p.jumpY = 0;
    p.jumpVy = 0;
  }
}
/** How much stamina a player can have: their bar, less in plain shoes (ghosts have it all). */
export const staminaCap = (p: Pick<Player, 'skills' | 'boots' | 'ghost'>) => staminaMax(p.skills) * (p.ghost ? 1 : staminaShare(p.boots));

export class MovementRules extends OnSim {
  /** Slowed by sprint boots: since the last sprint, until the stamina bar is full again. */
  isWinded(this: Sim, p: Player): boolean {
    return p.boots === 'sprint' && !p.ghost && !p.sprinting && p.stamina < staminaCap(p);
  }

  /** Going faster than a walk, sprinting, on skates or driving a bike: it tramples flowers and scares pigeons. */
  isRushing(this: Sim, p: Player): boolean {
    if (p.ride) return p.ride.seat === 'driver' && p.ride.phase !== 'on' && len(p.vel) > WALK_SPEED + 0.3;
    return p.sprinting || (p.boots === 'skates' && !p.ghost && len(p.vel) > WALK_SPEED + 0.3);
  }

  stepPlayer(this: Sim, p: Player, dt: number) {
    p.senseEnergy = Math.min(senseMax(p.skills), p.senseEnergy + senseRegen(p.skills) * dt);
    if (p.sense && (p.sense.until <= this.time || (p.sense.guide && p.ghost))) p.sense = null;
    if (p.sense?.guide && this.flower(p.sense.flowerId ?? -1)?.state !== 'growing') p.sense.flowerId = this.nearestFlower(p.pos)?.id ?? null;
    this.stepSeek(p);
    if (p.friendSense && p.friendSense.until <= this.time) p.friendSense = null;
    if (p.devilSense && p.devilSense.until <= this.time) p.devilSense = null;

    // Stunned: no moving, no acting, nothing picked; only what was under way runs on (a fall, a bike rolling, a zeppelin drifting).
    const input = this.isStunned(p) ? emptyInput() : p.input;

    if (p.duel) this.stepDuel(p);
    if (p.quest && this.time >= p.quest.until) this.endQuest(p);
    else if (p.quest?.kind === 'revenge' && !this.revengeFoe(p)) this.endQuest(p); // the killer left
    if (p.quest?.kind === 'survival') this.stepSurvival(p);
    if (p.ghost && p.revengeOn !== null && !this.player(p.revengeOn)) p.revengeOn = null;
    this.stepAction(p, input);
    this.stepRobbed(p);
    if (p.emote && (p.ghost || this.time >= p.emote.until)) p.emote = null;
    if (input.emote && !p.ghost) p.emote = { kind: input.emote, until: this.time + EMOTE_SECONDS };

    if (input.face !== undefined && !p.action) p.facing = input.face;
    // Q senses the way back to life for a ghost, and the killer on a revenge or the target of a kill contract. Otherwise it does nothing: the flower finding ritual finds flowers.
    if (input.sense) {
      if (p.ghost) this.castSeek(p, 'revive');
      else this.senseKiller(p);
    }
    else if (input.seek) this.castSeek(p, input.seek);
    if (input.senseFriends) this.senseFriends(p, input.senseFriends);
    if (input.block && hasShield(p.item)) this.raiseShield(p, input);
    if (input.use) this.use(p, input);
    this.stepKite(p, input);
    this.stepJump(p, input, dt);
    if (input.buy) this.buy(p, input.buy);
    if (input.wear) this.wear(p, input.wear);
    if (input.setPrice !== undefined) this.setPrice(p, input.setPrice);
    if (input.arm) this.arm(p, input.arm);
    if (input.boots) this.shoe(p, input.boots);
    if (input.buyVehicle) this.buyVehicle(p, input.buyVehicle);
    if (input.mount) this.mount(p);
    if (input.build) this.build(p, input.build, input.aim);
    if (input.donate) this.donate(p, input.donate);
    if (input.payUpkeep) this.payUpkeep(p, input.payUpkeep);
    if (input.contract) this.makeContract(p, input.contract);
    if (input.takeContract !== undefined) this.takeContract(p, input.takeContract);
    if (input.ritual) this.startRitual(p, input.ritual, input.duelFriends);
    this.stepRitual(p, input);

    // Interact: revive or take a quest at a totem, start a shoot, pick a pocket, otherwise pick a flower.
    const totem = input.interact ? this.usableTotem(p) : undefined;
    const field = input.interact && !totem ? this.servable(p) : undefined;
    if (!input.interact) this.grabbing.delete(p.id);
    if (!input.interact) this.robbing.delete(p.id);
    // A weapon on the ground goes first, but walking over one does not break off a theft under way.
    const crown = input.interact && !totem && !field ? this.takeableCrown(p) : undefined;
    const drop = input.interact && !crown && !p.steal && !this.robbing.has(p.id) && !this.grabbing.has(p.id) ? this.grabbable(p) : undefined;
    const stealing = input.interact && !crown && !drop && !totem && !field && p.pickTarget === null && this.steal(p);
    if (!stealing) p.steal = null;
    const warping = this.teleport(p, input.interact && !crown && !drop && !totem && !field && !stealing, dt);
    if (crown) {
      this.takeCrown(p, crown);
    } else if (drop) {
      this.grab(p, drop);
    } else if (totem) {
      this.useTotem(p, totem);
    } else if (field) {
      this.serve(field, p);
    } else if (input.interact && !p.ghost && !p.ride && !stealing && !warping) {
      const mushroom = this.pickableMushroom(p);
      if (mushroom) this.pickMushroom(p, mushroom, dt);
      else this.pick(p, dt);
    } else {
      p.pickTarget = null;
      p.pickProgress = 0;
    }

    this.wearWeapon(p, dt);
    if (p.ride) {
      this.stepRide(p, p.ride, input, dt);
      return;
    }

    // Bought boots wear out: back to plain shoes, which have no stamina.
    if (p.boots !== 'plain' && this.time >= p.bootsUntil) {
      this.log('wornOut', `${p.name}'s ${bootSpec(p.boots)!.name.toLowerCase()} wore out`, 'info', [p.id], p.pos);
      p.boots = 'plain';
      p.bootsUntil = 0;
      p.glide = 0;
    }
    // Movement with stamina-limited sprint. Ghosts drift at walking pace.
    const move = clampLen(input.move, 1);
    const moving = len(move) > 0.05;
    const max = staminaCap(p);
    p.stamina = Math.min(p.stamina, max);
    if (p.exhausted && p.stamina >= Math.min(1, max)) p.exhausted = false;
    p.sneaking = !!input.sneak && !p.ghost && p.kite === null;
    const skating = p.boots === 'skates' && !p.ghost;
    p.sprinting = input.sprint && !skating && p.kite === null && !p.sneaking && moving && !p.exhausted && p.stamina > 0 && !p.ghost;
    // Quiet boots: sneaking goes at walking speed, for as long as the stamina lasts.
    const quiet = p.boots === 'quiet' && p.sneaking && moving && !p.exhausted && p.stamina > 0 && p.pickTarget === null;
    if (p.sprinting || quiet) {
      p.stamina = Math.max(0, p.stamina - dt * (quiet ? QUIET_COST : 1));
      if (p.stamina === 0) p.exhausted = true;
    } else if (p.ghost) {
      p.stamina = Math.min(max, p.stamina + STAMINA_REGEN * dt);
    } else if (p.boots === 'sprint') {
      // Refills while moving too, but you are slow until it is full (see isWinded).
      p.stamina = Math.min(max, p.stamina + sprintBootRegen(sprintSpeed(p.skills)) * dt);
    } else if (p.boots === 'quiet') {
      if (!p.sneaking) p.stamina = Math.min(max, p.stamina + QUIET_REGEN * dt);
    } else if (!moving) {
      // Plain shoes, runner boots and skates: stamina comes back only while standing still.
      p.stamina = Math.min(max, p.stamina + (p.boots === 'plain' ? PLAIN_REGEN : RUNNER_REGEN) * dt);
    }
    // Picking means crouching: slow walk only. Swinging and drawing slow you too, and a raised shield more.
    const picking = p.pickTarget !== null;
    let speed = picking ? 1.2 : p.sprinting ? sprintSpeed(p.skills) : p.sneaking && !quiet && !p.crown ? WALK_SPEED * SNEAK_SPEED : WALK_SPEED;
    if (this.isWinded(p)) speed = Math.min(speed, WALK_SPEED * WINDED_SPEED);
    if (skating) {
      // Speed builds going straight, and turning (or stopping) loses it.
      if (moving && !picking && !p.sneaking) {
        const dir = heading(move);
        const turn = Math.abs(angleDiff(dir, p.glideDir));
        p.glideDir = dir;
        p.glide = Math.max(0, Math.min(1, p.glide + dt / SKATE_RAMP - turn * SKATE_TURN_LOSS));
      } else {
        p.glide = Math.max(0, p.glide - SKATE_STOP_LOSS * dt);
      }
      if (!picking && !p.sneaking) speed = WALK_SPEED * (SKATE_START + (SKATE_TOP - SKATE_START) * p.glide);
    }
    if (p.action) speed *= p.action.kind === 'block' ? SHIELD_SPEED : 0.5;
    // Walking (or sprinting) backwards, against the way you face, is a little slower.
    if (moving && Math.abs(angleDiff(heading(move), p.facing)) > Math.PI / 2) speed *= BACKWARD_SPEED;
    if (p.crown) speed *= p.sneaking ? CROWN_SNEAK : CROWN_SPEED;
    if (!picking) speed *= this.roadBoost(p);
    if (p.ghost) speed = WALK_SPEED * GHOST_SPEED;
    if (moving && !p.ghost) {
      // Uphill is slower, downhill a little faster.
      const rise = this.world.groundAt(add(p.pos, norm(move))) - this.world.groundAt(p.pos);
      speed *= rise > 0 ? 1 / (1 + rise * 0.9) : Math.min(1.15, 1 - rise * 0.1);
    }
    const desired = scale(move, speed);
    const k = Math.min(1, dt * this.grip(p));
    p.vel = add(p.vel, scale(sub(desired, p.vel), k));
    this.moveBy(p, scale(p.vel, dt));
    if (input.face === undefined && !p.action && len(p.vel) > 0.4) p.facing = heading(p.vel);
    this.updateStealth(p, dt);
  }

  /** How fast a player on foot gets to the speed they want (per second): slow on the wet ground under a storm, unless in sprint boots. */
  grip(this: Sim, p: Player): number {
    return p.ghost || p.boots === 'sprint' || !this.stormOver(p.pos) ? DRY_GRIP : WET_GRIP;
  }

  /** Moves a player, sliding along stream banks instead of walking into the water. */
  moveBy(this: Sim, p: Player, d: Vec2) {
    const w = this.world;
    const full = add(p.pos, d);
    if (!w.blocked(full)) p.pos = full;
    else if (!w.blocked(v(p.pos.x + d.x, p.pos.z))) p.pos = v(p.pos.x + d.x, p.pos.z);
    else if (!w.blocked(v(p.pos.x, p.pos.z + d.z))) p.pos = v(p.pos.x, p.pos.z + d.z);
  }

  resolveCollisions(this: Sim) {
    const markers: Obstacle[] = this.fields.map((h) => ({ pos: h.arena.center, radius: 0.6 }));
    const totems = this.totems.filter((t) => t.readyAt <= this.time);
    const solidFor = (all: boolean) => totems.filter((t) => all || !ghostOnly(t.kind)).map((t) => ({ pos: t.pos, radius: 0.55 }));
    // Revival and judge totems are not there for the living: they walk through them, as they cannot see them.
    const forGhosts = solidFor(true);
    const forLiving = solidFor(false);
    // A shack is solid for the living; ghosts float through it.
    const shacks = this.shacks.map(shackBody);
    const pushOut = (p: Player, solids: Obstacle[]) => {
      for (const o of solids) {
        const min = o.radius + PLAYER_RADIUS;
        if (!within(p.pos, o.pos, min)) continue;
        const d = dist(p.pos, o.pos);
        if (d >= min || d < 1e-6) continue;
        const out = add(o.pos, scale(sub(p.pos, o.pos), min / d));
        if (!this.world.blocked(out)) p.pos = out;
      }
    };
    for (const p of this.players) {
      if (this.aloft(p)) continue;
      pushOut(p, this.world.obstaclesNear(p.pos, PLAYER_RADIUS));
      pushOut(p, markers);
      pushOut(p, p.ghost ? forGhosts : forLiving);
      if (!p.ghost) pushOut(p, shacks);
    }
    // Ghosts pass through the living.
    const solid = this.players.filter((p) => !p.ghost && !this.aloft(p));
    for (let i = 0; i < solid.length; i++) {
      for (let j = i + 1; j < solid.length; j++) {
        const a = solid[i];
        const b = solid[j];
        const min = PLAYER_RADIUS * 2;
        if (!within(a.pos, b.pos, min) || this.shareRide(a, b)) continue;
        const d = dist(a.pos, b.pos);
        if (d >= min) continue;
        const n = d > 1e-6 ? scale(sub(b.pos, a.pos), 1 / d) : v(1, 0);
        const push = (min - d) / 2;
        const na = sub(a.pos, scale(n, push));
        const nb = add(b.pos, scale(n, push));
        if (!this.world.blocked(na)) a.pos = na;
        if (!this.world.blocked(nb)) b.pos = nb;
      }
    }
  }

  /** Until when each player's press of jump still counts, for those who pressed it just before landing. */
  readonly jumpAsked = new Map<number, number>();

  /** A jump: up from the ground, back down under gravity. Only from the ground; pressed just before landing, it starts on landing. */
  stepJump(this: Sim, p: Player, input: PlayerInput, dt: number) {
    if (p.ghost || p.ride || this.isStunned(p)) this.jumpAsked.delete(p.id);
    else if (input.jump) this.jumpAsked.set(p.id, this.time + JUMP_EARLY);
    const asked = this.jumpAsked.get(p.id);
    if (asked !== undefined && asked < this.time) this.jumpAsked.delete(p.id);
    else if (asked !== undefined && p.jumpY === 0 && p.jumpVy === 0) {
      this.jumpAsked.delete(p.id);
      p.jumpVy = JUMP_SPEED;
      p.jumpTouched = false;
      p.pickTarget = null;
      p.pickProgress = 0;
    }
    stepFall(p, dt);
  }
}
