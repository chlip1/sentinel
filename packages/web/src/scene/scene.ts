import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Clock,
  Color,
  FogExp2,
  Group,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  MathUtils,
  Mesh,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene as ThreeScene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { CanvasTexture, IUniform } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

import type { AgentCard } from '@shared/protocol';

import type { AgentWork, Reactor, ReactorState } from '../reactor/reactor';
import { createAgentPoint, removeAgentPoint, updateAgentPoint } from './agent-points';
import type { AgentPoint } from './agent-points';
import { ATMOSPHERE, BELT, CORE, shell } from './shaders';
import { glowTexture } from './textures';

const STATE_COLORS: Record<ReactorState, [Color, Color]> = {
  idle: [new Color('#7fe8ff'), new Color('#8c6bff')],
  listening: [new Color('#a6f6ff'), new Color('#4cc9ff')],
  hearing: [new Color('#c8fbff'), new Color('#7fe8ff')],
  thinking: [new Color('#ffc46b'), new Color('#ff5ad6')],
  speaking: [new Color('#7fe8ff'), new Color('#c06bff')],
};

/** Ring belt bands: [radius, half width, share of particles]. */
const BANDS: [number, number, number][] = [
  [1.75, 0.12, 0.18],
  [2.05, 0.22, 0.38],
  [2.45, 0.1, 0.2],
  [2.75, 0.06, 0.12],
  [2.95, 0.05, 0.12],
];
const R = 1.25;
const SHELL_POINTS = 2600;
const BELT_POINTS = 14000;
const DUST_POINTS = 1800;
const SHOCK_SECONDS = 1.1;

type Uniforms = Record<string, IUniform>;

interface View {
  offX: number;
  offY: number;
  scale: number;
}

const additive = { transparent: true, blending: AdditiveBlending, depthWrite: false } as const;

/** A circle of `segments` points in the XY plane. */
function circle(radius: number, segments: number, plane: 'xy' | 'xz' = 'xy'): Vector3[] {
  const pts: Vector3[] = [];
  for (let k = 0; k <= segments; k++) {
    const a = (k / segments) * Math.PI * 2;
    pts.push(
      plane === 'xy'
        ? new Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0)
        : new Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius)
    );
  }
  return pts;
}

/**
 * The desktop reactor: a planet whose surface and particle shell follow the voice, a ring belt that speeds up
 * while thinking, dust, bloom, and the agents as glowing points with labels. The planet keeps to the free space
 * between the side panels and above the agent cards.
 */
