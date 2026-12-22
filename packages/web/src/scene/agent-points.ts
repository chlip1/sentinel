import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
  QuadraticBezierCurve3,
  RingGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import type { Camera, Group as GroupType, Texture } from 'three';
import { Group } from 'three';

import { webText } from '@shared/locales';
import type { AgentCard } from '@shared/protocol';

import type { AgentWork } from '../reactor/reactor';

/** Where agents sit around the planet, in scene units. */
/** An ellipse around the planet; the agents are spread evenly on it, starting at the upper left. */
function slotFor(index: number, count: number): [number, number] {
  const angle = Math.PI * 0.75 - (index / Math.max(1, count)) * Math.PI * 2;
  return [Math.cos(angle) * 2.15, Math.sin(angle) * 1.75 - 0.1];
}
const BEAM_POINTS = 26;
const BEAM_LINE_POINTS = 40;
const FRESH_MS = 90_000;
const HOVER_PX = 40;

export interface AgentPoint {
  id: string;
  color: Color;
  group: GroupType;
  glow: Sprite;
  dot: Sprite;
  beam: Points<BufferGeometry, PointsMaterial>;
  beamLine: Line<BufferGeometry, LineBasicMaterial>;
  ripples: Mesh<RingGeometry, MeshBasicMaterial>[];
  slot: [number, number];
  phase: number;
  label: HTMLElement;
  busyMix: number;
}

const additive = { transparent: true, blending: AdditiveBlending, depthWrite: false } as const;

let rippleGeo: RingGeometry | undefined;

/** An agent's point: glow, a bright dot, ripples while it works, a beam to the planet and an HTML label. */
export function createAgentPoint(
  id: string,
  info: AgentCard,
  i: number,
  count: number,
  glowMap: Texture,
  root: GroupType,
  labels: HTMLElement
): AgentPoint {
  const color = new Color(info.color);
  const group = new Group();
  const glow = new Sprite(new SpriteMaterial({ map: glowMap, color, ...additive, opacity: 0.55 }));
  glow.scale.setScalar(0.9);
  const dot = new Sprite(new SpriteMaterial({ map: glowMap, color: 0xffffff, ...additive, opacity: 0.9 }));
  dot.scale.setScalar(0.22);
  const ripples = [0, 1, 2].map(() => {
    const m = new Mesh(
      (rippleGeo ||= new RingGeometry(0.9, 1, 64)),
      new MeshBasicMaterial({ color, ...additive, opacity: 0, side: DoubleSide })
    );
    m.visible = false;
    return m;
  });
  group.add(...ripples, glow, dot);
  const beamGeo = new BufferGeometry();
  beamGeo.setAttribute('position', new BufferAttribute(new Float32Array(BEAM_POINTS * 3), 3));
  const beam = new Points(beamGeo, new PointsMaterial({ color, size: 0.16, map: glowMap, ...additive, opacity: 0 }));
  beam.frustumCulled = false;
  root.add(beam);
  const beamLineGeo = new BufferGeometry();
  beamLineGeo.setAttribute('position', new BufferAttribute(new Float32Array(BEAM_LINE_POINTS * 3), 3));
  const beamLine = new Line(beamLineGeo, new LineBasicMaterial({ color, ...additive, opacity: 0 }));
  beamLine.frustumCulled = false;
  root.add(beamLine);
  root.add(group);
  const label = document.createElement('div');
  label.className = 'alabel';
  label.style.setProperty('--c', info.color);
  label.innerHTML = `<b>${info.name}</b><span class="role">${info.role}</span><span class="act"></span>`;
  labels.appendChild(label);
  return {
    id,
    color,
    group,
    glow,
    dot,
    beam,
    beamLine,
    ripples,
    slot: slotFor(i, count),
    phase: (i / count) * Math.PI * 2,
    label,
    busyMix: 0,
  };
}

export interface FrameContext {
  t: number;
  reduced: boolean;
  focusId: string | null;
  camera: Camera;
  pointer: { x: number; y: number };
  width: number;
  height: number;
}

/**
 * One frame of an agent: working means a heartbeat (glow and dot), ripples and a beam of particles to the planet;
 * waiting (queued, waiting for other tasks or blocked) means slow, dim breathing with the reason on the label. The label follows the point and shows while it works, waits, just finished or is
 * hovered.
 */
