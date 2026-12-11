import * as THREE from 'three';
import { cosmetic } from '../sim/cosmetics';

/**
 * Clothes and accessories as small three.js models, sized for the round characters
 * in view.ts. Each item is attached to a part of the character:
 * - head: the head group (origin at the middle of the head, radius 0.4, face toward +z)
 * - body: the body group (torso from y 0.24 to 1.0, front at z 0.23, back at z -0.23)
 * - legL / legR: the leg groups (the shoe at y -0.3)
 */
export interface CosmeticParts {
  head?: THREE.Object3D;
  body?: THREE.Object3D;
  legL?: THREE.Object3D;
  legR?: THREE.Object3D;
  /** For hats: how high the hat reaches above the middle of the head (to lift a halo over it). */
  top?: number;
  /** Things that flap (butterfly and dragon wings), with the side they are on. */
  flappers?: { obj: THREE.Object3D; side: number }[];
}

const mats = new Map<string, THREE.Material>();
function mat(color: number, opts: { glow?: number; side?: THREE.Side } = {}): THREE.Material {
  const key = `${color}/${opts.glow ?? 0}/${opts.side ?? 0}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({
      color,
      emissive: opts.glow ? new THREE.Color(color).multiplyScalar(opts.glow) : 0x000000,
      side: opts.side ?? THREE.FrontSide,
    });
    mats.set(key, m);
  }
  return m;
}
const GOLD = 0xffcc33;
const gold = () => mat(GOLD, { glow: 0.25 });

function mesh(geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  return o;
}

/** A five-pointed star, flat in the xy plane. */
function starGeometry(outer: number, inner: number, depth: number) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** A hat brim: a flat disc. */
const brim = (r: number, color: number, y: number) => mesh(new THREE.CylinderGeometry(r, r, 0.03, 28), mat(color), 0, y, 0);

function hat(id: string, color: number): { obj: THREE.Object3D; top: number } {
  const g = new THREE.Group();
  g.position.set(0, 0, -0.03);
  g.rotation.x = -0.12; // a little back on the head
  let top = 0.5;
  switch (id) {
    case 'beanie': {
      const cap = mesh(new THREE.SphereGeometry(0.43, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), mat(color), 0, 0.04, 0);
      const band = mesh(new THREE.TorusGeometry(0.4, 0.05, 8, 28), mat(0xf4f4f4), 0, 0.2, 0);
      band.rotation.x = Math.PI / 2;
      const pom = mesh(new THREE.SphereGeometry(0.1, 10, 8), mat(0xf4f4f4), 0, 0.5, 0);
      g.add(cap, band, pom);
      top = 0.6;
      break;
    }
    case 'straw-hat': {
      g.add(brim(0.66, color, 0.27), mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.24, 20), mat(color), 0, 0.4, 0));
      const band = mesh(new THREE.CylinderGeometry(0.345, 0.345, 0.06, 20), mat(0xc0392b), 0, 0.31, 0);
      g.add(band);
      top = 0.55;
      break;
    }
    case 'flower-crown': {
      const ring = mesh(new THREE.TorusGeometry(0.36, 0.035, 6, 28), mat(0x5fbf4a), 0, 0.24, 0);
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
      const colors = [0xff8fc8, 0xffd23f, 0xffffff, 0xb084ff, 0xff7b39];
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        g.add(mesh(new THREE.SphereGeometry(0.065, 8, 6), mat(colors[i % colors.length], { glow: 0.15 }), Math.sin(a) * 0.36, 0.27, Math.cos(a) * 0.36));
      }
      top = 0.4;
      break;
    }
    case 'cowboy-hat': {
      const b = brim(0.62, color, 0.27);
      b.scale.z = 0.85;
      // The sides of the brim curl up.
      for (const side of [-1, 1]) {
        const curl = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 16, 1, false, 0, Math.PI), mat(color), 0.5 * side, 0.34, 0);
        curl.rotation.z = -0.9 * side;
        curl.rotation.y = side > 0 ? 0 : Math.PI;
        g.add(curl);
      }
      const crown = mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.34, 18), mat(color), 0, 0.44, 0);
      crown.scale.z = 0.85;
      const band = mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 18), mat(0x2b1d14), 0, 0.31, 0);
      band.scale.z = 0.85;
      g.add(b, crown, band);
      top = 0.65;
      break;
    }
    case 'top-hat': {
      g.add(brim(0.45, color, 0.3), mesh(new THREE.CylinderGeometry(0.28, 0.27, 0.6, 22), mat(color), 0, 0.6, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.08, 22), mat(0xc0392b), 0, 0.36, 0));
      top = 0.92;
      break;
    }
    case 'wizard-hat': {
      g.add(brim(0.56, color, 0.27));
      const cone = mesh(new THREE.ConeGeometry(0.36, 0.95, 20), mat(color), 0, 0.75, -0.04);
      cone.rotation.x = -0.18;
      g.add(cone);
      const star = mesh(starGeometry(0.09, 0.04, 0.02), gold(), 0, 0.6, 0.27);
      star.rotation.x = -0.3;
      const moon = mesh(new THREE.TorusGeometry(0.05, 0.015, 6, 12, Math.PI * 1.3), gold(), 0.15, 0.85, 0.15);
      moon.rotation.y = 0.5;
      g.add(star, moon);
      top = 1.15;
      break;
    }
    case 'crown': {
      const ring = mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 24, 1, true), mat(GOLD, { glow: 0.3, side: THREE.DoubleSide }), 0, 0.36, 0);
      g.add(ring);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        g.add(mesh(new THREE.ConeGeometry(0.06, 0.16, 6), gold(), Math.sin(a) * 0.29, 0.52, Math.cos(a) * 0.29));
        g.add(mesh(new THREE.SphereGeometry(0.03, 6, 4), gold(), Math.sin(a) * 0.29, 0.61, Math.cos(a) * 0.29));
      }
      const gems = [0xd8262a, 0x3f8fd8, 0x2bb673];
      for (let i = 0; i < 3; i++) {
        const a = ((i - 1) / 6) * Math.PI * 2;
        g.add(mesh(new THREE.OctahedronGeometry(0.04), mat(gems[i], { glow: 0.4 }), Math.sin(a) * 0.31, 0.36, Math.cos(a) * 0.31));
      }
      top = 0.62;
      break;
    }
  }
  return { obj: g, top };
}

function face(id: string, color: number): THREE.Object3D {
  const g = new THREE.Group();
  const frame = mat(color);
  const ring = (x: number, r: number, tube: number, m = frame) => mesh(new THREE.TorusGeometry(r, tube, 6, 20), m, x, 0, 0.41);
  const arms = () => {
    for (const side of [-1, 1]) {
      const arm = mesh(new THREE.BoxGeometry(0.015, 0.015, 0.3), frame, 0.36 * side, 0.02, 0.24);
      arm.rotation.y = 0.25 * side;
      g.add(arm);
    }
  };
  switch (id) {
    case 'round-glasses':
      g.add(ring(-0.13, 0.085, 0.014), ring(0.13, 0.085, 0.014), mesh(new THREE.BoxGeometry(0.09, 0.014, 0.014), frame, 0, 0.02, 0.43));
      arms();
      break;
    case 'mustache':
      for (const side of [-1, 1]) {
        const m = mesh(new THREE.SphereGeometry(0.07, 10, 8), frame, 0.065 * side, -0.07, 0.385);
        m.scale.set(1.3, 0.45, 0.6);
        m.rotation.z = 0.35 * side;
        g.add(m);
      }
      break;
    case 'sunglasses': {
      for (const side of [-1, 1]) {
        const lens = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 18), mat(color), 0.13 * side, 0, 0.415);
        lens.rotation.x = Math.PI / 2;
        lens.scale.set(1.1, 1, 0.8);
        g.add(lens);
      }
      g.add(mesh(new THREE.BoxGeometry(0.4, 0.025, 0.02), frame, 0, 0.06, 0.42));
      arms();
      break;
    }
    case 'monocle': {
      g.add(ring(0.13, 0.09, 0.016, gold()));
      const glass = mesh(new THREE.CircleGeometry(0.085, 18), new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.3 }), 0.13, 0, 0.412);
      const chain = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.35, 4), gold(), 0.2, -0.24, 0.36);
      chain.rotation.z = 0.35;
      g.add(glass, chain);
      break;
    }
    case 'star-glasses': {
      for (const side of [-1, 1]) g.add(mesh(starGeometry(0.13, 0.06, 0.025), mat(color, { glow: 0.3 }), 0.14 * side, 0.01, 0.42));
      g.add(mesh(new THREE.BoxGeometry(0.06, 0.02, 0.02), mat(color), 0, 0.02, 0.43));
      break;
    }
    case 'masquerade': {
      for (const side of [-1, 1]) {
        const eye = mesh(new THREE.TorusGeometry(0.08, 0.045, 8, 18), mat(color), 0.13 * side, 0.01, 0.4);
        eye.scale.set(1.3, 0.85, 1);
        g.add(eye);
      }
      g.add(mesh(new THREE.BoxGeometry(0.08, 0.05, 0.04), mat(color), 0, 0.02, 0.41));
      // A feather sweeping up on one side.
      const feather = mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(GOLD, { glow: 0.2 }), 0.32, 0.18, 0.33);
      feather.scale.set(0.6, 3, 0.3);
      feather.rotation.z = -0.5;
      g.add(feather);
      break;
    }
  }
  return g;
}

function neck(id: string, color: number): THREE.Object3D {
  const g = new THREE.Group();
  switch (id) {
    case 'scarf': {
      for (let i = 0; i < 2; i++) {
        const t = mesh(new THREE.TorusGeometry(0.2, 0.05, 8, 20), mat(i ? 0xf4f4f4 : color), 0, 0.95 - i * 0.06, 0);
        t.rotation.x = Math.PI / 2;
        g.add(t);
      }
      const tail = mesh(new THREE.BoxGeometry(0.1, 0.32, 0.04), mat(color), 0.1, 0.76, 0.22);
      tail.rotation.z = 0.12;
      g.add(tail, mesh(new THREE.BoxGeometry(0.104, 0.05, 0.044), mat(0xf4f4f4), 0.11, 0.7, 0.22));
      break;
    }
    case 'bow-tie': {
      for (const side of [-1, 1]) {
        const wing = mesh(new THREE.ConeGeometry(0.06, 0.12, 4), mat(color), 0.065 * side, 0.93, 0.21);
        wing.rotation.z = (Math.PI / 2) * side;
        g.add(wing);
      }
      g.add(mesh(new THREE.SphereGeometry(0.03, 8, 6), mat(color), 0, 0.93, 0.23));
      break;
    }
    case 'bead-necklace': {
      const colors = [color, 0xffffff, 0xff8fa3];
      for (let i = 0; i < 13; i++) {
        const a = -1.5 + (3 * i) / 12;
        g.add(mesh(new THREE.SphereGeometry(0.03, 8, 6), mat(colors[i % 3]), Math.sin(a) * 0.22, 0.9 - Math.cos(a) * 0.06, Math.cos(a) * 0.2));
      }
      break;
    }
    case 'ruff': {
      const r = mesh(new THREE.TorusGeometry(0.22, 0.08, 8, 24), mat(color), 0, 0.98, 0);
      r.rotation.x = Math.PI / 2;
      r.scale.z = 0.6;
      g.add(r);
      break;
    }
    case 'gold-chain': {
      const c = mesh(new THREE.TorusGeometry(0.22, 0.018, 6, 24), gold(), 0, 0.88, 0.03);
      c.rotation.x = Math.PI / 2 - 0.5;
      const medal = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 16), gold(), 0, 0.72, 0.235);
      medal.rotation.x = Math.PI / 2;
      g.add(c, medal);
      break;
    }
  }
  return g;
}

function back(id: string, color: number, flappers: { obj: THREE.Object3D; side: number }[]): THREE.Object3D {
  const g = new THREE.Group();
  const cape = (c: number, trim: number | null) => {
    const cloth = mesh(new THREE.BoxGeometry(0.56, 0.8, 0.03), mat(c), 0, 0.57, -0.29);
    cloth.rotation.x = 0.16;
    g.add(cloth);
    const collar = mesh(new THREE.TorusGeometry(0.21, 0.04, 6, 18, Math.PI), mat(trim ?? c), 0, 0.97, -0.02);
    collar.rotation.x = Math.PI / 2;
    collar.rotation.z = Math.PI;
    g.add(collar);
    if (trim !== null) {
      const hem = mesh(new THREE.BoxGeometry(0.58, 0.08, 0.05), mat(trim), 0, 0.2, -0.35);
      hem.rotation.x = 0.16;
      g.add(hem);
      g.add(mesh(new THREE.SphereGeometry(0.045, 8, 6), gold(), 0, 0.93, 0.2));
    }
  };
  switch (id) {
    case 'backpack': {
      g.add(mesh(new THREE.BoxGeometry(0.38, 0.42, 0.2), mat(color), 0, 0.64, -0.32));
      g.add(mesh(new THREE.BoxGeometry(0.39, 0.14, 0.21), mat(new THREE.Color(color).multiplyScalar(0.7).getHex()), 0, 0.8, -0.32));
      g.add(mesh(new THREE.BoxGeometry(0.2, 0.14, 0.06), mat(new THREE.Color(color).multiplyScalar(0.8).getHex()), 0, 0.52, -0.44));
      for (const side of [-1, 1]) {
        const strap = mesh(new THREE.TorusGeometry(0.2, 0.02, 4, 12, Math.PI), mat(0x5a4636), 0.13 * side, 0.73, -0.02);
        strap.rotation.y = Math.PI / 2;
        g.add(strap);
      }
      break;
    }
    case 'red-cape':
      cape(color, null);
      break;
    case 'royal-cape':
      cape(color, 0xfaf6ee);
      break;
    case 'butterfly-wings':
    case 'dragon-wings': {
      const dragon = id === 'dragon-wings';
      for (const side of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(0.06 * side, 0.75, -0.26);
        if (dragon) {
          // A bat-like wing: a fan of bones with a membrane between them.
          const shape = new THREE.Shape();
          shape.moveTo(0, 0);
          shape.lineTo(0.75, 0.45);
          shape.lineTo(0.62, 0.1);
          shape.lineTo(0.7, -0.15);
          shape.lineTo(0.45, -0.1);
          shape.lineTo(0.45, -0.35);
          shape.lineTo(0.2, -0.2);
          shape.closePath();
          const wing = mesh(new THREE.ShapeGeometry(shape), mat(color, { side: THREE.DoubleSide }));
          wing.scale.x = side;
          const bone = mesh(new THREE.CylinderGeometry(0.02, 0.012, 0.88, 5), mat(0x1b4d1e), 0.37 * side, 0.23, 0.005);
          bone.rotation.z = -1.03 * side;
          pivot.add(wing, bone);
        } else {
          const upper = mesh(new THREE.SphereGeometry(0.25, 12, 8), mat(color, { glow: 0.1 }), 0.25 * side, 0.12, 0);
          upper.scale.set(1, 0.85, 0.06);
          upper.rotation.z = 0.5 * side;
          const lower = mesh(new THREE.SphereGeometry(0.16, 10, 8), mat(0x2a1d1a), 0.18 * side, -0.16, 0.005);
          lower.scale.set(1, 1.1, 0.06);
          lower.rotation.z = -0.4 * side;
          const spot = mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(0xffffff), 0.32 * side, 0.18, 0.02);
          spot.scale.z = 0.1;
          pivot.add(upper, lower, spot);
        }
        g.add(pivot);
        flappers.push({ obj: pivot, side });
      }
      break;
    }
  }
  return g;
}

function feet(id: string, color: number): THREE.Object3D {
  const g = new THREE.Group();
  const m = id === 'golden-boots' ? gold() : mat(color);
  const toe = (s: number, sx = 1, sy = 0.75, sz = 1.4) => {
    const o = mesh(new THREE.SphereGeometry(s, 10, 8), m, 0, -0.3, 0.04);
    o.scale.set(sx, sy, sz);
    return o;
  };
  switch (id) {
    case 'rain-boots':
    case 'golden-boots':
      g.add(toe(0.125), mesh(new THREE.CylinderGeometry(0.105, 0.1, 0.26, 12), m, 0, -0.17, 0));
      break;
    case 'sneakers': {
      g.add(toe(0.125));
      const sole = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 14), mat(0xd8262a), 0, -0.36, 0.04);
      sole.scale.z = 1.4;
      g.add(sole);
      break;
    }
    case 'clogs':
      g.add(toe(0.13, 1.05, 0.8, 1.55));
      break;
  }
  return g;
}

/** The model of an item, split over the parts of the character it goes on. */
export function buildCosmetic(id: string): CosmeticParts {
  const c = cosmetic(id);
  if (!c) return {};
  switch (c.slot) {
    case 'hat': {
      const { obj, top } = hat(id, c.color);
      return { head: obj, top };
    }
    case 'face':
      return { head: face(id, c.color) };
    case 'neck':
      return { body: neck(id, c.color) };
    case 'back': {
      const flappers: { obj: THREE.Object3D; side: number }[] = [];
      return { body: back(id, c.color, flappers), flappers };
    }
    case 'feet':
      return { legL: feet(id, c.color), legR: feet(id, c.color) };
  }
}

/** A stand-alone model of an item for a shop display, centred around the origin. */
export function displayModel(id: string): THREE.Object3D {
  const parts = buildCosmetic(id);
  const g = new THREE.Group();
  if (parts.head) g.add(parts.head);
  if (parts.body) {
    parts.body.position.y -= 0.7;
    g.add(parts.body);
  }
  if (parts.legL) {
    parts.legL.position.set(-0.12, 0.3, 0);
    g.add(parts.legL);
  }
  if (parts.legR) {
    parts.legR.position.set(0.12, 0.3, 0);
    g.add(parts.legR);
  }
  return g;
}

let thumbs: Map<string, string> | null = null;

/** Small pictures of every item for the shop, drawn once with a little offscreen renderer. */
export function itemThumbnails(ids: string[]): Map<string, string> {
  if (thumbs) return thumbs;
  thumbs = new Map();
  let r: THREE.WebGLRenderer;
  try {
    r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  } catch {
    return thumbs; // no WebGL to spare: the shop shows colour swatches instead
  }
  const size = 112;
  r.setSize(size, size);
  r.setPixelRatio(1);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(2, 3, 4);
  scene.add(sun);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
  for (const id of ids) {
    const m = displayModel(id);
    // Turn it a little, so it reads as 3D.
    m.rotation.y = id.includes('wings') || id.includes('cape') || id === 'backpack' ? Math.PI * 0.8 : 0.5;
    scene.add(m);
    const box = new THREE.Box3().setFromObject(m);
    const c = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2;
    const d = radius / Math.sin((cam.fov * Math.PI) / 360);
    cam.position.set(c.x, c.y + d * 0.35, c.z + d * 0.94);
    cam.lookAt(c);
    r.render(scene, cam);
    thumbs.set(id, r.domElement.toDataURL());
    scene.remove(m);
  }
  r.dispose();
  r.forceContextLoss();
  return thumbs;
}
