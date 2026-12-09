import * as THREE from 'three';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Rng, dist } from '../sim/math';
import { Flower, PICK_TIME, Player, Sim } from '../sim/sim';
import { WorldLayout } from '../sim/world';

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

interface PlayerView {
  root: THREE.Group;
  body: THREE.Group;
  label: HTMLDivElement;
  pickBar: HTMLDivElement;
  bob: number;
}

interface FlowerView {
  root: THREE.Group;
  sparkle: THREE.Sprite | null;
  shown: number; // 0..1 fade
}

/** Draws the simulation with three.js. Owns no game state. */
export class WorldView {
  readonly renderer: THREE.WebGLRenderer;
  readonly labels: CSS2DRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
  cameraYaw = Math.PI; // looking toward -z (into the orchard) from the spawn
  cameraPitch = 0.42;
  cameraDistance = 9;

  private players = new Map<number, PlayerView>();
  private flowers = new Map<number, FlowerView>();
  private markerRing!: THREE.Mesh;
  private markerFlag!: THREE.Mesh;
  private beam!: THREE.Mesh;
  private sparkleTexture = makeSparkleTexture();
  private flowerParts = {
    stem: new THREE.CylinderGeometry(0.025, 0.03, 0.4, 5),
    petal: new THREE.SphereGeometry(0.09, 8, 6),
    center: new THREE.SphereGeometry(0.07, 8, 6),
    stemMat: new THREE.MeshLambertMaterial({ color: 0x3c8a2e }),
    centerMat: new THREE.MeshLambertMaterial({ color: 0xffe066 }),
  };
  private trampledMat = new THREE.MeshLambertMaterial({ color: 0x6b5b3a });
  /** Tree crowns as spheres, so the camera can avoid ending up behind one. */
  private crowns: { c: THREE.Vector3; r: number }[] = [];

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
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  get canvas() {
    return this.renderer.domElement;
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

  private buildStatic(w: WorldLayout) {
    const s = this.scene;
    s.background = new THREE.Color(0xa9d6f5);
    s.fog = new THREE.Fog(0xa9d6f5, 60, 160);

    s.add(new THREE.HemisphereLight(0xdff1ff, 0x4f6b2f, 1.4));
    const sun = new THREE.DirectionalLight(0xfff2d6, 2.2);
    sun.position.set(30, 50, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -45;
    sc.right = sc.top = 45;
    sc.far = 150;
    sun.shadow.bias = -0.0005;
    s.add(sun);

    // Ground, meadow and path.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(w.halfSize * 2 + 80, w.halfSize * 2 + 80),
      new THREE.MeshLambertMaterial({ color: 0x6fa548 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    s.add(ground);
    const meadow = new THREE.Mesh(
      new THREE.CircleGeometry(w.arenaRadius, 64),
      new THREE.MeshLambertMaterial({ color: 0x86bb55 }),
    );
    meadow.rotation.x = -Math.PI / 2;
    meadow.position.set(w.arenaCenter.x, 0.01, w.arenaCenter.z);
    meadow.receiveShadow = true;
    s.add(meadow);
    const path = new THREE.Mesh(
      new THREE.PlaneGeometry(3, w.halfSize - w.arenaRadius),
      new THREE.MeshLambertMaterial({ color: 0xb59b6a }),
    );
    path.rotation.x = -Math.PI / 2;
    path.position.set(0, 0.015, w.arenaRadius + (w.halfSize - w.arenaRadius) / 2);
    path.receiveShadow = true;
    s.add(path);

    // Low fence posts around the orchard, with a gate by the marker.
    const postGeo = new THREE.BoxGeometry(0.18, 0.8, 0.18);
    const railGeo = new THREE.BoxGeometry(0.08, 0.08, 1);
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a6a42 });
    const posts: THREE.Matrix4[] = [];
    const rails: THREE.Matrix4[] = [];
    const n = Math.round((2 * Math.PI * w.arenaRadius) / 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const da = Math.abs(((a - w.gateAngle + Math.PI) % (Math.PI * 2)) - Math.PI);
      if (da < 0.09) continue;
      const x = w.arenaCenter.x + Math.sin(a) * w.arenaRadius;
      const z = w.arenaCenter.z + Math.cos(a) * w.arenaRadius;
      posts.push(new THREE.Matrix4().makeTranslation(x, 0.4, z));
      const a2 = ((i + 0.5) / n) * Math.PI * 2;
      const da2 = Math.abs(((a2 - w.gateAngle + Math.PI) % (Math.PI * 2)) - Math.PI);
      if (da2 < 0.12) continue;
      const m = new THREE.Matrix4()
        .makeRotationY(a2 + Math.PI / 2)
        .scale(new THREE.Vector3(1, 1, (2 * Math.PI * w.arenaRadius) / n))
        .setPosition(w.arenaCenter.x + Math.sin(a2) * w.arenaRadius, 0.6, w.arenaCenter.z + Math.cos(a2) * w.arenaRadius);
      rails.push(m);
    }
    s.add(instanced(postGeo, wood, posts, true));
    s.add(instanced(railGeo, wood, rails, true));

    // Trees: orchard trees blossom pink, wild trees are dark green.
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 1, 7);
    const crownGeo = new THREE.IcosahedronGeometry(1, 1);
    const bark = new THREE.MeshLambertMaterial({ color: 0x6b4a2b });
    const blossom = new THREE.MeshLambertMaterial({ color: 0xf6c4d8, flatShading: true });
    const leaves = new THREE.MeshLambertMaterial({ color: 0x3f7a35, flatShading: true });
    const trunks: THREE.Matrix4[] = [];
    const orchardCrowns: THREE.Matrix4[] = [];
    const wildCrowns: THREE.Matrix4[] = [];
    const rng = new Rng(42);
    for (const t of w.trees) {
      const trunkH = t.height * 0.45;
      const k = t.trunkRadius / 0.3;
      trunks.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(t.pos.x, trunkH / 2, t.pos.z),
          new THREE.Quaternion(),
          new THREE.Vector3(k, trunkH, k),
        ),
      );
      const r = t.inOrchard ? t.height * 0.42 : t.height * 0.38;
      const crown = new THREE.Matrix4().compose(
        new THREE.Vector3(t.pos.x, trunkH + r * 0.7, t.pos.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng.range(0, 6), 0)),
        new THREE.Vector3(r, r * 0.85, r),
      );
      (t.inOrchard ? orchardCrowns : wildCrowns).push(crown);
      this.crowns.push({ c: new THREE.Vector3(t.pos.x, trunkH + r * 0.7, t.pos.z), r: r * 0.95 });
    }
    s.add(instanced(trunkGeo, bark, trunks, true));
    s.add(instanced(crownGeo, blossom, orchardCrowns, true));
    s.add(instanced(crownGeo, leaves, wildCrowns, true));

    // Bushes: where flowers hide.
    const bushMat = new THREE.MeshLambertMaterial({ color: 0x2f6b2a, flatShading: true });
    const bushes = w.bushes.map((b) =>
      new THREE.Matrix4().compose(
        new THREE.Vector3(b.pos.x, b.radius * 0.55, b.pos.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng.range(0, 6), 0)),
        new THREE.Vector3(b.radius, b.radius * 0.75, b.radius),
      ),
    );
    s.add(instanced(new THREE.IcosahedronGeometry(1, 1), bushMat, bushes, true));

    // Grass tufts to break up the ground.
    const tufts: THREE.Matrix4[] = [];
    for (let i = 0; i < 2500; i++) {
      const x = rng.range(-w.halfSize, w.halfSize);
      const z = rng.range(-w.halfSize, w.halfSize);
      const h = rng.range(0.15, 0.35);
      tufts.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, h / 2, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng.range(0, 6), 0)),
          new THREE.Vector3(1, h, 1),
        ),
      );
    }
    s.add(instanced(new THREE.ConeGeometry(0.07, 1, 4), new THREE.MeshLambertMaterial({ color: 0x5c9a3c }), tufts, false));

    // The arena marker: a stone with a flag that shows who holds the orchard.
    const stone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.65, 1.2, 8),
      new THREE.MeshLambertMaterial({ color: 0x9a9a92, flatShading: true }),
    );
    stone.position.set(w.marker.x, 0.6, w.marker.z);
    stone.castShadow = true;
    s.add(stone);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2), wood);
    pole.position.set(w.marker.x, 2.2, w.marker.z);
    s.add(pole);
    this.markerFlag = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 0.7),
      new THREE.MeshLambertMaterial({ color: 0x55cc55, side: THREE.DoubleSide }),
    );
    this.markerFlag.position.set(w.marker.x + 0.62, 3.4, w.marker.z);
    s.add(this.markerFlag);
    this.markerRing = new THREE.Mesh(
      new THREE.RingGeometry(2.2, 2.6, 48),
      new THREE.MeshBasicMaterial({ color: 0x55cc55, transparent: true, opacity: 0.7 }),
    );
    this.markerRing.rotation.x = -Math.PI / 2;
    this.markerRing.position.set(w.marker.x, 0.03, w.marker.z);
    s.add(this.markerRing);
    const sign = document.createElement('div');
    sign.className = 'marker-label';
    sign.textContent = 'Flower hunt';
    const signObj = new CSS2DObject(sign);
    signObj.position.set(w.marker.x, 4.3, w.marker.z);
    s.add(signObj);

    // Sixth sense beam.
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.25, 30, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffe9a8,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.beam.visible = false;
    s.add(this.beam);
  }

  // ---- dynamic -------------------------------------------------------------

  private playerView(p: Player): PlayerView {
    let pv = this.players.get(p.id);
    if (pv) return pv;
    const root = new THREE.Group();
    const body = new THREE.Group();
    const torso = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.33, 0.75, 4, 10),
      new THREE.MeshLambertMaterial({ color: p.color }),
    );
    torso.position.y = 0.72;
    torso.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), new THREE.MeshLambertMaterial({ color: 0xf1c9a5 }));
    head.position.y = 1.5;
    head.castShadow = true;
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.14), new THREE.MeshLambertMaterial({ color: 0xd9a888 }));
    nose.position.set(0, 1.5, 0.25);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.3, 10), new THREE.MeshLambertMaterial({ color: p.color }));
    hat.position.y = 1.78;
    body.add(torso, head, nose, hat);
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
    obj.position.y = 2.25;
    root.add(obj);
    this.scene.add(root);
    pv = { root, body, label, pickBar, bob: 0 };
    this.players.set(p.id, pv);
    return pv;
  }

  private flowerView(f: Flower): FlowerView {
    let fv = this.flowers.get(f.id);
    if (fv) return fv;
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
    root.position.set(f.pos.x, 0, f.pos.z);
    root.scale.setScalar(0.001);
    let sparkle: THREE.Sprite | null = null;
    if (f.hidden) {
      // Hidden flowers are inside bushes: show a sparkle above the bush when spotted.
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
      sparkle.position.set(f.pos.x, 1.9, f.pos.z);
      this.scene.add(sparkle);
    }
    this.scene.add(root);
    fv = { root, sparkle, shown: 0 };
    this.flowers.set(f.id, fv);
    return fv;
  }

  update(dt: number, time: number) {
    const sim = this.sim;
    const me = this.viewer;

    // Players.
    for (const p of sim.players) {
      const pv = this.playerView(p);
      pv.root.position.set(p.pos.x, 0, p.pos.z);
      pv.root.rotation.y = p.facing;
      const speed = Math.hypot(p.vel.x, p.vel.z);
      pv.bob += dt * speed * 2.2;
      const picking = p.pickTarget !== null;
      pv.body.position.y = picking ? -0.35 : Math.abs(Math.sin(pv.bob)) * Math.min(0.12, speed * 0.02);
      pv.body.rotation.x = p.stagger > 0 ? -0.5 * (p.stagger / 0.9) : picking ? 0.35 : p.sprinting ? 0.18 : 0;
      const claimant = sim.isClaimant(p);
      pv.label.innerHTML =
        `<span class="dot" style="background:${hex(p.color)}"></span>${p.name}` +
        ` <span class="prestige">★ ${p.prestige}</span>` +
        (claimant ? ' <span class="tag">hunting</span>' : '');
      pv.pickBar.style.display = picking ? 'block' : 'none';
      (pv.pickBar.firstChild as HTMLDivElement).style.width = `${Math.min(100, (p.pickProgress / PICK_TIME) * 100)}%`;
    }

    // Flowers: shown only if the human can perceive them (Sight / Sixth sense).
    const live = new Set<number>();
    for (const f of sim.flowers) {
      live.add(f.id);
      const fv = this.flowerView(f);
      const visible = sim.canSee(me, f);
      const target = f.state === 'growing' && visible ? 1 : 0;
      fv.shown += (target - fv.shown) * Math.min(1, dt * 6);
      if (f.state === 'trampled' && dist(me.pos, f.pos) < 25) {
        // Trampled flowers lie flat and brown where they were.
        fv.root.scale.setScalar(1);
        fv.root.rotation.z = Math.PI / 2.2;
        fv.root.position.y = 0.05;
        fv.root.traverse((o) => {
          if (o instanceof THREE.Mesh) o.material = this.trampledMat;
        });
      } else {
        const s = Math.max(0.001, fv.shown) * (f.hidden ? 0.8 : 1);
        fv.root.scale.setScalar(s);
        fv.root.rotation.y = time * 0.6 + f.id;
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
    if (sensed && sensed.state === 'growing' && me.sense) {
      this.beam.visible = true;
      this.beam.position.set(sensed.pos.x, 15, sensed.pos.z);
      (this.beam.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.15 * Math.sin(time * 5);
    } else {
      this.beam.visible = false;
    }

    // Marker colors: green when free, team color when claimed, grey while resting.
    const ringMat = this.markerRing.material as THREE.MeshBasicMaterial;
    const flagMat = this.markerFlag.material as THREE.MeshLambertMaterial;
    let color = 0x55cc55;
    if (sim.game) color = sim.player(sim.game.claimants[0])!.color;
    else if (sim.time < sim.arenaFreeAt) color = 0x999999;
    ringMat.color.setHex(color);
    flagMat.color.setHex(color);
    ringMat.opacity = 0.5 + 0.3 * Math.sin(time * 3);
    this.markerFlag.rotation.y = Math.sin(time * 2) * 0.25;

    // Third-person camera.
    const target = new THREE.Vector3(me.pos.x, 1.4, me.pos.z);
    const offset = new THREE.Vector3(
      -Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch),
      Math.sin(this.cameraPitch),
      -Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch),
    ).multiplyScalar(this.cameraDistance);
    // Pull the camera in when a tree crown is between it and the player.
    let t = 1;
    const dir = offset.clone();
    const L = dir.length();
    dir.normalize();
    for (const { c, r } of this.crowns) {
      const oc = target.clone().sub(c);
      const b = oc.dot(dir);
      const cc = oc.lengthSq() - r * r;
      const disc = b * b - cc;
      if (disc < 0) continue;
      const hit = -b - Math.sqrt(disc);
      if (cc < 0) continue; // the player is inside a crown, nothing to do
      if (hit > 0 && hit < L * t) t = Math.max(0.25, (hit - 0.3) / L);
    }
    this.camera.position.copy(target).add(offset.multiplyScalar(t));
    if (this.camera.position.y < 0.5) this.camera.position.y = 0.5;
    this.camera.lookAt(target);

    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }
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