export function updateAgentPoint(a: AgentPoint, work: AgentWork | undefined, f: FrameContext): void {
  const { t, reduced } = f;
  const busy = !!(work && work.busy && !work.queued);
  const queued = !!work?.queued;
  const fresh = work && !work.busy && work.ended && Date.now() - work.ended < FRESH_MS;
  a.busyMix += ((busy ? 1 : 0) - a.busyMix) * 0.06;
  const [ax, ay] = a.slot;
  const bob = reduced ? 0 : Math.sin(t * 0.5 + a.phase) * 0.07;
  const v = new Vector3(ax, ay + bob, 0);
  a.group.position.copy(v);
  const beat = busy ? Math.pow(Math.max(0, Math.sin(t * (reduced ? 1.6 : 4.2))), 3) : 0;
  const breathe = queued ? 0.5 + 0.5 * Math.sin(t * 2.2) : 0;
  const focused = f.focusId === a.id;
  a.glow.scale.setScalar((0.75 + a.busyMix * 0.85) * (1 + beat * 0.45 * a.busyMix) + (focused ? 0.35 : 0));
  a.glow.material.opacity = Math.min(
    1,
    0.35 + a.busyMix * 0.5 + beat * 0.25 * a.busyMix + breathe * 0.3 + (fresh ? 0.2 : 0) + (focused ? 0.2 : 0)
  );
  a.dot.scale.setScalar(0.16 + a.busyMix * 0.1 + beat * 0.08 * a.busyMix);
  a.dot.material.opacity = 0.75 + beat * 0.25;
  a.ripples.forEach((r, j) => {
    const k = (t * (reduced ? 0.25 : 0.62) + j / a.ripples.length) % 1;
    const on = a.busyMix > 0.02;
    r.visible = on;
    if (!on) return;
    r.quaternion.copy(f.camera.quaternion);
    r.scale.setScalar(0.14 + k * 0.62);
    r.material.opacity = Math.pow(1 - k, 1.6) * 0.85 * a.busyMix;
  });

  const bp = a.beam.geometry.attributes.position as BufferAttribute;
  const lp = a.beamLine.geometry.attributes.position as BufferAttribute;
  const mid = v
    .clone()
    .multiplyScalar(0.5)
    .add(new Vector3(0, 1.6, 0));
  const curve = new QuadraticBezierCurve3(new Vector3(0, 0, 0), mid, v);
  for (let k = 0; k < BEAM_LINE_POINTS; k++) {
    const p = curve.getPoint(0.32 + (k / (BEAM_LINE_POINTS - 1)) * 0.68);
    lp.setXYZ(k, p.x, p.y, p.z);
  }
  lp.needsUpdate = true;
  for (let k = 0; k < BEAM_POINTS; k++) {
    const p = curve.getPoint(((t * 0.45 + k / BEAM_POINTS) % 1) * 0.68 + 0.32);
    bp.setXYZ(k, p.x, p.y, p.z);
  }
  bp.needsUpdate = true;
  a.beam.material.opacity = a.busyMix * 0.95;
  a.beamLine.material.opacity = a.busyMix * 0.5;

  const proj = a.group.getWorldPosition(new Vector3()).project(f.camera);
  const x = (proj.x * 0.5 + 0.5) * f.width;
  const y = (-proj.y * 0.5 + 0.5) * f.height;
  const flip = a.slot[0] < -0.1;
  a.label.classList.toggle('flip', flip);
  a.label.style.transform = flip
    ? `translate(calc(${Math.round(x)}px - 100%), ${Math.round(y)}px)`
    : `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  a.label.classList.toggle('busy', busy);
  a.label.classList.toggle('queued', queued);
  a.label.classList.toggle('fresh', !!fresh && !busy);
  const hover = Math.hypot(f.pointer.x - x, f.pointer.y - y) < HOVER_PX || focused;
  a.label.style.opacity = busy || queued || fresh || hover ? '1' : '0';
  const act = a.label.querySelector('.act')!;
  const short = (work?.now || '')
    .replace(/\s+/g, ' ')
    .split(/[.:;(]/)[0]!
    .trim();
  const text = busy
    ? `${work!.elapsed ? work!.elapsed + ' · ' : ''}${short}`
    : queued
      ? work!.now.replace(/\s+/g, ' ').slice(0, 48) || webText.team.waiting
      : fresh
        ? webText.taskStatus.done
        : '';
  if (act.textContent !== text) act.textContent = text;
}

/** Removes an agent's objects (point, beam) from the scene and its label from the page. */
export function removeAgentPoint(a: AgentPoint, root: GroupType): void {
  root.remove(a.group, a.beam, a.beamLine);
  a.label.remove();
}