export class Scene implements Reactor {
  state: ReactorState = 'idle';
  level = 0;
  private smooth = 0;
  private agents: AgentPoint[] = [];
  private work: Record<string, AgentWork> = {};
  private shocks: { ring: Line<BufferGeometry, LineBasicMaterial | LineDashedMaterial>; born: number }[] = [];
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly clock = new Clock();
  private readonly glow: CanvasTexture = glowTexture();
  private readonly colA = STATE_COLORS.idle[0].clone();
  private readonly colB = STATE_COLORS.idle[1].clone();
  private readonly renderer: WebGLRenderer;
  private readonly scene = new ThreeScene();
  private readonly camera = new PerspectiveCamera(42, 1, 0.1, 200);
  private readonly root = new Group();
  private readonly composer: EffectComposer;
  private readonly pixel = Math.min(devicePixelRatio || 1, 2);
  private readonly sphereUniforms: Uniforms = {
    uTime: { value: 0 },
    uLevel: { value: 0 },
    uThink: { value: 0 },
    uListen: { value: 0 },
    uColA: { value: this.colA },
    uColB: { value: this.colB },
    uPixel: { value: this.pixel },
  };
  private readonly ringUniforms: Uniforms = {
    uTime: { value: 0 },
    uSpeed: { value: 1 },
    uBoost: { value: 0 },
    uWarm: { value: 0 },
    uPixel: { value: this.pixel },
  };
  private readonly planet = new Group();
  private readonly ringPlane = new Group();
  private halo!: Sprite;
  private dust!: Points;
  private inset = 0;
  private focusId: string | null = null;
  private target!: View;
  private view: View | undefined;
  private readonly mouse = new Vector2();
  private readonly pointer = { x: -1e4, y: -1e4 };
  private readonly holds = new Set<string>();
  private running = false;
  private time = 0;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly labelsEl: HTMLElement
  ) {
    const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(this.pixel);
    renderer.setClearColor(0x04030b, 1);
    this.renderer = renderer;
    this.scene.fog = new FogExp2(0x04030b, 0.045);
    this.camera.position.set(0, 1.1, 11.5);
    this.scene.add(this.root);

    this.buildSphere();
    this.buildCore();
    this.buildRings();
    this.buildDust();

    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.7, 0.5, 0.2));
    this.composer.addPass(new OutputPass());

    this.resize();
    this.view = { ...this.target };
    this.applyView();
    addEventListener('resize', () => this.resize());
    addEventListener('pointermove', e => Object.assign(this.pointer, { x: e.clientX, y: e.clientY }));
    addEventListener('pointermove', e => this.mouse.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5));
    document.addEventListener('visibilitychange', () => this.loop());
    this.loop();
  }

  hold(reason: string, on: boolean): void {
    if (on) this.holds.add(reason);
    else this.holds.delete(reason);
    this.loop();
  }

  /** Draws every frame unless something holds the scene or the window is hidden; the last frame stays on screen. */
  private loop() {
    const run = !this.holds.size && !document.hidden;
    if (run === this.running) return;
    this.running = run;
    if (run) this.clock.getDelta();
    this.renderer.setAnimationLoop(run ? () => this.frame() : null);
  }

  /** Fits the planet into the space between the panels (and above the agent cards when they show). */
  private resize() {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const side = Math.min(350, w * 0.25) + 22;
    const freeLeft = side + 14;
    const freeRight = w - side - 14;
    const freeTop = 72;
    const deck = this.inset > 0;
    const freeBottom = deck ? h - this.inset : h - 22 - 64;
    const offX = (freeLeft + freeRight) / 2 - w / 2;
    const offY = freeTop + (freeBottom - freeTop) * (deck ? 0.38 : 0.34) - h / 2;
    this.root.position.set(0, 0.2, 0);
    const halfW = Math.tan(MathUtils.degToRad(this.camera.fov / 2)) * this.camera.position.z * this.camera.aspect;
    const free = halfW * ((w - 2 * (Math.min(350, w * 0.25) + 36)) / w);
    const vert = deck ? ((freeBottom - freeTop) / h) * 1.72 : (((freeBottom - freeTop) * 0.62) / h) * 2.4;
    this.target = { offX, offY, scale: Math.min(0.95, free / 3.7, vert) };
    if (this.view) this.applyView(true);
    if (this.view && !this.running) this.composer.render();
  }

  private applyView(snapX?: boolean) {
    const v = this.view!;
    if (snapX) v.offX = this.target.offX;
    this.camera.setViewOffset(innerWidth, innerHeight, -v.offX, -v.offY, innerWidth, innerHeight);
    this.camera.updateProjectionMatrix();
    this.root.scale.setScalar(v.scale);
  }

  setInset(px: number): void {
    px = Math.max(0, Math.round(px || 0));
    if (px === this.inset) return;
    this.inset = px;
    this.resize();
  }

  focus(id: string | null): void {
    this.focusId = id;
  }

  private buildSphere() {
    this.root.add(this.planet);
    this.planet.add(
      new Mesh(
        new SphereGeometry(R, 96, 96),
        new ShaderMaterial({ uniforms: this.sphereUniforms, vertexShader: CORE.vertex, fragmentShader: CORE.fragment })
      )
    );
    this.planet.add(
      new Mesh(
        new SphereGeometry(R * 1.12, 64, 64),
        new ShaderMaterial({
          uniforms: this.sphereUniforms,
          ...additive,
          side: BackSide,
          vertexShader: ATMOSPHERE.vertex,
          fragmentShader: ATMOSPHERE.fragment,
        })
      )
    );

    const grid = new Group();
    const gmat = new LineBasicMaterial({
      color: 0xc9f7ff,
      transparent: true,
      opacity: 0.1,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    for (let i = -2; i <= 2; i++) {
      const y = (i / 3) * R;
      const r = Math.sqrt(R * R - y * y) * 1.004;
      const line = new Line(new BufferGeometry().setFromPoints(circle(r, 96, 'xz')), gmat);
      line.position.y = y;
      grid.add(line);
    }
    for (let m = 0; m < 6; m++) {
      const l = new Line(new BufferGeometry().setFromPoints(circle(R * 1.004, 96)), gmat);
      l.rotation.y = (m / 6) * Math.PI;
      grid.add(l);
    }
    this.planet.add(grid);

    const pos = new Float32Array(SHELL_POINTS * 3);
    const seed = new Float32Array(SHELL_POINTS);
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < SHELL_POINTS; i++) {
      const y = 1 - (i / (SHELL_POINTS - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(golden * i) * r, y, Math.sin(golden * i) * r], i * 3);
      seed[i] = Math.random();
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('seed', new BufferAttribute(seed, 1));
    const s = shell(R * 1.07);
    this.planet.add(
      new Points(
        geo,
        new ShaderMaterial({
          uniforms: this.sphereUniforms,
          ...additive,
          vertexShader: s.vertex,
          fragmentShader: s.fragment,
        })
      )
    );
  }

  private buildCore() {
    this.halo = new Sprite(new SpriteMaterial({ map: this.glow, color: 0x6b4cff, ...additive, opacity: 0.14 }));
    this.halo.scale.setScalar(6.5);
    this.root.add(this.halo);
  }

  private buildRings() {
    this.ringPlane.rotation.set(Math.PI / 2 + 0.42, 0, -0.32);
    this.root.add(this.ringPlane);
    const radius = new Float32Array(BELT_POINTS);
    const angle = new Float32Array(BELT_POINTS);
    const seed = new Float32Array(BELT_POINTS);
    for (let i = 0; i < BELT_POINTS; i++) {
      let pick = Math.random();
      let b = BANDS[BANDS.length - 1]!;
      for (const band of BANDS) {
        if ((pick -= band[2]) <= 0) {
          b = band;
          break;
        }
      }
      radius[i] = b[0] + (Math.random() - 0.5) * 2 * b[1];
      angle[i] = Math.random() * Math.PI * 2;
      seed[i] = Math.random();
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(BELT_POINTS * 3), 3));
    geo.setAttribute('radius', new BufferAttribute(radius, 1));
    geo.setAttribute('angle', new BufferAttribute(angle, 1));
    geo.setAttribute('seed', new BufferAttribute(seed, 1));
    const belt = new Points(
      geo,
      new ShaderMaterial({
        uniforms: this.ringUniforms,
        ...additive,
        vertexShader: BELT.vertex,
        fragmentShader: BELT.fragment,
      })
    );
    belt.frustumCulled = false;
    belt.renderOrder = 3;
    this.ringPlane.add(belt);
    for (const [r, c, o] of [
      [1.6, 0xff5ad6, 0.22],
      [3.05, 0xc9f7ff, 0.18],
    ] as const) {
      this.ringPlane.add(
        new Line(
          new BufferGeometry().setFromPoints(circle(r, 200)),
          new LineBasicMaterial({ color: c, ...additive, opacity: o })
        )
      );
    }
  }

  /** A flat ring in the XZ plane, solid or dashed (the shock wave of a tool call). */
  private ring(radius: number, segments: number, color: number, opacity: number, dashed: boolean) {
    const geo = new BufferGeometry().setFromPoints(circle(radius, segments, 'xz'));
    const mat = dashed
      ? new LineDashedMaterial({ color, ...additive, opacity, dashSize: 0.06, gapSize: 0.14 })
      : new LineBasicMaterial({ color, ...additive, opacity });
    const line = new Line(geo, mat);
    if (dashed) line.computeLineDistances();
    return line;
  }

  private buildDust() {
    const pos = new Float32Array(DUST_POINTS * 3);
    for (let i = 0; i < DUST_POINTS; i++) {
      const r = 6 + Math.random() * 30;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.6, r * Math.sin(ph) * Math.sin(th) - 8], i * 3);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    this.dust = new Points(
      geo,
      new PointsMaterial({
        color: 0x8fb8ff,
        size: 0.05,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        blending: AdditiveBlending,
        map: this.glow,
      })
    );
    this.scene.add(this.dust);
  }

  setAgents(agents: Record<string, AgentCard>): void {
    for (const a of this.agents) removeAgentPoint(a, this.root);
    const entries = Object.entries(agents);
    this.agents = entries.map(([id, info], i) =>
      createAgentPoint(id, info, i, entries.length, this.glow, this.root, this.labelsEl)
    );
  }

  setWork(work: Record<string, AgentWork>): void {
    this.work = work;
  }

  spark(): void {
    const ring = this.ring(1, 120, 0xbff6ff, 0.6, false);
    ring.rotation.set(0.42, 0, -0.32);
    this.root.add(ring);
    this.shocks.push({ ring, born: this.time });
  }

  private frame() {
    const delta = this.clock.getDelta();
    const dt = Math.min(delta, 0.05);
    const t = (this.time += delta);
    const vw = this.view!;
    const tg = this.target;
    if (Math.abs(vw.offY - tg.offY) > 0.3 || Math.abs(vw.scale - tg.scale) > 0.001 || vw.offX !== tg.offX) {
      const k = this.reduced ? 1 : 0.08;
      vw.offY += (tg.offY - vw.offY) * k;
      vw.scale += (tg.scale - vw.scale) * k;
      this.applyView(true);
    }
    const speed = this.reduced ? 0.2 : 1;
    this.smooth += (this.level - this.smooth) * 0.18;
    const st = this.state;
    const target = STATE_COLORS[st] || STATE_COLORS.idle;
    this.colA.lerp(target[0], 0.05);
    this.colB.lerp(target[1], 0.05);
    const u = this.sphereUniforms;
    u.uTime!.value = t * speed;
    u.uLevel!.value = this.smooth;
    u.uThink!.value += ((st === 'thinking' ? 1 : 0) - u.uThink!.value) * 0.04;
    u.uListen!.value += ((st === 'listening' ? 1 : 0) - u.uListen!.value) * 0.08;

    this.planet.rotation.y += dt * 0.12 * speed;
    this.planet.rotation.z = 0.18;
    this.halo.material.color.copy(this.colB);
    this.halo.material.opacity = 0.07 + this.smooth * 0.16;
    const ru = this.ringUniforms;
    ru.uTime!.value = t * speed;
    ru.uSpeed!.value += ((st === 'thinking' ? 4 : st === 'speaking' ? 1.6 : 1) - ru.uSpeed!.value) * 0.03;
    ru.uBoost!.value +=
      ((st === 'listening' || st === 'hearing' ? 1 : st === 'speaking' ? this.smooth : 0) - ru.uBoost!.value) * 0.08;
    ru.uWarm!.value += ((st === 'thinking' ? 1 : 0) - ru.uWarm!.value) * 0.04;
    this.dust.rotation.y = t * 0.006;

    this.camera.position.x += (this.mouse.x * 0.8 - this.camera.position.x) * 0.03;
    this.camera.position.y += (1.1 - this.mouse.y * 0.5 - this.camera.position.y) * 0.03;
    this.camera.lookAt(0, 0.1, 0);

    this.shocks = this.shocks.filter(s => {
      const k = (t - s.born) / SHOCK_SECONDS;
      if (k >= 1) {
        this.root.remove(s.ring);
        s.ring.geometry.dispose();
        return false;
      }
      s.ring.scale.setScalar(1.4 + k * 2.4);
      s.ring.material.opacity = 0.6 * (1 - k);
      return true;
    });

    const f = {
      t,
      reduced: this.reduced,
      focusId: this.focusId,
      camera: this.camera,
      pointer: this.pointer,
      width: innerWidth,
      height: innerHeight,
    };
    for (const a of this.agents) updateAgentPoint(a, this.work[a.id], f);

    this.composer.render();
  }
}
